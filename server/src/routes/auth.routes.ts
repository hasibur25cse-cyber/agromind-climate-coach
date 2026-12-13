import { Router, Request, Response, NextFunction } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { User } from '../models/User.js';
import { AuditLog } from '../models/AuditLog.js';
import { env } from '../config/env.js';
import { authenticate, JwtPayload } from '../middleware/auth.js';
import {
  loginIpRateLimiter,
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

const registerSchema = z.object({
  name: z.string().min(2, 'Name must be at least 2 characters').max(100),
  email: z.string().email('Valid email address is required').toLowerCase(),
  password: z.string().min(8, 'Password must be at least 8 characters'),
  role: z.enum(['farmer', 'officer'] as [UserRole, ...UserRole[]]).default('farmer'),
  language: z.enum(['bn', 'en'] as [SupportedLanguage, ...SupportedLanguage[]]).default('bn'),
  phone: z.string().optional(),
  district: z.string().optional(),
  consent: z.object({
    dataProcessing: z
      .boolean()
      .refine((val) => val === true, {
        message: 'Explicit consent for data processing is mandatory under Rule 6.',
      }),
  }),
});

const loginSchema = z.object({
  email: z.string().email('Valid email is required').toLowerCase(),
  password: z.string().min(1, 'Password is required'),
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

function signToken(payload: JwtPayload): string {
  return jwt.sign(payload, env.JWT_SECRET, { expiresIn: '7d' });
}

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
        role: isSuperAdminEmail(email) ? 'admin' : role,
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
        throw new AppError('Invalid email or password', 401, 'INVALID_CREDENTIALS');
      }

      const isMatch = await user.comparePassword(password);
      if (!isMatch) {
        throw new AppError('Invalid email or password', 401, 'INVALID_CREDENTIALS');
      }

      // The configured super-admin email always holds the admin role,
      // even if the account was first created as farmer/officer.
      if (isSuperAdminEmail(user.email) && user.role !== 'admin') {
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

// POST /api/auth/logout
router.post('/logout', authenticate, (_req: Request, res: Response): void => {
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
