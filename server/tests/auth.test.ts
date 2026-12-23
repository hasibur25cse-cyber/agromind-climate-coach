import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { app } from '../src/app.js';
import { User } from '../src/models/User.js';
import { AuditLog } from '../src/models/AuditLog.js';
import { env } from '../src/config/env.js';

describe('Auth Endpoints (/api/auth)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(AuditLog, 'create').mockResolvedValue({} as any);
  });

  describe('POST /api/auth/register', () => {
    it('rejects registration when explicit consent is false (Rule 6)', async () => {
      const res = await request(app).post('/api/auth/register').send({
        name: 'Rahim Mia',
        email: 'rahim@agromind.local',
        password: 'Password123!',
        role: 'farmer',
        language: 'bn',
        consent: {
          dataProcessing: false,
        },
      });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('rejects registration when password is less than 8 characters', async () => {
      const res = await request(app).post('/api/auth/register').send({
        name: 'Rahim Mia',
        email: 'rahim@agromind.local',
        password: 'short',
        role: 'farmer',
        language: 'bn',
        consent: {
          dataProcessing: true,
        },
      });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('rejects registration when email already exists with 409 Conflict', async () => {
      vi.spyOn(User, 'findOne').mockResolvedValueOnce({ id: '123' } as any);

      const res = await request(app).post('/api/auth/register').send({
        name: 'Rahim Mia',
        email: 'existing@agromind.local',
        password: 'Password123!',
        role: 'farmer',
        language: 'bn',
        consent: {
          dataProcessing: true,
        },
      });

      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('EMAIL_EXISTS');
    });

    it('successfully registers farmer with valid credentials and explicit consent', async () => {
      vi.spyOn(User, 'findOne').mockResolvedValueOnce(null);
        vi.spyOn(User, 'exists').mockResolvedValue(null as never);
      const mockCreatedUser = {
        id: '65f1a2b3c4d5e6f7a8b9c0d1',
        name: 'Karim Ullah',
        email: 'karim@agromind.local',
        role: 'farmer',
        language: 'bn',
        consent: { dataProcessing: true, acceptedAt: new Date() },
        toJSON: () => ({
          id: '65f1a2b3c4d5e6f7a8b9c0d1',
          name: 'Karim Ullah',
          email: 'karim@agromind.local',
          role: 'farmer',
          language: 'bn',
          consent: { dataProcessing: true, acceptedAt: new Date().toISOString() },
        }),
      };
      vi.spyOn(User, 'create').mockResolvedValueOnce(mockCreatedUser as any);

      const res = await request(app).post('/api/auth/register').send({
        name: 'Karim Ullah',
        email: 'karim@agromind.local',
        password: 'SecurePassword123!',
        role: 'farmer',
        language: 'bn',
        consent: {
          dataProcessing: true,
        },
      });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.user.email).toBe('karim@agromind.local');
      expect(res.body.data.token).toBeDefined();
      expect(res.headers['set-cookie']).toBeDefined();
      expect(res.headers['set-cookie'][0]).toContain('token=');
      expect(res.headers['set-cookie'][0]).toContain('HttpOnly');
    });
  });

  describe('POST /api/auth/login', () => {
    it('returns 401 when email is not found', async () => {
      vi.spyOn(User, 'findOne').mockReturnValueOnce({
        select: vi.fn().mockResolvedValueOnce(null),
      } as any);

      const res = await request(app).post('/api/auth/login').send({
        email: 'notfound@agromind.local',
        password: 'Password123!',
      });

      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
    });

    it('returns 401 when password does not match', async () => {
      const mockUser = {
        id: '65f1a2b3c4d5e6f7a8b9c0d1',
        email: 'farmer@agromind.local',
        comparePassword: vi.fn().mockResolvedValueOnce(false),
      };
      vi.spyOn(User, 'findOne').mockReturnValueOnce({
        select: vi.fn().mockResolvedValueOnce(mockUser),
      } as any);

      const res = await request(app).post('/api/auth/login').send({
        email: 'farmer@agromind.local',
        password: 'WrongPassword!',
      });

      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
    });

    it('successfully logs in with valid credentials and sets httpOnly cookie', async () => {
      const mockUser = {
        id: '65f1a2b3c4d5e6f7a8b9c0d1',
        email: 'farmer@agromind.local',
        role: 'farmer',
        language: 'bn',
        comparePassword: vi.fn().mockResolvedValueOnce(true),
        toJSON: () => ({
          id: '65f1a2b3c4d5e6f7a8b9c0d1',
          email: 'farmer@agromind.local',
          role: 'farmer',
          language: 'bn',
        }),
      };
      vi.spyOn(User, 'findOne').mockReturnValueOnce({
        select: vi.fn().mockResolvedValueOnce(mockUser),
      } as any);

      const res = await request(app).post('/api/auth/login').send({
        email: 'farmer@agromind.local',
        password: 'CorrectPassword123!',
      });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.user.email).toBe('farmer@agromind.local');
      expect(res.body.data.token).toBeDefined();
      expect(res.headers['set-cookie'][0]).toContain('token=');
    });
  });

  describe('POST /api/auth/logout', () => {
    it('clears token cookie on logout', async () => {
      const mockUser = {
        id: '65f1a2b3c4d5e6f7a8b9c0d1',
        role: 'farmer',
        email: 'farmer@agromind.local',
      };
      vi.spyOn(User, 'findById').mockResolvedValueOnce(mockUser as any);
      const token = jwt.sign(
        { userId: mockUser.id, role: mockUser.role, email: mockUser.email },
        env.JWT_SECRET,
      );

      const res = await request(app)
        .post('/api/auth/logout')
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.headers['set-cookie'][0]).toContain('token=;');
    });
  });

  describe('GET /api/auth/me', () => {
    it('returns 401 when no token is provided', async () => {
      const res = await request(app).get('/api/auth/me');
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('UNAUTHORIZED');
    });

    it('returns current user profile when valid token provided', async () => {
      const mockUser = {
        id: '65f1a2b3c4d5e6f7a8b9c0d1',
        role: 'farmer',
        email: 'farmer@agromind.local',
        name: 'Rahim Mia',
        language: 'bn',
        consent: { dataProcessing: true, acceptedAt: new Date() },
        toJSON: () => ({
          id: '65f1a2b3c4d5e6f7a8b9c0d1',
          name: 'Rahim Mia',
          email: 'farmer@agromind.local',
          role: 'farmer',
          language: 'bn',
        }),
      };
      vi.spyOn(User, 'findById').mockResolvedValueOnce(mockUser as any);
      const token = jwt.sign(
        { userId: mockUser.id, role: mockUser.role, email: mockUser.email },
        env.JWT_SECRET,
      );

      const res = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.user.email).toBe('farmer@agromind.local');
      expect(res.body.data.user.name).toBe('Rahim Mia');
    });
  });

  describe('Super admin email (SUPER_ADMIN_EMAIL)', () => {
    const SUPER = 'owner@agromind.local';

    it('registers the super-admin email as admin even when farmer is requested', async () => {
      process.env.SUPER_ADMIN_EMAIL = SUPER;
      try {
        vi.spyOn(User, 'findOne').mockResolvedValueOnce(null);
        vi.spyOn(User, 'exists').mockResolvedValue(null as never);
        const createSpy = vi.spyOn(User, 'create').mockImplementationOnce(async (doc: any) => ({
          id: '65f1a2b3c4d5e6f7a8b9c0d2',
          ...doc,
          toJSON: () => ({ id: '65f1a2b3c4d5e6f7a8b9c0d2', email: doc.email, role: doc.role }),
        }) as any);

        const res = await request(app).post('/api/auth/register').send({
          name: 'Site Owner',
          email: SUPER,
          password: 'SecurePassword123!',
          role: 'farmer',
          language: 'bn',
          consent: { dataProcessing: true },
        });

        expect(res.status).toBe(201);
        expect((createSpy.mock.calls[0][0] as any).role).toBe('admin');
        expect(res.body.data.user.role).toBe('admin');
      } finally {
        delete process.env.SUPER_ADMIN_EMAIL;
      }
    });

    it('promotes the super-admin email to admin on login', async () => {
      process.env.SUPER_ADMIN_EMAIL = SUPER;
      try {
        const save = vi.fn().mockResolvedValue(undefined);
        const mockUser: any = {
          id: '65f1a2b3c4d5e6f7a8b9c0d2',
          email: SUPER,
          role: 'farmer',
          language: 'bn',
          save,
          comparePassword: vi.fn().mockResolvedValueOnce(true),
          toJSON: () => ({ id: '65f1a2b3c4d5e6f7a8b9c0d2', email: SUPER, role: mockUser.role }),
        };
        vi.spyOn(User, 'findOne').mockReturnValueOnce({
          select: vi.fn().mockResolvedValueOnce(mockUser),
        } as any);
        vi.spyOn(User, 'exists').mockResolvedValue(null as never);
        // Promotion is a targeted $set, not a full-document save() (issue 27).
        const updateSpy = vi
          .spyOn(User, 'findByIdAndUpdate')
          .mockResolvedValueOnce(mockUser as any);

        const res = await request(app).post('/api/auth/login').send({
          email: SUPER,
          password: 'CorrectPassword123!',
        });

        expect(res.status).toBe(200);
        expect(mockUser.role).toBe('admin');
        expect(updateSpy).toHaveBeenCalledWith(mockUser.id, {
          $set: { role: 'admin', officerApproved: false },
        });
        expect(save).not.toHaveBeenCalled();
        expect(res.body.data.user.role).toBe('admin');
      } finally {
        delete process.env.SUPER_ADMIN_EMAIL;
      }
    });

    it('does not promote any other email on login', async () => {
      process.env.SUPER_ADMIN_EMAIL = SUPER;
      try {
        const save = vi.fn().mockResolvedValue(undefined);
        const mockUser: any = {
          id: '65f1a2b3c4d5e6f7a8b9c0d3',
          email: 'someone-else@agromind.local',
          role: 'farmer',
          language: 'bn',
          save,
          comparePassword: vi.fn().mockResolvedValueOnce(true),
          toJSON: () => ({ id: '65f1a2b3c4d5e6f7a8b9c0d3', email: mockUser.email, role: mockUser.role }),
        };
        vi.spyOn(User, 'findOne').mockReturnValueOnce({
          select: vi.fn().mockResolvedValueOnce(mockUser),
        } as any);
        vi.spyOn(User, 'exists').mockResolvedValue(null as never);

        const res = await request(app).post('/api/auth/login').send({
          email: 'someone-else@agromind.local',
          password: 'CorrectPassword123!',
        });

        expect(res.status).toBe(200);
        expect(mockUser.role).toBe('farmer');
        expect(save).not.toHaveBeenCalled();
      } finally {
        delete process.env.SUPER_ADMIN_EMAIL;
      }
    });
  });
});