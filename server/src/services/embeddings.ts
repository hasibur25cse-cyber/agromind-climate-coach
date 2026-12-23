import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { resolveEmbeddingApiKey } from './storageModes.js';
import { recordAiFailure } from './llm.js';

/**
 * Gemini text embeddings for the pgvector RAG path (Track 5).
 *
 * Honesty rules:
 * - No embedding key -> returns null and the vector path stays disabled;
 *   retrieval remains the existing keyword scoring. There is deliberately
 *   NO local hashing/"fake embedding" fallback: a hash is not semantic
 *   similarity and must never be presented as such.
 * - Any upstream failure or unexpected dimension -> null (logged), never
 *   a fabricated vector.
 */

export const EMBEDDING_DIMENSIONS = 768; // pgvector column size; requested explicitly below
export const DEFAULT_EMBEDDING_MODEL = 'gemini-embedding-001';
/**
 * Embedding models Google has shut down (text-embedding-004 returned
 * HTTP 404 in production diagnostics on 2026-12-23). A stale
 * EMBEDDING_MODEL env naming one of these is auto-skipped to the
 * default, mirroring the LLM chain's stale-env handling — otherwise
 * semantic retrieval degrades silently forever.
 */
const RETIRED_EMBEDDING_MODELS = new Set(['text-embedding-004', 'embedding-001']);

export function resolveEmbeddingModel(configured: string = env.EMBEDDING_MODEL): string {
  const model = configured.trim().replace(/^models\//i, '');
  if (!model || RETIRED_EMBEDDING_MODELS.has(model.toLowerCase())) return DEFAULT_EMBEDDING_MODEL;
  return model;
}
const GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com';
const REQUEST_TIMEOUT_MS = 15_000;

export type EmbeddingTaskType = 'RETRIEVAL_DOCUMENT' | 'RETRIEVAL_QUERY';

export function isEmbeddingsConfigured(): boolean {
  return resolveEmbeddingApiKey().length > 0;
}

export interface EmbedTextDeps {
  fetchFn?: typeof fetch;
  apiKey?: string;
  model?: string;
}

/**
 * Embed one text with the Gemini embeddings API.
 * Returns null when unconfigured or on any failure — callers must treat
 * null as "semantic path unavailable" and fall back, never invent data.
 */
export async function embedText(
  text: string,
  taskType: EmbeddingTaskType,
  deps: EmbedTextDeps = {},
): Promise<number[] | null> {
  const apiKey = deps.apiKey ?? resolveEmbeddingApiKey();
  if (!apiKey) return null;
  const trimmed = text.trim();
  if (!trimmed) return null;

  const model = resolveEmbeddingModel(deps.model ?? env.EMBEDDING_MODEL);
  const fetchFn = deps.fetchFn ?? fetch;
  try {
    const response = await fetchFn(
      `${GEMINI_BASE_URL}/v1beta/models/${encodeURIComponent(model)}:embedContent`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          model: `models/${model}`,
          content: { parts: [{ text: trimmed }] },
          taskType,
          // gemini-embedding-001 defaults to 3072 dims; the pgvector
          // column is vector(768), so request 768 explicitly (MRL).
          outputDimensionality: EMBEDDING_DIMENSIONS,
        }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      },
    );
    if (!response.ok) {
      logger.warn({ status: response.status, model }, 'Gemini embedding request failed');
      // Surface in /api/system/ai-diagnostics: a retired embedding model
      // otherwise degrades semantic retrieval silently forever.
      recordAiFailure({ label: 'Embeddings', model, status: response.status, apiStatus: null, message: null, failureReason: `http_${response.status}` });
      return null;
    }
    const payload = (await response.json()) as {
      embedding?: { values?: unknown };
    };
    const values = payload.embedding?.values;
    if (
      !Array.isArray(values) ||
      values.length !== EMBEDDING_DIMENSIONS ||
      !values.every((value) => typeof value === 'number' && Number.isFinite(value))
    ) {
      logger.warn(
        { model, dims: Array.isArray(values) ? values.length : null },
        'Gemini embedding had unexpected shape/dimensions; ignoring',
      );
      return null;
    }
    return values as number[];
  } catch (error) {
    logger.warn({ err: error, model }, 'Gemini embedding request errored');
    return null;
  }
}
