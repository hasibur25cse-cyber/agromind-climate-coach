import { Redis } from 'ioredis';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { getStorageModes } from './storageModes.js';

/**
 * Response cache (Track 5): Redis when REDIS_URL is set (Upstash
 * rediss:// URLs work), in-memory otherwise — which is exactly the
 * pre-existing behaviour (the forecast service already kept an
 * in-process Map with a TTL).
 *
 * Hard rule: a cache failure must NEVER break a request. Every Redis
 * operation is wrapped; on any error we log once-ish and fall back to
 * the in-memory store. Values are JSON; callers revive Dates etc.
 */

/** Minimal Redis shape so tests can inject a mocked client. */
export interface RedisLike {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, mode: 'EX', ttlSeconds: number): Promise<unknown>;
  del(key: string): Promise<unknown>;
}

interface MemoryEntry {
  value: string;
  expiresAt: number;
}

const memory = new Map<string, MemoryEntry>();

let redisClient: Redis | null = null;
let injectedClient: RedisLike | null | undefined; // tests only
let redisErrorLogged = false;
let redisDisabled = false; // construction failed once: never retry per-request

export function getCacheMode(): 'redis' | 'memory' {
  return getStorageModes().cache.mode;
}

function getRedis(): RedisLike | null {
  if (injectedClient !== undefined) return injectedClient;
  if (redisDisabled) return null;
  // Env values pasted into a hosting dashboard often carry surrounding
  // whitespace/quotes; ioredis throws synchronously ("Invalid URL") on
  // those. Construction must NEVER throw into a request (2026-12-13:
  // market + weather endpoints 500'd in production while health stayed
  // green, because this constructor sat outside every try/catch).
  const url = env.REDIS_URL?.trim().replace(/^["']|["']$/g, '').trim();
  if (!url) return null;
  if (!redisClient) {
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== 'redis:' && parsed.protocol !== 'rediss:') {
        throw new Error(`Unsupported REDIS_URL protocol: ${parsed.protocol}`);
      }
    } catch (error) {
      redisDisabled = true;
      logger.warn(
        { err: error },
        'REDIS_URL is not a valid redis:// or rediss:// URL; using in-memory cache',
      );
      return null;
    }
    try {
        redisClient = new Redis(url, {
        // Fail fast into the memory fallback instead of queueing commands
        // behind a dead connection and stalling requests.
        maxRetriesPerRequest: 1,
        enableOfflineQueue: false,
        connectTimeout: 5_000,
      });
      redisClient.on('error', (error) => {
        if (!redisErrorLogged) {
          redisErrorLogged = true;
          logger.warn({ err: error }, 'Redis cache error; falling back to in-memory cache');
        }
      });
    } catch (error) {
      redisDisabled = true;
      redisClient = null;
      logger.warn({ err: error }, 'Redis client construction failed; using in-memory cache');
      return null;
    }
  }
  return redisClient as unknown as RedisLike;
}

/** Test hook: inject a mocked Redis client (or null to force memory). */
export function __setRedisClientForTests(client: RedisLike | null | undefined): void {
  injectedClient = client;
}

export function clearMemoryCache(): void {
  memory.clear();
}

function memoryGet(key: string): string | null {
  const entry = memory.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    memory.delete(key);
    return null;
  }
  return entry.value;
}

const MEMORY_CACHE_MAX_ENTRIES = 1000;

function memorySet(key: string, value: string, ttlSeconds: number): void {
  // Bound the in-memory layer: arbitrary cache keys (e.g. district query
  // strings) must not grow the process without limit. Map preserves
  // insertion order, so evict oldest first.
  if (!memory.has(key)) {
    while (memory.size >= MEMORY_CACHE_MAX_ENTRIES) {
      const oldest = memory.keys().next().value;
      if (oldest === undefined) break;
      memory.delete(oldest);
    }
  }
  memory.set(key, { value, expiresAt: Date.now() + ttlSeconds * 1000 });
}

/** Read a JSON value from cache. Returns null on miss or any failure. */
export async function cacheGetJson<T>(key: string): Promise<T | null> {
  const redis = getRedis();
  if (redis) {
    try {
      const raw = await redis.get(key);
      if (raw !== null) return JSON.parse(raw) as T;
      return null;
    } catch (error) {
      logger.warn({ err: error, key }, 'Redis cache read failed; using in-memory cache');
    }
  }
  const raw = memoryGet(key);
  if (raw === null) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    memory.delete(key);
    return null;
  }
}

/** Write a JSON value with a TTL. Never throws. */
export async function cacheSetJson(
  key: string,
  value: unknown,
  ttlSeconds: number,
): Promise<void> {
  let raw: string;
  try {
    raw = JSON.stringify(value);
  } catch {
    return; // unserialisable values simply are not cached
  }
  // Always keep the memory copy: it is the fallback if Redis drops, and
  // in memory mode it is the whole cache (previous behaviour).
  memorySet(key, raw, ttlSeconds);
  const redis = getRedis();
  if (redis) {
    try {
      await redis.set(key, raw, 'EX', ttlSeconds);
    } catch (error) {
      logger.warn({ err: error, key }, 'Redis cache write failed; kept in-memory copy');
    }
  }
}

/** Delete a key from both layers. Never throws. */
export async function cacheDelete(key: string): Promise<void> {
  memory.delete(key);
  const redis = getRedis();
  if (redis) {
    try {
      await redis.del(key);
    } catch (error) {
      logger.warn({ err: error, key }, 'Redis cache delete failed');
    }
  }
}
