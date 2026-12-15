import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { User, IUserDocument } from '../models/User.js';
import { AppError } from './AppError.js';
import { UserRole } from '@agromind/shared';

export interface JwtPayload {
  userId: string;
  role: UserRole;
  email: string;
  /** Token version at issue time. Absent on pre-revocation tokens = 0. */
  tv?: number;
}

declare global {
  namespace Express {
    interface Request {
      user?: IUserDocument;
      userPayload?: JwtPayload;
    }
  }
}

export async function authenticate(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    let token = req.cookies?.token;

    if (!token && req.headers.authorization?.startsWith('Bearer ')) {
      token = req.headers.authorization.split(' ')[1];
    }

    if (!token) {
      throw new AppError('Authentication required. Please log in.', 401, 'UNAUTHORIZED');
    }

    let decoded: JwtPayload;
    try {
      // Pin the algorithm: tokens are only ever issued as HS256
      // (auth.routes signToken), so no other alg — including a
      // same-secret HS384/HS512 forgery variant — is acceptable.
      decoded = jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'] }) as JwtPayload;
    } catch {
      throw new AppError('Invalid or expired authentication token', 401, 'INVALID_TOKEN');
    }
    // Shape guard: a payload without a string userId (or with a
    // non-numeric tv) must be a clean 401, never a Mongoose cast error
    // surfacing as a 500.
    if (
      typeof decoded.userId !== 'string' ||
      decoded.userId.length === 0 ||
      (decoded.tv !== undefined && typeof decoded.tv !== 'number')
    ) {
      throw new AppError('Invalid or expired authentication token', 401, 'INVALID_TOKEN');
    }

    const user = await User.findById(decoded.userId);
    if (!user) {
      throw new AppError('User belonging to this token no longer exists', 401, 'USER_NOT_FOUND');
    }
    // Revocation: password change/reset increments tokenVersion, so any
    // token issued before it (including legacy tokens without `tv`, = 0)
    // stops working immediately instead of living out its 7-day expiry.
    if ((decoded.tv ?? 0) !== (user.tokenVersion ?? 0)) {
      throw new AppError('Session revoked. Please log in again.', 401, 'TOKEN_REVOKED');
    }

    req.user = user;
    req.userPayload = decoded;
    next();
  } catch (error) {
    next(error);
  }
}
