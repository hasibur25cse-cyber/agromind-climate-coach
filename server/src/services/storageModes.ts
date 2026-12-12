import { env } from '../config/env.js';

/**
 * Track 5 storage modes — the single source of truth for "which storage
 * backends are actually configured right now".
 *
 * Every backend is env-gated with a safe default:
 * - No DATABASE_URL / embedding key  -> keyword RAG retrieval (unchanged).
 * - No B2_* variables                -> community photos stay base64.
 * - No REDIS_URL                     -> in-memory cache (unchanged).
 *
 * Other tracks (e.g. a status page) should read getStorageModes() instead
 * of re-checking env vars, so the reported state can never drift from the
 * behaviour the services actually use. This reports CONFIGURATION only —
 * it does not claim a backend is reachable or provisioned.
 */

export interface StorageEnvSource {
  DATABASE_URL?: string;
  REDIS_URL?: string;
  B2_ENDPOINT?: string;
  B2_ACCESS_KEY_ID?: string;
  B2_SECRET_ACCESS_KEY?: string;
  B2_BUCKET?: string;
  B2_PUBLIC_URL?: string;
  GEMINI_API_KEY?: string;
  LLM_PROVIDER?: string;
  LLM_API_KEY?: string;
}

export interface StorageModes {
  vector: {
    /** DATABASE_URL is set (Postgres reachable-ness is NOT probed here). */
    databaseConfigured: boolean;
    /** A Gemini embedding key is available. */
    embeddingsConfigured: boolean;
    /** Both of the above: the semantic path may be attempted. */
    configured: boolean;
    provider: 'pgvector' | null;
    /** What retrieval actually does right now. */
    retrieval: 'semantic' | 'keyword';
    missing: string[];
  };
  objectStorage: {
    configured: boolean;
    provider: 'backblaze-b2' | null;
    mode: 'b2' | 'base64';
    /** True only when B2_PUBLIC_URL is set (public bucket / CDN);
     *  otherwise photos are served via presigned GET URLs. */
    publicUrlConfigured: boolean;
    missing: string[];
  };
  cache: {
    configured: boolean;
    provider: 'redis' | null;
    mode: 'redis' | 'memory';
    missing: string[];
  };
}

// B2_PUBLIC_URL is deliberately NOT required: free-tier B2 buckets are
// private (public buckets need payment history), so photos are served
// via presigned GET URLs. Setting B2_PUBLIC_URL opts into plain public
// URLs for a public bucket / CDN instead.
const B2_VARS = [
  'B2_ENDPOINT',
  'B2_ACCESS_KEY_ID',
  'B2_SECRET_ACCESS_KEY',
  'B2_BUCKET',
] as const;

function present(value: string | undefined): boolean {
  return typeof value === 'string' && value.trim().length > 0;
}

/**
 * The Gemini key used for embeddings: an explicit GEMINI_API_KEY wins;
 * otherwise the existing LLM key is reused when the LLM provider is
 * Gemini (same Google AI account, no second key to provision).
 */
export function resolveEmbeddingApiKey(source: StorageEnvSource = env): string {
  if (present(source.GEMINI_API_KEY)) return source.GEMINI_API_KEY!.trim();
  if (source.LLM_PROVIDER === 'gemini' && present(source.LLM_API_KEY)) {
    return source.LLM_API_KEY!.trim();
  }
  return '';
}

export function getStorageModes(source: StorageEnvSource = env): StorageModes {
  const databaseConfigured = present(source.DATABASE_URL);
  const embeddingsConfigured = resolveEmbeddingApiKey(source).length > 0;
  const vectorMissing: string[] = [];
  if (!databaseConfigured) vectorMissing.push('DATABASE_URL');
  if (!embeddingsConfigured) vectorMissing.push('GEMINI_API_KEY (or LLM_API_KEY with LLM_PROVIDER=gemini)');
  const vectorConfigured = databaseConfigured && embeddingsConfigured;

  const b2Missing = B2_VARS.filter((name) => !present(source[name]));
  const b2Configured = b2Missing.length === 0;

  const redisConfigured = present(source.REDIS_URL);

  return {
    vector: {
      databaseConfigured,
      embeddingsConfigured,
      configured: vectorConfigured,
      provider: vectorConfigured ? 'pgvector' : null,
      retrieval: vectorConfigured ? 'semantic' : 'keyword',
      missing: vectorMissing,
    },
    objectStorage: {
      configured: b2Configured,
      provider: b2Configured ? 'backblaze-b2' : null,
      mode: b2Configured ? 'b2' : 'base64',
      publicUrlConfigured: present(source.B2_PUBLIC_URL),
      missing: [...b2Missing],
    },
    cache: {
      configured: redisConfigured,
      provider: redisConfigured ? 'redis' : null,
      mode: redisConfigured ? 'redis' : 'memory',
      missing: redisConfigured ? [] : ['REDIS_URL'],
    },
  };
}
