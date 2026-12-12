import { createHash } from 'node:crypto';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { estimateTokens } from './tokenOptimization.js';

/**
 * Round 3 Track A — Gemini explicit context caching (cachedContents API).
 *
 * Env-gated: only active when GEMINI_CONTEXT_CACHE=1 and the provider is
 * Gemini. With zero new env this module is never called and requests are
 * byte-identical to before.
 *
 * What gets cached: the stable part of a grounded prompt — the system
 * instructions plus the verified knowledge excerpts. The farmer's actual
 * question stays in the per-request contents. A cache entry is keyed by
 * SHA-256(model + stable context), so repeated questions over the same
 * excerpts (common FAQ pattern) reuse one cache; different excerpts get
 * their own entry.
 *
 * Honesty rules:
 *  - Any cache API error -> null -> caller sends the normal uncached
 *    request. Caching can never break or change an answer's content.
 *  - Below GEMINI_CACHE_MIN_TOKENS (default 1024 estimated tokens; the
 *    Gemini API itself enforces a per-model minimum) we do not even try,
 *    and we log that plainly instead of claiming a cache hit.
 *  - Hit/miss/skip are logged with the reason; token figures are
 *    estimates, never billed-usage claims.
 */

const GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com';
const REQUEST_TIMEOUT_MS = 15_000;

export type ContextCacheOutcome =
  | 'hit'
  | 'created'
  | 'disabled'
  | 'below_min_tokens'
  | 'error_fallback';

export interface ContextCacheResult {
  /** cachedContents resource name, e.g. "cachedContents/abc123". */
  name: string | null;
  outcome: ContextCacheOutcome;
  estimatedCachedTokens: number;
}

interface CacheEntry {
  name: string;
  expiresAt: number;
}

const registry = new Map<string, CacheEntry>();

export function isContextCacheEnabled(envLike: NodeJS.ProcessEnv = process.env): boolean {
  return (envLike.GEMINI_CONTEXT_CACHE ?? env.GEMINI_CONTEXT_CACHE) === '1';
}

function cacheTtlSeconds(envLike: NodeJS.ProcessEnv = process.env): number {
  const raw = Number(envLike.GEMINI_CACHE_TTL_SECONDS ?? env.GEMINI_CACHE_TTL_SECONDS);
  if (!Number.isFinite(raw) || raw < 60) return 3600;
  return Math.min(Math.floor(raw), 86_400);
}

function cacheMinTokens(envLike: NodeJS.ProcessEnv = process.env): number {
  const raw = Number(envLike.GEMINI_CACHE_MIN_TOKENS ?? env.GEMINI_CACHE_MIN_TOKENS);
  if (!Number.isFinite(raw) || raw < 0) return 1024;
  return Math.floor(raw);
}

export function contextCacheKey(model: string, stableContext: string): string {
  return createHash('sha256').update(`${model}\n${stableContext}`).digest('hex');
}

/** Test hook: forget all in-process cache entries. */
export function clearContextCacheRegistry(): void {
  registry.clear();
}

export interface ContextCacheDeps {
  fetchFn?: typeof fetch;
  apiKey?: string;
  envLike?: NodeJS.ProcessEnv;
  now?: () => number;
}

/**
 * Get (or create) a Gemini cachedContents entry for `stableContext`.
 * Returns name=null on disabled/below-minimum/error — the caller then
 * sends the ordinary uncached prompt. Never throws.
 */
export async function getOrCreateContextCache(options: {
  model: string;
  /** Stable instructions + verified excerpts (the cacheable prefix). */
  stableContext: string;
  deps?: ContextCacheDeps;
}): Promise<ContextCacheResult> {
  const deps = options.deps ?? {};
  const estimatedCachedTokens = estimateTokens(options.stableContext);

  if (!isContextCacheEnabled(deps.envLike) || env.LLM_PROVIDER !== 'gemini') {
    return { name: null, outcome: 'disabled', estimatedCachedTokens };
  }
  if (estimatedCachedTokens < cacheMinTokens(deps.envLike)) {
    logger.info(
      { estimatedCachedTokens, minTokens: cacheMinTokens(deps.envLike) },
      'Gemini context cache skipped: stable context below minimum token threshold (uncached request)',
    );
    return { name: null, outcome: 'below_min_tokens', estimatedCachedTokens };
  }

  const now = deps.now?.() ?? Date.now();
  const key = contextCacheKey(options.model, options.stableContext);
  const existing = registry.get(key);
  if (existing && existing.expiresAt > now) {
    logger.info(
      { cache: existing.name, estimatedCachedTokens },
      'Gemini context cache HIT: reusing cached stable context',
    );
    return { name: existing.name, outcome: 'hit', estimatedCachedTokens };
  }
  if (existing) registry.delete(key);

  const fetchFn = deps.fetchFn ?? fetch;
  const apiKey = deps.apiKey ?? env.LLM_API_KEY;
  const ttlSeconds = cacheTtlSeconds(deps.envLike);
  try {
    const response = await fetchFn(`${GEMINI_BASE_URL}/v1beta/cachedContents`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        model: `models/${options.model}`,
        contents: [{ role: 'user', parts: [{ text: options.stableContext }] }],
        ttl: `${ttlSeconds}s`,
      }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!response.ok) {
      logger.warn(
        { status: response.status, model: options.model },
        'Gemini context cache creation failed; falling back to uncached request',
      );
      return { name: null, outcome: 'error_fallback', estimatedCachedTokens };
    }
    const payload = (await response.json()) as { name?: unknown };
    const name = typeof payload.name === 'string' ? payload.name : null;
    if (!name || !name.startsWith('cachedContents/')) {
      logger.warn(
        { model: options.model },
        'Gemini context cache response had no usable name; falling back to uncached request',
      );
      return { name: null, outcome: 'error_fallback', estimatedCachedTokens };
    }
    // Expire our registry entry slightly before the server-side TTL so we
    // never reference a cache Gemini has already dropped.
    registry.set(key, { name, expiresAt: now + Math.max(ttlSeconds - 60, 30) * 1000 });
    logger.info(
      { cache: name, estimatedCachedTokens, ttlSeconds },
      'Gemini context cache MISS: created cachedContents entry for stable context',
    );
    return { name, outcome: 'created', estimatedCachedTokens };
  } catch (error) {
    logger.warn(
      { err: error, model: options.model },
      'Gemini context cache creation errored; falling back to uncached request',
    );
    return { name: null, outcome: 'error_fallback', estimatedCachedTokens };
  }
}
