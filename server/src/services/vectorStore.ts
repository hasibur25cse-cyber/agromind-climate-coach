import pg from 'pg';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { KnowledgeChunk } from '../models/KnowledgeChunk.js';
import { EMBEDDING_DIMENSIONS, embedText, type EmbeddingTaskType } from './embeddings.js';
import { getStorageModes } from './storageModes.js';
import {
  dedupChunksByEmbedding,
  dedupThreshold,
  isSemanticChunkingEnabled,
  splitSemanticChunks,
} from './ragUpgrades.js';

/**
 * Postgres + pgvector store for knowledge-chunk embeddings (Track 5).
 *
 * Env-gated: without DATABASE_URL (and an embedding key) nothing here is
 * ever called and RAG retrieval stays on the existing keyword path.
 * MongoDB remains the source of truth for chunks; this table is a
 * derived search index rebuilt by the ingestion script
 * (`npm run storage:ingest-vectors --workspace=server`).
 */

export const VECTOR_TABLE = 'knowledge_chunk_embeddings';

/** Minimal pool shape so tests can inject a mocked pg pool. */
export interface VectorPool {
  query(text: string, params?: unknown[]): Promise<{ rows: Array<Record<string, unknown>> }>;
  end?: () => Promise<void>;
}

let pool: pg.Pool | null = null;

export function isVectorStoreConfigured(): boolean {
  return getStorageModes().vector.configured;
}

export function getVectorPool(): VectorPool {
  if (!env.DATABASE_URL) {
    throw new Error('DATABASE_URL is not set; pgvector store is not configured');
  }
  if (!pool) {
    pool = new pg.Pool({ connectionString: env.DATABASE_URL, max: 5 });
    pool.on('error', (error) => {
      logger.warn({ err: error }, 'pgvector pool error');
    });
  }
  return pool as unknown as VectorPool;
}

export async function closeVectorPool(): Promise<void> {
  if (pool) {
    await pool.end();
    pool = null;
  }
}

/** DDL for the extension, table and cosine HNSW index. Idempotent. */
export function buildInitStatements(): string[] {
  return [
    'CREATE EXTENSION IF NOT EXISTS vector',
    `CREATE TABLE IF NOT EXISTS ${VECTOR_TABLE} (
      chunk_id TEXT PRIMARY KEY,
      embedding vector(${EMBEDDING_DIMENSIONS}) NOT NULL,
      crop TEXT,
      crop_key TEXT,
      topic TEXT,
      crop_stage TEXT,
      text TEXT NOT NULL,
      source_title TEXT,
      publisher TEXT,
      source_url TEXT,
      retrieved_at TIMESTAMPTZ,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )`,
    `CREATE INDEX IF NOT EXISTS ${VECTOR_TABLE}_embedding_idx
      ON ${VECTOR_TABLE} USING hnsw (embedding vector_cosine_ops)`,
  ];
}

export async function initVectorStore(targetPool: VectorPool = getVectorPool()): Promise<void> {
  for (const statement of buildInitStatements()) {
    await targetPool.query(statement);
  }
}

/** pgvector text literal, e.g. "[0.1,-0.2]". Validates before formatting. */
export function formatVectorLiteral(embedding: number[]): string {
  if (
    !Array.isArray(embedding) ||
    embedding.length !== EMBEDDING_DIMENSIONS ||
    !embedding.every((value) => typeof value === 'number' && Number.isFinite(value))
  ) {
    throw new Error(
      `Embedding must be ${EMBEDDING_DIMENSIONS} finite numbers, got ${
        Array.isArray(embedding) ? embedding.length : typeof embedding
      }`,
    );
  }
  return `[${embedding.join(',')}]`;
}

export interface ChunkEmbeddingRecord {
  chunkId: string;
  embedding: number[];
  crop?: string | null;
  cropKey?: string | null;
  topic?: string | null;
  cropStage?: string | null;
  text: string;
  sourceTitle?: string | null;
  publisher?: string | null;
  sourceUrl?: string | null;
  retrievedAt?: string | null;
}

export async function upsertChunkEmbedding(
  record: ChunkEmbeddingRecord,
  targetPool: VectorPool = getVectorPool(),
): Promise<void> {
  await targetPool.query(
    `INSERT INTO ${VECTOR_TABLE}
       (chunk_id, embedding, crop, crop_key, topic, crop_stage, text,
        source_title, publisher, source_url, retrieved_at, updated_at)
     VALUES ($1, $2::vector, $3, $4, $5, $6, $7, $8, $9, $10, $11, now())
     ON CONFLICT (chunk_id) DO UPDATE SET
       embedding = EXCLUDED.embedding,
       crop = EXCLUDED.crop,
       crop_key = EXCLUDED.crop_key,
       topic = EXCLUDED.topic,
       crop_stage = EXCLUDED.crop_stage,
       text = EXCLUDED.text,
       source_title = EXCLUDED.source_title,
       publisher = EXCLUDED.publisher,
       source_url = EXCLUDED.source_url,
       retrieved_at = EXCLUDED.retrieved_at,
       updated_at = now()`,
    [
      record.chunkId,
      formatVectorLiteral(record.embedding),
      record.crop ?? null,
      record.cropKey ?? null,
      record.topic ?? null,
      record.cropStage ?? null,
      record.text,
      record.sourceTitle ?? null,
      record.publisher ?? null,
      record.sourceUrl ?? null,
      record.retrievedAt ?? null,
    ],
  );
}

export interface SimilarChunkRow {
  chunkId: string;
  text: string;
  topic: string;
  cropStage: string | null;
  cropKey: string | null;
  sourceTitle: string;
  publisher: string;
  sourceUrl: string;
  retrievedAt: string;
  /** Cosine similarity in [-1, 1]; 1 = identical direction. */
  similarity: number;
}

export async function searchSimilarChunks(
  embedding: number[],
  options: { limit?: number } = {},
  targetPool: VectorPool = getVectorPool(),
): Promise<SimilarChunkRow[]> {
  const limit = Math.min(Math.max(options.limit ?? 5, 1), 50);
  const result = await targetPool.query(
    `SELECT chunk_id, text, topic, crop_stage, crop_key, source_title,
            publisher, source_url, retrieved_at,
            1 - (embedding <=> $1::vector) AS similarity
       FROM ${VECTOR_TABLE}
      ORDER BY embedding <=> $1::vector
      LIMIT $2`,
    [formatVectorLiteral(embedding), limit],
  );
  return result.rows.map((row) => ({
    chunkId: String(row.chunk_id),
    text: String(row.text ?? ''),
    topic: String(row.topic ?? 'general'),
    cropStage: typeof row.crop_stage === 'string' ? row.crop_stage : null,
    cropKey: typeof row.crop_key === 'string' ? row.crop_key : null,
    sourceTitle: String(row.source_title ?? 'Verified source'),
    publisher: String(row.publisher ?? ''),
    sourceUrl: String(row.source_url ?? ''),
    retrievedAt:
      row.retrieved_at instanceof Date
        ? row.retrieved_at.toISOString()
        : typeof row.retrieved_at === 'string'
          ? row.retrieved_at
          : new Date().toISOString(),
    similarity: typeof row.similarity === 'number' ? row.similarity : Number(row.similarity) || 0,
  }));
}

/** One verified chunk ready for embedding (MongoDB stays source of truth). */
export interface IngestibleChunk {
  chunkId: string;
  text: string;
  crop?: string | null;
  cropKey?: string | null;
  topic?: string | null;
  cropStage?: string | null;
  sourceTitle?: string | null;
  publisher?: string | null;
  sourceUrl?: string | null;
  retrievedAt?: string | null;
}

/**
 * Default chunk loader: the same eligibility rule as keyword retrieval —
 * verified chunk AND verified source with a URL. Nothing unverified is
 * ever embedded.
 */
export async function loadVerifiedChunksForIngestion(): Promise<IngestibleChunk[]> {
  const chunks = await KnowledgeChunk.find({ status: 'verified' })
    .populate('source', 'title publisher url status retrievedAt')
    .lean();
  const ingestible: IngestibleChunk[] = [];
  for (const raw of chunks as unknown as Array<Record<string, unknown>>) {
    const source = raw.source as
      | { title?: string; publisher?: string; url?: string; status?: string; retrievedAt?: Date | string }
      | null;
    if (!source || source.status !== 'verified' || !source.url) continue;
    const text = typeof raw.text === 'string' ? raw.text : '';
    if (!text) continue;
    const metadata = raw.metadata as Record<string, unknown> | undefined;
    ingestible.push({
      chunkId: String((raw._id as { toString(): string }).toString()),
      text,
      crop: typeof raw.crop === 'string' ? raw.crop : null,
      cropKey: typeof metadata?.cropKey === 'string' ? metadata.cropKey : null,
      topic: typeof raw.topic === 'string' ? raw.topic : null,
      cropStage: typeof raw.cropStage === 'string' ? raw.cropStage : null,
      sourceTitle: source.title ?? null,
      publisher: source.publisher ?? null,
      sourceUrl: source.url,
      retrievedAt:
        source.retrievedAt instanceof Date
          ? source.retrievedAt.toISOString()
          : typeof source.retrievedAt === 'string'
            ? source.retrievedAt
            : null,
    });
  }
  return ingestible;
}

export interface IngestionDeps {
  loadChunks?: () => Promise<IngestibleChunk[]>;
  embed?: (text: string, taskType: EmbeddingTaskType) => Promise<number[] | null>;
  pool?: VectorPool;
  /** Round 3 Track A: dedup cosine threshold (default 0.95 / env). */
  dedupThreshold?: number;
  /** Round 3 Track A: semantic chunking of long texts (default env). */
  semanticChunking?: boolean;
  /** Progress callback for long admin re-ingest runs (counts so far). */
  onProgress?: (progress: { total: number; embedded: number; skipped: number }) => void;
}

export interface IngestionResult {
  total: number;
  embedded: number;
  skipped: number;
  /** Near-duplicate chunks skipped by semantic dedup (cosine > threshold). */
  duplicatesSkipped: number;
  /** Extra sub-chunks created by semantic chunking (0 when disabled). */
  semanticSubChunks: number;
}

/**
 * Embed every verified chunk and upsert it into pgvector.
 * Chunks whose embedding fails are skipped and counted — never stored
 * with a placeholder vector.
 *
 * Round 3 Track A:
 *  - Semantic dedup: a chunk whose embedding cosine similarity to an
 *    already-kept chunk exceeds the threshold (default 0.95,
 *    RAG_DEDUP_THRESHOLD) is skipped and counted in duplicatesSkipped.
 *  - Semantic chunking (RAG_SEMANTIC_CHUNKING=1): long knowledge texts
 *    split on heading/paragraph/topic boundaries into sub-chunks with
 *    ids `<chunkId>#s<index>`; short texts keep their original id/text.
 */
export async function ingestVerifiedChunks(deps: IngestionDeps = {}): Promise<IngestionResult> {
  const loadChunks = deps.loadChunks ?? loadVerifiedChunksForIngestion;
  const embed = deps.embed ?? embedText;
  const targetPool = deps.pool ?? getVectorPool();
  const semanticChunking = deps.semanticChunking ?? isSemanticChunkingEnabled();

  const chunks = await loadChunks();

  // Expand into embeddable units (semantic sub-chunks when enabled).
  const units: IngestibleChunk[] = [];
  let semanticSubChunks = 0;
  for (const chunk of chunks) {
    if (!semanticChunking) {
      units.push(chunk);
      continue;
    }
    const parts = await splitSemanticChunks(chunk.text, {
      embed: (text) => embed(text, 'RETRIEVAL_DOCUMENT'),
    });
    if (parts.length <= 1) {
      units.push(chunk);
    } else {
      semanticSubChunks += parts.length - 1;
      for (const part of parts) {
        units.push({ ...chunk, chunkId: `${chunk.chunkId}#s${part.index}`, text: part.text });
      }
    }
  }

  const embeddedUnits: Array<IngestibleChunk & { embedding: number[] }> = [];
  let skipped = 0;
  for (const unit of units) {
    const embedding = await embed(unit.text, 'RETRIEVAL_DOCUMENT');
    if (!embedding) {
      skipped += 1;
    } else {
      embeddedUnits.push({ ...unit, embedding });
    }
    deps.onProgress?.({
      total: chunks.length,
      embedded: embeddedUnits.length,
      skipped,
    });
  }

  const { kept, duplicates } = dedupChunksByEmbedding(
    embeddedUnits,
    deps.dedupThreshold ?? dedupThreshold(),
  );
  if (duplicates.length > 0) {
    logger.info(
      {
        duplicatesSkipped: duplicates.length,
        threshold: deps.dedupThreshold ?? dedupThreshold(),
        examples: duplicates.slice(0, 5).map((dup) => ({
          chunkId: dup.item.chunkId,
          matchedId: dup.matchedId,
          similarity: Math.round(dup.similarity * 1000) / 1000,
        })),
      },
      'Semantic dedup skipped near-duplicate chunks at ingest',
    );
  }

  for (const unit of kept) {
    await upsertChunkEmbedding(unit, targetPool);
  }
  return {
    total: chunks.length,
    embedded: kept.length,
    skipped,
    duplicatesSkipped: duplicates.length,
    semanticSubChunks,
  };
}

/**
 * Minimum cosine similarity for a semantic hit to be used at all.
 * Below this the caller falls back to keyword retrieval, so a weak
 * vector match never displaces an exact keyword match.
 */
export const MIN_SEMANTIC_SIMILARITY = 0.3;

export interface SemanticRetrieveDeps {
  embed?: (text: string, taskType: EmbeddingTaskType) => Promise<number[] | null>;
  search?: (embedding: number[], options: { limit?: number }) => Promise<SimilarChunkRow[]>;
}

/**
 * Semantic retrieval over pgvector. Returns [] when embeddings are
 * unavailable, the store errors, or nothing clears the similarity floor —
 * the caller then runs the unchanged keyword path.
 *
 * Score mapping: similarity * 10 (+2 same crop, +1 same growth stage),
 * so a solid semantic match (similarity >= 0.4) clears the advisor's
 * existing weak-match threshold of 4 exactly like a strong keyword hit.
 */
export async function semanticRetrieveChunks(
  queryText: string,
  options: {
    cropKey?: string;
    stage?: string | null;
    limit?: number;
    /** Optional hook so callers can reuse the computed query embedding for reranking without a second API call. */
    onQueryEmbedding?: (embedding: number[]) => void;
  } = {},
  deps: SemanticRetrieveDeps = {},
): Promise<Array<SimilarChunkRow & { score: number }>> {
  const embed = deps.embed ?? embedText;
  const search =
    deps.search ?? ((embedding, opts) => searchSimilarChunks(embedding, opts));

  const embedding = await embed(queryText, 'RETRIEVAL_QUERY');
  if (!embedding) return [];
  options.onQueryEmbedding?.(embedding);

  let rows: SimilarChunkRow[];
  try {
    rows = await search(embedding, { limit: options.limit ?? 5 });
  } catch (error) {
    logger.warn({ err: error }, 'pgvector search failed; falling back to keyword retrieval');
    return [];
  }

  return rows
    .filter((row) => row.similarity >= MIN_SEMANTIC_SIMILARITY && row.text && row.sourceUrl)
    .map((row) => {
      let score = row.similarity * 10;
      if (options.cropKey && row.cropKey === options.cropKey) score += 2;
      if (options.stage && row.cropStage) score += row.cropStage === options.stage ? 1 : -1;
      return { ...row, score };
    })
    .sort((a, b) => b.score - a.score || a.chunkId.localeCompare(b.chunkId));
}
