import { Request, Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import { AppError } from './AppError.js';

export function validateObjectId(idParam: string) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!mongoose.Types.ObjectId.isValid(req.params[idParam])) {
      throw new AppError('Invalid ID format', 400, 'INVALID_ID');
    }
    next();
  };
}