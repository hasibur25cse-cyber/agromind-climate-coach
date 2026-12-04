import { Router, Request, Response, NextFunction } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { User } from '../models/User.js';
import { AuditLog } from '../models/AuditLog.js';
import { env } from '../config/env.js';
import { authenticate, JwtPayload } from '../middleware/auth.js';
import { authRateLimiter } from '../middleware/rateLimiter.js';
import { validate } from '../middleware/validate.js';
import { AppError } from '../middleware/AppError.js';
import { UserRole, SupportedLanguage } from '@agromind/shared';
import { resolveDistrict } from '../services/districtScope.js';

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
  authRateLimiter,
  validate({ body: registerSchema }),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { name, email, password, role, language, phone, district, consent } = req.body;

      const existingUser = await User.findOne({ email });
      if (existingUser) {
        throw new AppError('An account with this email already exists', 409, 'EMAIL_EXISTS');
      }

      const passwordHash = await bcrypt.hash(password, 12);
      const canonicalDistrict = district ? (resolveDistrict(district)?.canonical ?? district) : undefined;
      const user = await User.create({
        name,
        email,
        passwordHash,
        role,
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
      await AuditLog.create({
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
  authRateLimiter,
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

      // Log login
      await AuditLog.create({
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
