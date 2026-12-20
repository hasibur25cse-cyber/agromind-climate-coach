import { createHash } from 'node:crypto';
import type { Request, Response } from 'express';
import rateLimit, { type Options } from 'express-rate-limit';

/**
 * Rate limiting (fix #26).
 *
 * Root cause of the old behaviour: every limiter keyed on `req.ip` only,
 * the app never set `trust proxy`, so behind Render's proxy ALL users
 * shared the proxy's IP bucket — 5 auth attempts per 15 minutes for the
 * whole site, successful logins counted too. One user locked out everyone
 * for up to 15 minutes.
 *
 * Now (with `trust proxy = 1` in app.ts so `req.ip` is the real client):
 * - Login is limited per account + IP, counting FAILED attempts only.
 *   The window is 30 s, so a lockout can never exceed 30 seconds, and a
 *   different account (even from the same IP/NAT) is never affected.
 * - A generous per-IP failed-login cap remains purely as a credential-
 *   stuffing brake (100 failed attempts / 30 s from one IP).
 * - Register is limited per account + IP plus a generous per-IP cap, so
 *   many people registering at once from one NAT do not block each other.
 * - Authenticated API/advisor/etc. limiters key on IP + a hash of the
 *   bearer token, so users behind one NAT get separate buckets.
 */

const isTest = process.env.NODE_ENV === 'test';

/** Lockout ceiling for auth: a blocked login frees within this window. */
export const AUTH_WINDOW_MS = 30_000;
export const LOGIN_MAX_FAILED_PER_ACCOUNT_IP = 5;
export const LOGIN_MAX_FAILED_PER_IP = 100;
export const REGISTER_MAX_PER_ACCOUNT_IP = 5;
export const REGISTER_MAX_PER_IP = 60;

/** IPv6 addresses are bucketed by /64 so one host cannot rotate addresses. */
export function ipKey(req: Request): string {
  const ip = (req.ip || req.socket?.remoteAddress || 'unknown').trim().toLowerCase();
  const bare = ip.startsWith('::ffff:') ? ip.slice(7) : ip;
  if (bare.includes(':')) {
    return bare.split(':').slice(0, 4).join(':') + '::/64';
  }
  return bare;
}

function accountKey(req: Request): string {
  const email =
    typeof (req.body as { email?: unknown } | undefined)?.email === 'string'
      ? (req.body as { email: string }).email.trim().toLowerCase()
      : '';
  return email || 'no-email';
}

/** Per account + IP: one user's failures never consume another's budget. */
export function accountIpKey(req: Request): string {
  return `${ipKey(req)}|${accountKey(req)}`;
}

/** Per IP + bearer-token hash: NAT neighbours get separate buckets. */
export function ipTokenKey(req: Request): string {
  const auth = req.headers?.authorization;
  // The web client authenticates with the httpOnly cookie, not a Bearer
  // header — keying only on Authorization put every cookie user behind
  // one NAT into a single shared bucket.
  const cookieToken =
    typeof (req as Request & { cookies?: Record<string, unknown> }).cookies?.token === 'string'
      ? ((req as Request & { cookies: Record<string, string> }).cookies.token as string)
      : '';
  const credential = typeof auth === 'string' && auth.length > 0 ? auth : cookieToken;
  if (credential) {
    const hash = createHash('sha256').update(credential).digest('hex').slice(0, 16);
    return `${ipKey(req)}|tok:${hash}`;
  }
  return ipKey(req);
}

function tooManyHandler(message: string, windowMs: number) {
  return (req: Request, res: Response): void => {
    const resetTime = (req as Request & { rateLimit?: { resetTime?: Date } }).rateLimit?.resetTime;
    const retryAfterSeconds = resetTime
      ? Math.max(1, Math.ceil((resetTime.getTime() - Date.now()) / 1000))
      : Math.ceil(windowMs / 1000);
    res.setHeader('Retry-After', String(retryAfterSeconds));
    res.status(429).json({
      success: false,
      error: { code: 'TOO_MANY_REQUESTS', message, retryAfterSeconds },
    });
  };
}

type LimiterOverrides = Partial<Options> & { enforceInTest?: boolean };

function makeLimiter(overrides: LimiterOverrides) {
  const { enforceInTest, ...options } = overrides;
  return rateLimit({
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => isTest && !enforceInTest,
    ...options,
  });
}

/** Login: failed attempts only, per account + IP, ≤30 s lockout. */
export function createLoginRateLimiter(overrides: LimiterOverrides = {}) {
  return makeLimiter({
    windowMs: AUTH_WINDOW_MS,
    max: LOGIN_MAX_FAILED_PER_ACCOUNT_IP,
    keyGenerator: accountIpKey,
    skipSuccessfulRequests: true,
    handler: tooManyHandler(
      'Too many failed login attempts for this account. Please try again in a few seconds (within 30 seconds).',
      AUTH_WINDOW_MS,
    ),
    ...overrides,
  });
}

/** Login brake per IP (failed only, generous): credential-stuffing guard. */
export function createLoginIpRateLimiter(overrides: LimiterOverrides = {}) {
  return makeLimiter({
    windowMs: AUTH_WINDOW_MS,
    max: LOGIN_MAX_FAILED_PER_IP,
    keyGenerator: ipKey,
    skipSuccessfulRequests: true,
    handler: tooManyHandler(
      'Too many failed login attempts from this network. Please try again in a few seconds (within 30 seconds).',
      AUTH_WINDOW_MS,
    ),
    ...overrides,
  });
}

/** Register: per account + IP so simultaneous sign-ups never collide. */
export function createRegisterRateLimiter(overrides: LimiterOverrides = {}) {
  return makeLimiter({
    windowMs: AUTH_WINDOW_MS,
    max: REGISTER_MAX_PER_ACCOUNT_IP,
    keyGenerator: accountIpKey,
    handler: tooManyHandler(
      'Too many registration attempts for this account. Please try again in a few seconds (within 30 seconds).',
      AUTH_WINDOW_MS,
    ),
    ...overrides,
  });
}

export function createRegisterIpRateLimiter(overrides: LimiterOverrides = {}) {
  return makeLimiter({
    windowMs: AUTH_WINDOW_MS,
    max: REGISTER_MAX_PER_IP,
    keyGenerator: ipKey,
    handler: tooManyHandler(
      'Too many registration attempts from this network. Please try again in a few seconds (within 30 seconds).',
      AUTH_WINDOW_MS,
    ),
    ...overrides,
  });
}

/**
 * Change-password: failed attempts only, per IP + token. Without this,
 * a stolen session token could brute-force the current password at
 * global-API-limiter speed; 5 failures per 30 s (same lockout ceiling
 * as login) keeps legitimate typos painless.
 */
export function createChangePasswordRateLimiter(overrides: LimiterOverrides = {}) {
  return makeLimiter({
    windowMs: AUTH_WINDOW_MS,
    max: LOGIN_MAX_FAILED_PER_ACCOUNT_IP,
    keyGenerator: ipTokenKey,
    skipSuccessfulRequests: true,
    handler: tooManyHandler(
      'Too many failed password-change attempts. Please try again in a few seconds (within 30 seconds).',
      AUTH_WINDOW_MS,
    ),
    ...overrides,
  });
}

/**
 * Account deletion re-checks the password, so a stolen session token
 * could otherwise brute-force it at global-API-limiter speed (and then
 * delete the account). Same failed-only budget as change-password.
 */
export function createDeleteAccountRateLimiter(overrides: LimiterOverrides = {}) {
  return makeLimiter({
    windowMs: AUTH_WINDOW_MS,
    max: LOGIN_MAX_FAILED_PER_ACCOUNT_IP,
    keyGenerator: ipTokenKey,
    skipSuccessfulRequests: true,
    handler: tooManyHandler(
      'Too many failed account-deletion attempts. Please try again in a few seconds (within 30 seconds).',
      AUTH_WINDOW_MS,
    ),
    ...overrides,
  });
}

/**
 * Password-reset request (public, login page): creates an admin-visible
 * support ticket, so abuse means ticket spam against one account or from
 * one network. Per account + IP (3 / 15 min — a locked-out user needs one
 * request, retries are harmless) plus a per-IP cap (20 / 15 min) so one
 * network cannot flood the inbox with many accounts' tickets.
 */
export function createPasswordResetRequestRateLimiter(overrides: LimiterOverrides = {}) {
  return makeLimiter({
    windowMs: 15 * 60 * 1000,
    max: 3,
    keyGenerator: accountIpKey,
    handler: tooManyHandler(
      'Too many password reset requests for this account. Please try again after 15 minutes.',
      15 * 60 * 1000,
    ),
    ...overrides,
  });
}

export function createPasswordResetRequestIpRateLimiter(overrides: LimiterOverrides = {}) {
  return makeLimiter({
    windowMs: 15 * 60 * 1000,
    max: 20,
    keyGenerator: ipKey,
    handler: tooManyHandler(
      'Too many password reset requests from this network. Please try again after 15 minutes.',
      15 * 60 * 1000,
    ),
    ...overrides,
  });
}

export const passwordResetRequestRateLimiter = createPasswordResetRequestRateLimiter();
export const passwordResetRequestIpRateLimiter = createPasswordResetRequestIpRateLimiter();
export const changePasswordRateLimiter = createChangePasswordRateLimiter();
export const deleteAccountRateLimiter = createDeleteAccountRateLimiter();
export const loginRateLimiter = createLoginRateLimiter();
export const loginIpRateLimiter = createLoginIpRateLimiter();
export const registerRateLimiter = createRegisterRateLimiter();
export const registerIpRateLimiter = createRegisterIpRateLimiter();

/** Back-compat alias (per account + IP, 30 s window). Prefer the specific ones. */
export const authRateLimiter = createLoginRateLimiter();

export const advisorRateLimiter = makeLimiter({
  windowMs: 15 * 60 * 1000,
  // Generous per-user cap (IP+token): normal questioning is effectively
  // unlimited; this only stops automated abuse floods.
  max: 1000,
  keyGenerator: ipTokenKey,
  handler: tooManyHandler('Too many question requests. Please wait a moment and try again.', 15 * 60 * 1000),
});

export const embeddingsRateLimiter = makeLimiter({
  windowMs: 15 * 60 * 1000,
  max: 300,
  keyGenerator: ipTokenKey,
  handler: tooManyHandler('Too many embedding requests. Please try again after 15 minutes.', 15 * 60 * 1000),
});

/**
 * Paths exempt from the GLOBAL api limiter: AI question routes carry their
 * own per-user limiter (advisorRateLimiter) — double-counting them here
 * made the global 600/15min cap the real ceiling on legitimate unlimited
 * questioning once dashboard traffic was added. Health probes likewise
 * must never consume a user bucket.
 */
export function isApiRateLimitExemptPath(path: string): boolean {
  return (
    path === '/health' ||
    path.startsWith('/health/') ||
    path === '/advisor' || path.startsWith('/advisor/') ||
    path === '/assistant' || path.startsWith('/assistant/') ||
    path === '/agents' || path.startsWith('/agents/') ||
    path === '/embeddings' || path.startsWith('/embeddings/')
  );
}

export const apiRateLimiter = makeLimiter({
  windowMs: 15 * 60 * 1000,
  // req.path here is relative to the /api mount point.
  skip: (req) => isTest || isApiRateLimitExemptPath(req.path),
  // Per user (IP + token), not per shared IP: a busy dashboard session is
  // fine and NAT neighbours never share this budget.
  max: 5000, // global API bucket must never throttle normal AI questioning
  keyGenerator: ipTokenKey,
  handler: tooManyHandler('Rate limit exceeded. Please slow down your requests.', 15 * 60 * 1000),
});

/** Community/support writes: generous per-user cap against spam floods,
 * far above normal posting (30 writes / 15 min per IP+token). */
export const communityWriteRateLimiter = makeLimiter({
  windowMs: 15 * 60 * 1000,
  max: 30,
  keyGenerator: ipTokenKey,
  handler: tooManyHandler('Too many community posts. Please try again after 15 minutes.', 15 * 60 * 1000),
});

export const supportWriteRateLimiter = makeLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  keyGenerator: ipTokenKey,
  handler: tooManyHandler('Too many support reports. Please try again after 15 minutes.', 15 * 60 * 1000),
});

/**
 * Webhook test delivery triggers a real outbound POST to a
 * user-registered URL — cap it well below the global API bucket so a
 * compromised officer account cannot use it to hammer a receiver.
 */
export const webhookTestRateLimiter = makeLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  keyGenerator: ipTokenKey,
  handler: tooManyHandler('Too many webhook test deliveries. Please try again after 15 minutes.', 15 * 60 * 1000),
});

export const marketplaceWriteRateLimiter = makeLimiter({
  windowMs: 15 * 60 * 1000,
  max: 30,
  keyGenerator: ipTokenKey,
  handler: tooManyHandler('Too many marketplace requests. Please try again after 15 minutes.', 15 * 60 * 1000),
});

/** Announcement creation (admin/officer broadcast): tight per-user cap so
 * a compromised account cannot flood every farmer's bell. */
export const announcementWriteRateLimiter = makeLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  keyGenerator: ipTokenKey,
  handler: tooManyHandler('Too many announcements. Please try again after 15 minutes.', 15 * 60 * 1000),
});

/** Client error reports + AI-answer feedback: small writes, tight cap so
 * an error loop or script cannot flood the collections. */
/** Small per-user writes added overnight (saved items, market watchlist,
 * profile edit): generous for real use, stops scripted flooding. */
export const userWriteRateLimiter = makeLimiter({
  windowMs: 15 * 60 * 1000,
  max: 60,
  keyGenerator: ipTokenKey,
  handler: tooManyHandler('Too many changes. Please try again after 15 minutes.', 15 * 60 * 1000),
});

export const clientReportRateLimiter = makeLimiter({
  windowMs: 15 * 60 * 1000,
  max: 30,
  keyGenerator: ipTokenKey,
  handler: tooManyHandler('Too many reports. Please try again after 15 minutes.', 15 * 60 * 1000),
});
