import { Request, Response, NextFunction } from 'express';
import { UserRole } from '@agromind/shared';
import { AppError } from './AppError.js';

export function roleGuard(...allowedRoles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new AppError('Authentication required', 401, 'UNAUTHORIZED'));
      return;
    }

    if (!allowedRoles.includes(req.user.role)) {
      next(
        new AppError(
          `Access forbidden. Requires one of roles: [${allowedRoles.join(', ')}]`,
          403,
          'FORBIDDEN',
        ),
      );
      return;
    }

    if (req.user.role === 'officer' && !req.user.officerApproved) {
      next(new AppError('Officer account is awaiting admin approval', 403, 'OFFICER_NOT_APPROVED'));
      return;
    }

    next();
  };
}
