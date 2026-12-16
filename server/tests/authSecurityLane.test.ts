import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { app } from '../src/app.js';
import { env } from '../src/config/env.js';
import { User } from '../src/models/User.js';
import { createChangePasswordRateLimiter } from '../src/middleware/rateLimiter.js';

/**
 * Security audit lane AUTH/JWT/CORS/HEADERS regression tests.
 * Defects fixed alongside this file:
 * 1. No CSRF defence despite SameSite=None production cookies.
 * 2. JWT verify accepted any HMAC alg; malformed payloads could 500.
 * 3. Login skipped bcrypt for unknown emails (timing enumeration).
 * 4. New passwords over bcrypt's 72-byte limit were silently truncated.
 * 5. Change-password had no failed-attempt rate limit.
 */

const USER_ID = '65f1a2b3c4d5e6f7a8b9c0d1';

beforeEach(() => {
  vi.restoreAllMocks();
});

describe('CSRF origin guard (SameSite=None cookie)', () => {
  it('blocks a cookie-authenticated mutating request from a foreign origin', async () => {
    const res = await request(app)
      .post('/api/auth/logout')
      .set('Cookie', 'token=some-token')
      .set('Origin', 'https://evil.example');
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('CSRF_ORIGIN_MISMATCH');
  });

  it('blocks login CSRF (foreign origin, no cookie yet)', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .set('Origin', 'https://evil.example')
      .send({ email: 'a@example.com', password: 'whatever123' });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('CSRF_ORIGIN_MISMATCH');
  });

  it('allows an allowlisted origin through to normal auth handling', async () => {
    const res = await request(app)
      .post('/api/auth/logout')
      .set('Cookie', 'token=not-a-real-token')
      .set('Origin', 'http://localhost:5173');
    // Guard passed; the bogus token is rejected by authenticate instead.
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('INVALID_TOKEN');
  });

  it('allows a same-host origin (SPA served by the API itself)', async () => {
    const res = await request(app)
      .post('/api/auth/logout')
      .set('Cookie', 'token=not-a-real-token')
      .set('Host', 'api.example.com')
      .set('Origin', 'https://api.example.com');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('INVALID_TOKEN');
  });

  it('does not block Bearer-only requests (no ambient cookie authority)', async () => {
    const res = await request(app)
      .post('/api/auth/logout')
      .set('Authorization', 'Bearer not-a-real-token')
      .set('Origin', 'https://evil.example');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('INVALID_TOKEN');
  });

  it('does not block safe methods', async () => {
    const res = await request(app)
      .get('/api/auth/me')
      .set('Cookie', 'token=not-a-real-token')
      .set('Origin', 'https://evil.example');
    expect(res.status).toBe(401);
  });
});

describe('JWT verification hardening', () => {
  it('rejects a same-secret token signed with a different HMAC alg', async () => {
    const token = jwt.sign(
      { userId: USER_ID, role: 'farmer', email: 'a@example.com' },
      env.JWT_SECRET,
      { algorithm: 'HS384', expiresIn: '1h' },
    );
    const res = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('INVALID_TOKEN');
  });

  it('rejects a payload without a userId as 401, not 500', async () => {
    const token = jwt.sign({ role: 'admin', email: 'a@example.com' }, env.JWT_SECRET, {
      expiresIn: '1h',
    });
    const res = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('INVALID_TOKEN');
  });

  it('rejects a non-numeric tv claim', async () => {
    const token = jwt.sign(
      { userId: USER_ID, role: 'farmer', email: 'a@example.com', tv: '0' },
      env.JWT_SECRET,
      { expiresIn: '1h' },
    );
    const res = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('INVALID_TOKEN');
  });
});

describe('login timing equalisation', () => {
  it('runs a bcrypt compare even when the email does not exist', async () => {
    const compareSpy = vi
      .spyOn(bcrypt, 'compare')
      .mockResolvedValue(false as never);
    vi.spyOn(User, 'findOne').mockReturnValueOnce({
      select: vi.fn().mockResolvedValueOnce(null),
    } as never);

    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'ghost@example.com', password: 'whatever123' });

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
    expect(compareSpy).toHaveBeenCalledTimes(1);
    expect(compareSpy.mock.calls[0][0]).toBe('whatever123');
    // Cost-12 dummy hash, same work factor as real accounts.
    expect(String(compareSpy.mock.calls[0][1])).toMatch(/^\$2a\$12\$/);
  });
});

describe('new-password 72-byte bcrypt limit', () => {
  const base = {
    name: 'Rahim Mia',
    email: 'rahim@example.com',
    role: 'farmer',
    language: 'bn',
    consent: { dataProcessing: true },
  };

  it('rejects a 73-byte password at registration', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ ...base, password: 'a'.repeat(73) });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('counts bytes, not characters (37 two-byte chars = 74 bytes)', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ ...base, password: 'é'.repeat(37) });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('accepts exactly 72 bytes (passes validation to the duplicate check)', async () => {
    vi.spyOn(User, 'findOne').mockResolvedValueOnce({ id: USER_ID } as never);
    const res = await request(app)
      .post('/api/auth/register')
      .send({ ...base, password: 'a'.repeat(72) });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('EMAIL_EXISTS');
  });
});

describe('change-password failed-attempt limiter', () => {
  function limiterApp() {
    const testApp = express();
    testApp.use(express.json());
    testApp.post(
      '/change-password',
      createChangePasswordRateLimiter({ enforceInTest: true }),
      (req, res) => {
        if (req.body.currentPassword === 'correct-password') {
          res.status(200).json({ success: true });
        } else {
          res.status(400).json({ success: false });
        }
      },
    );
    return testApp;
  }

  it('limits after 5 failures for one token, other tokens unaffected', async () => {
    const testApp = limiterApp();
    for (let i = 0; i < 5; i += 1) {
      const res = await request(testApp)
        .post('/change-password')
        .set('Authorization', 'Bearer token-a')
        .send({ currentPassword: 'wrong-password' });
      expect(res.status).toBe(400);
    }
    const limited = await request(testApp)
      .post('/change-password')
      .set('Authorization', 'Bearer token-a')
      .send({ currentPassword: 'correct-password' });
    expect(limited.status).toBe(429);
    expect(limited.body.error.code).toBe('TOO_MANY_REQUESTS');
    expect(limited.body.error.retryAfterSeconds).toBeLessThanOrEqual(30);

    const other = await request(testApp)
      .post('/change-password')
      .set('Authorization', 'Bearer token-b')
      .send({ currentPassword: 'correct-password' });
    expect(other.status).toBe(200);
  });

  it('does not count successful changes', async () => {
    const testApp = limiterApp();
    for (let i = 0; i < 8; i += 1) {
      const res = await request(testApp)
        .post('/change-password')
        .set('Authorization', 'Bearer token-c')
        .send({ currentPassword: 'correct-password' });
      expect(res.status).toBe(200);
    }
  });
});

describe('security headers and CORS allowlist', () => {
  it('sets helmet headers and hides x-powered-by', async () => {
    const res = await request(app).get('/api/health');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('SAMEORIGIN');
    expect(res.headers['content-security-policy']).toContain("default-src 'self'");
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('reflects only allowlisted origins, with credentials', async () => {
    const allowed = await request(app)
      .get('/api/health')
      .set('Origin', 'http://localhost:5173');
    expect(allowed.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    expect(allowed.headers['access-control-allow-credentials']).toBe('true');

    const foreign = await request(app)
      .get('/api/health')
      .set('Origin', 'https://evil.example');
    expect(foreign.headers['access-control-allow-origin']).toBeUndefined();
  });
});
