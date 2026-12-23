import { Router, Request, Response, NextFunction } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { User } from '../models/User.js';
import { AuditLog } from '../models/AuditLog.js';
import { SupportReport } from '../models/SupportReport.js';
import { env } from '../config/env.js';
import { authenticate, JwtPayload } from '../middleware/auth.js';
import {
  changePasswordRateLimiter,
  loginIpRateLimiter,
  passwordResetRequestIpRateLimiter,
  passwordResetRequestRateLimiter,
  loginRateLimiter,
  registerIpRateLimiter,
  registerRateLimiter,
} from '../middleware/rateLimiter.js';
import { validate } from '../middleware/validate.js';
import { AppError } from '../middleware/AppError.js';
import { UserRole, SupportedLanguage } from '@agromind/shared';
import { resolveDistrict } from '../services/districtScope.js';
import { logger } from '../config/logger.js';

/**
 * Audit writes must never fail register/login: the account/session already
 * exists by then, and a 500 here makes the user retry into EMAIL_EXISTS or
 * believe login is broken (issue 27 audit).
 */
async function writeAuditLog(entry: {
  actor: string;
  action: string;
  entity: string;
  entityId: string;
  meta?: Record<string, unknown>;
}): Promise<void> {
  try {
    await AuditLog.create(entry);
  } catch (error) {
    logger.error({ err: error, action: entry.action }, 'Audit log write failed');
  }
}

const router = Router();

const isProduction = env.NODE_ENV === 'production';
// Cross-origin deployments (Vercel frontend + Render API) require
// SameSite=None together with Secure; local development keeps Lax cookies.
const cookieSameSite: 'none' | 'lax' = isProduction ? 'none' : 'lax';

/**
 * bcrypt only uses the first 72 BYTES of a password and silently
 * truncates the rest, so a longer password would not mean what the
 * user thinks it means (any suffix past byte 72 would also "match").
 * Reject over-long NEW passwords at register/change time. Login and
 * current-password fields stay uncapped so accounts created before
 * this rule can still sign in with their full password.
 */
const newPasswordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .refine((value) => new TextEncoder().encode(value).length <= 72, {
    message: 'Password must be at most 72 bytes',
  });

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100),
  email: z.string().trim().email('Valid email address is required').toLowerCase(),
  password: newPasswordSchema,
  role: z.enum(['farmer', 'officer'] as [UserRole, ...UserRole[]]).default('farmer'),
  language: z.enum(['bn', 'en'] as [SupportedLanguage, ...SupportedLanguage[]]).default('bn'),
  phone: z
    .string()
    .trim()
    .max(30)
    .refine((value) => value === '' || /^[+\d][\d\s-]{5,29}$/.test(value), {
      message: 'Please enter a valid phone number',
    })
    .optional(),
  district: z.string().trim().max(100).optional(),
  consent: z.object({
    dataProcessing: z
      .boolean()
      .refine((val) => val === true, {
        message: 'Explicit consent for data processing is mandatory under Rule 6.',
      }),
  }),
});

const loginSchema = z.object({
  email: z.string().trim().email('Valid email is required').toLowerCase(),
  password: z.string().min(1, 'Password is required').max(1024),
});

const changePasswordSchema = z.object({
  // Generous cap (legacy passwords predate the 72-byte rule): stops a
  // megabyte password reaching bcrypt, never rejects a real one.
  currentPassword: z.string().min(1, 'Current password is required').max(1024),
  // Same rule as registration (registerSchema.password).
  newPassword: newPasswordSchema,
});

// The super-admin account is configured by email on the server
// (SUPER_ADMIN_EMAIL, falling back to ADMIN_EMAIL). Whoever registers or
// logs in with that email holds the admin role; no other account can gain
// it through registration. Read at call time so the value always reflects
// the server's current environment.
function isSuperAdminEmail(email: string): boolean {
  const configured = process.env.SUPER_ADMIN_EMAIL || process.env.ADMIN_EMAIL;
  return Boolean(configured) && configured!.trim().toLowerCase() === email.trim().toLowerCase();
}

async function hasOtherAdmin(excludeId?: string): Promise<boolean> {
  try {
    return Boolean(await User.exists({ role: 'admin', ...(excludeId ? { _id: { $ne: excludeId } } : {}) }));
  } catch { return true; } // fail-closed: doubt means no promotion
}

function signToken(payload: JwtPayload): string {
  // Algorithm pinned to match the verify allowlist in middleware/auth.ts.
  return jwt.sign(payload, env.JWT_SECRET, { algorithm: 'HS256', expiresIn: '7d' });
}

/**
 * Precomputed bcrypt hash (cost 12, same as real accounts) of a
 * throwaway string — not a credential. Login compares against it when
 * the email does not exist so "no such account" takes the same time
 * as "wrong password" and cannot be told apart by timing.
 */
const DUMMY_PASSWORD_HASH = '$2a$12$qusvHhai6vYDJBAWBxJ6M.ZnhPiVLe/gGM7/FrwS2/GlhZa5vOUVa';

function setTokenCookie(res: Response, token: string): void {
  res.cookie('token', token, {
    httpOnly: true,
    secure: isProduction,
    sameSite: cookieSameSite,
    maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
  });
}

// POST /api/auth/register
router.post(
  '/register',
  registerIpRateLimiter,
  registerRateLimiter,
  validate({ body: registerSchema }),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { name, email, password, role, language, phone, district, consent } = req.body;

      const existingUser = await User.findOne({ email });
      if (existingUser) {
        throw new AppError('An account with this email already exists', 409, 'EMAIL_EXISTS');
      }

      const resolvedDistrict = district ? resolveDistrict(district) : undefined;
      if (role === 'officer' && !isSuperAdminEmail(email) && !resolvedDistrict?.matched) {
        // An officer without a recognised district has no area: farmers in
        // the district can never reach them (fix #21/#24). Require one of
        // the 64 districts (English or Bangla spelling) at registration.
        throw new AppError(
          'Officers must select their district from the district list',
          400,
          'DISTRICT_REQUIRED',
        );
      }
      const passwordHash = await bcrypt.hash(password, 12);
      const canonicalDistrict = resolvedDistrict?.canonical;
      const user = await User.create({
        name,
        email,
        passwordHash,
        // The configured super-admin email always registers as admin.
        role: isSuperAdminEmail(email) && !(await hasOtherAdmin()) ? 'admin' : role,
        language,
        phone,
        district: canonicalDistrict,
        consent: {
          dataProcessing: consent.dataProcessing,
          acceptedAt: new Date(),
        },
        officerApproved: false,
      });

      // Log registration
      await writeAuditLog({
        actor: user.id,
        action: 'register',
        entity: 'user',
        entityId: user.id,
      });

      const tokenPayload: JwtPayload = {
        userId: user.id,
        role: user.role,
        email: user.email,
        tv: user.tokenVersion ?? 0,
      };

      const token = signToken(tokenPayload);
      setTokenCookie(res, token);

      res.status(201).json({
        success: true,
        data: {
          user: user.toJSON(),
          token,
        },
        message: 'Registration successful',
      });
    } catch (error) {
      next(error);
    }
  },
);

// POST /api/auth/login
router.post(
  '/login',
  loginIpRateLimiter,
  loginRateLimiter,
  validate({ body: loginSchema }),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { email, password } = req.body;

      const user = await User.findOne({ email }).select('+passwordHash');
      if (!user) {
        // Timing equalisation: run the same bcrypt compare a real
        // account would, so response time does not reveal whether
        // the email is registered.
        await bcrypt.compare(password, DUMMY_PASSWORD_HASH);
        throw new AppError('Invalid email or password', 401, 'INVALID_CREDENTIALS');
      }

      const isMatch = await user.comparePassword(password);
      if (!isMatch) {
        throw new AppError('Invalid email or password', 401, 'INVALID_CREDENTIALS');
      }

      // The configured super-admin email always holds the admin role,
      // even if the account was first created as farmer/officer.
      if (isSuperAdminEmail(user.email) && user.role !== 'admin' && !(await hasOtherAdmin(user.id))) {
        // Targeted $set: user.save() re-validates the whole document and a
        // legacy account shape would make login itself fail.
        await User.findByIdAndUpdate(user.id, {
          $set: { role: 'admin', officerApproved: false },
        });
        user.role = 'admin';
        user.officerApproved = false;
        await writeAuditLog({
          actor: user.id,
          action: 'super_admin_promotion',
          entity: 'user',
          entityId: user.id,
        });
      }

      // Log login
      await writeAuditLog({
        actor: user.id,
        action: 'login',
        entity: 'user',
        entityId: user.id,
      });

      const tokenPayload: JwtPayload = {
        userId: user.id,
        role: user.role,
        email: user.email,
        tv: user.tokenVersion ?? 0,
      };

      const token = signToken(tokenPayload);
      setTokenCookie(res, token);

      res.status(200).json({
        success: true,
        data: {
          user: user.toJSON(),
          token,
        },
        message: 'Login successful',
      });
    } catch (error) {
      next(error);
    }
  },
);

// POST /api/auth/change-password
// Authenticated self-service password change. Also the forced-change path
// after an admin reset: login/me carry `mustChangePassword: true` (via
// User.toJSON) and a successful change here clears the flag.
//
// JWT revocation: changing a password increments tokenVersion, revoking
// every previously issued token immediately (checked in `authenticate`).
// This response sets a fresh cookie so the current session continues.
router.post(
  '/change-password',
  authenticate,
  changePasswordRateLimiter,
  validate({ body: changePasswordSchema }),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { currentPassword, newPassword } = req.body as z.infer<
        typeof changePasswordSchema
      >;

      // req.user has no passwordHash (select: false); reload with it.
      const user = await User.findById(req.user!.id).select('+passwordHash');
      if (!user) {
        throw new AppError('User not found', 404, 'NOT_FOUND');
      }

      const isMatch = await user.comparePassword(currentPassword);
      if (!isMatch) {
        // 400, not 401: the session is valid, only the supplied current
        // password is wrong — a 401 would make clients treat this as an
        // expired session and log the user out mid-change.
        throw new AppError(
          'Current password is incorrect',
          400,
          'WRONG_CURRENT_PASSWORD',
        );
      }

      if (newPassword === currentPassword) {
        // Especially after an admin reset: keeping the temporary password
        // (which the admin has seen) must not clear mustChangePassword.
        throw new AppError(
          'New password must be different from the current password',
          400,
          'SAME_PASSWORD',
        );
      }

      const passwordHash = await bcrypt.hash(newPassword, 12);
      // Targeted $set, NOT user.save(): save() re-validates the whole
      // document and legacy account shapes would fail the change.
      const updated = await User.findByIdAndUpdate(
        user.id,
        { $set: { passwordHash, mustChangePassword: false }, $inc: { tokenVersion: 1 } },
        { new: true },
      );
      if (!updated) {
        throw new AppError('User not found', 404, 'NOT_FOUND');
      }

      await writeAuditLog({
        actor: updated.id,
        action: 'password_change',
        entity: 'user',
        entityId: updated.id,
        meta: { forcedChange: user.mustChangePassword === true },
      });

      const token = signToken({
        userId: updated.id,
        role: updated.role,
        email: updated.email,
        tv: updated.tokenVersion ?? 0,
      });
      setTokenCookie(res, token);
      res.status(200).json({
        success: true,
        data: {
          user: updated.toJSON(),
          token,
        },
        message: 'Password changed successfully',
      });
    } catch (error) {
      next(error);
    }
  },
);

const passwordResetRequestSchema = z.object({
  email: z.string().trim().email('Valid email is required').max(254).toLowerCase(),
  // Optional contact number so the admin can reach the user with the
  // temporary password (there is no email sending in this flow).
  phone: z
    .string()
    .trim()
    .max(30)
    .refine((value) => value === '' || /^[+\d][\d\s-]{5,29}$/.test(value), {
      message: 'Please enter a valid phone number',
    })
    .optional(),
});

// POST /api/auth/password-reset-request
// Public "forgot password" request from the login page. There is no email
// sending or email verification: the request becomes an admin-visible
// support ticket (category 'password_reset') and an admin sets a temporary
// password with the existing PATCH /api/admin/users/:id/reset-password,
// then passes it to the user (phone if given).
//
// No account enumeration: the response is identical whether or not the
// email belongs to an account. A ticket is created only when the account
// exists (unknown emails would only spam the admin inbox), and an already
// open/in-progress request for the account is reused instead of piling up
// duplicates from repeated taps.
router.post(
  '/password-reset-request',
  passwordResetRequestIpRateLimiter,
  passwordResetRequestRateLimiter,
  validate({ body: passwordResetRequestSchema }),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { email, phone } = req.body as z.infer<typeof passwordResetRequestSchema>;

      const user = await User.findOne({ email }).select('_id email');
      if (user) {
        const existing = await SupportReport.findOne({
          user: user._id,
          category: 'password_reset',
          status: { $in: ['open', 'in_progress'] },
        }).select('_id');
        if (!existing) {
          await SupportReport.create({
            user: user._id,
            category: 'password_reset',
            email: user.email,
            message: phone
              ? `Password reset requested from the login page. Contact phone: ${phone}`
              : 'Password reset requested from the login page.',
          });
        }
      }

      res.status(202).json({
        success: true,
        message:
          'If an account exists for this email, the request has been received. An administrator will contact you with a temporary password.',
      });
    } catch (error) {
      next(error);
    }
  },
);

// POST /api/auth/logout
router.post('/logout', authenticate, async (req: Request, res: Response): Promise<void> => {
  // Revoke issued tokens so a copied bearer token cannot be reused after logout.
  await User.findByIdAndUpdate(req.user!.id, { $inc: { tokenVersion: 1 } }).catch(() => undefined);
  res.clearCookie('token', {
    httpOnly: true,
    secure: isProduction,
    sameSite: cookieSameSite,
  });
  res.status(200).json({
    success: true,
    message: 'Logged out successfully',
  });
});

// GET /api/auth/me
router.get('/me', authenticate, (req: Request, res: Response): void => {
  res.status(200).json({
    success: true,
    data: {
      user: req.user!.toJSON(),
    },
  });
});

export const authRoutes = router;
