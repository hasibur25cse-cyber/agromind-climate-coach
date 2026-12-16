import type { Request } from 'express';
import { Farm, type IFarmDocument } from '../models/Farm.js';
import { AppError } from '../middleware/AppError.js';
import { districtsMatch } from './districtScope.js';

export async function getAccessibleFarm(req: Request, farmId: string): Promise<IFarmDocument> {
  const user = req.user;
  if (!user) throw new AppError('Authentication required', 401, 'UNAUTHORIZED');

  const farm = await Farm.findById(farmId);
  if (!farm) throw new AppError('Farm not found', 404, 'NOT_FOUND');

  if (user.role === 'admin') return farm;
  // The owner always reads their own farm — including an account whose
  // role later changed farmer -> officer (PATCH/DELETE already allow
  // the owner; read access must not be stricter than write access).
  if (farm.owner.toString() === user.id) return farm;

  if (user.role === 'farmer') {
    if (farm.owner.toString() !== user.id) {
      throw new AppError('Access forbidden to this farm', 403, 'FORBIDDEN');
    }
    return farm;
  }

  if (user.role === 'officer') {
    if (!user.officerApproved) {
      throw new AppError('Officer account is awaiting admin approval', 403, 'OFFICER_NOT_APPROVED');
    }
    const assigned = farm.assignedOfficer?.toString() === user.id;
    // Normalised match (case/Bangla/legacy spelling): exact string compare
    // here blocked officers from opening their own district's message
    // threads whenever spellings differed (fixes #22/#24).
    const inDistrict = districtsMatch(farm.district, user.district);
    if (!assigned && !inDistrict) {
      throw new AppError(
        'Officers may only access farms in their own district or where assigned',
        403,
        'FORBIDDEN',
      );
    }
    return farm;
  }

  throw new AppError('Access forbidden to this farm', 403, 'FORBIDDEN');
}
