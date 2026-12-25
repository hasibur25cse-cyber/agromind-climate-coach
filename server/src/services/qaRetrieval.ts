import { KnowledgeChunk } from '../models/KnowledgeChunk.js';
import { getCropCatalogEntry } from '../data/crops.js';
import { isVectorStoreConfigured, semanticRetrieveChunks } from './vectorStore.js';
import { embedText, isEmbeddingsConfigured } from './embeddings.js';
import {
  isHybridSearchEnabled,
  isRerankEnabled,
  reciprocalRankFusion,
  rerankChunks,
  type RerankMode,
} from './ragUpgrades.js';
import { createHash } from 'node:crypto';
import { logger } from '../config/logger.js';
import { rerankerChunkEmbeddingCache } from './ragUpgrades.js';

export interface RetrievedQaChunk {
  id: string;
  text: string;
  topic: string;
  cropStage: string | null;
  sourceTitle: string;
  publisher: string;
  sourceUrl: string;
  retrievedAt: string;
  score: number;
  /** Round 3 Track A audit labels: how this chunk was retrieved/reranked. */
  retrievalMode?: 'keyword' | 'vector' | 'hybrid-rrf';
  /** Distinct question terms found in this chunk (keyword path). */
  termHits?: number;
  rerankMode?: RerankMode;
}

const MAX_CHUNKS = 5;
const STOPWORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'of', 'to', 'in', 'on', 'for', 'with', 'is', 'are', 'was', 'were',
  'what', 'how', 'why', 'when', 'where', 'which', 'can', 'should', 'i', 'my', 'we', 'our', 'this',
  'that', 'it', 'do', 'does', 'be', 'if', 'about', 'from', 'at', 'by', 'as', 'please', 'tell', 'me',
  'কি', 'কী', 'কিভাবে', 'কেন', 'কখন', 'কোথায়', 'আমি', 'আমার', 'আমরা', 'এই', 'সেই', 'এবং', 'বা', 'জন্য',
  'করা', 'করব', 'হয়', 'হবে', 'উচিত', 'একটি', 'একটা', 'থেকে', 'সাথে', 'সম্পর্কে', 'বলুন',
]);

/**
 * Question tokenizer (stopword-filtered, bn+en). Exported for the RAG
 * evaluation harness (src/eval/ragEval.ts) so offline evaluation scores
 * chunks with exactly the production tokenization — no drift.
 */
export function tokenizeQaQuestion(text: string): string[] {
  return [
    ...new Set(
      text
        .toLowerCase()
        .split(/[^\p{L}\p{N}]+/u)
        .map((token) => token.trim())
        .filter((token) => token.length >= 2 && !STOPWORDS.has(token)),
    ),
  ];
}

function cropWords(cropKey?: string): string[] {
  if (!cropKey) return [];
  const crop = getCropCatalogEntry(cropKey);
  if (!crop) return [cropKey];
  return [crop.key, ...crop.aliases];
}

/**
 * Contextual RAG (Phase C, Round 2): retrieval is scored against the farm
 * context — district, season and crop growth stage — not just the raw
 * question text. A chunk that matches the farmer's district, the current
 * season, or the crop's actual growth stage outranks a generic text match;
 * a chunk written for a different growth stage is softly demoted.
 */
export interface QaRetrievalContext {
  district?: string;
  districtBn?: string;
  season?: 'kharif1' | 'kharif2' | 'rabi';
  stage?: string | null;
}

const SEASON_WORDS: Record<NonNullable<QaRetrievalContext['season']>, string[]> = {
  kharif1: ['kharif 1', 'kharif-1', 'খরিফ ১', 'aus', 'আউস'],
  kharif2: ['kharif 2', 'kharif-2', 'খরিফ ২', 'aman', 'আমন'],
  rabi: ['rabi', 'রবি', 'boro', 'বোরো', 'winter', 'শীতকাল'],
};

function includesWord(haystack: string, word: string): boolean {
  if (word.length <= 4 && /^[a-z ]+$/.test(word)) {
    return new RegExp(`(^|[^a-z])${word.replace(/[.*+?^${'{}'}()|[\]\\]/g, '\\$&')}([^a-z]|$)`).test(haystack);
  }
  return haystack.includes(word);
}

export function scoreQaChunk(chunk: {
  text: string;
  topic?: string;
  tags?: string[];
  metadata?: Record<string, unknown>;
  crop?: string;
  cropStage?: string | null;
}, terms: string[], cropKey?: string, context?: QaRetrievalContext): number {
  const haystack = `${chunk.text} ${chunk.topic ?? ''} ${(chunk.tags ?? []).join(' ')} ${chunk.crop ?? ''}`.toLowerCase();
  let score = 0;
  for (const term of terms) {
    if (haystack.includes(term)) score += 2;
  }
  if (cropKey) {
    const metadataCrop = typeof chunk.metadata?.cropKey === 'string' ? chunk.metadata.cropKey : null;
    if (metadataCrop === cropKey || chunk.crop === cropKey) score += 4;
    else if (chunk.crop || metadataCrop) {
      // Chunk is tagged for a DIFFERENT crop (e.g. rice Kc values must not
      // answer a mustard Kc question): demote by the match bonus so
      // same-topic/other-crop chunks cannot pass as this crop's answer.
      score -= 4;
    }
    if (cropWords(cropKey).some((word) => haystack.includes(word.toLowerCase()))) score += 1;
  }
  // Contextual RAG boosts: same district, same season, same growth stage.
  if (context?.district) {
    if (haystack.includes(context.district.toLowerCase())) score += 2;
    if (context.districtBn && haystack.includes(context.districtBn)) score += 2;
  }
  if (context?.season) {
    if (SEASON_WORDS[context.season].some((word) => includesWord(haystack, word))) score += 2;
  }
  if (context?.stage && chunk.cropStage) {
    score += chunk.cropStage === context.stage ? 3 : -2;
  }
  return score;
}

async function keywordRetrieveChunks(options: {
  terms: string[];
  /** Original question terms (excludes corrective-expansion terms). A chunk
   *  must match at least one of these: crop/district/season/stage boosts
   *  alone previously returned the SAME top chunks for every question,
   *  producing the same generic answer regardless of what was asked. */
  questionTerms?: string[];
  cropKey?: string;
  limit: number;
  context?: QaRetrievalContext;
}): Promise<RetrievedQaChunk[]> {
  const chunks = await KnowledgeChunk.find({ status: 'verified' })
    .populate('source', 'title publisher url status retrievedAt')
    .lean();

  const scored: RetrievedQaChunk[] = [];

  for (const raw of chunks as unknown as Array<Record<string, unknown>>) {
    const source = raw.source as
      | { title?: string; publisher?: string; url?: string; status?: string; retrievedAt?: Date | string }
      | null;
    if (!source || source.status !== 'verified' || !source.url) continue;

    const record = raw as {
      _id: { toString(): string };
      text?: string;
      topic?: string;
      tags?: string[];
      crop?: string;
      cropStage?: string;
      metadata?: Record<string, unknown>;
    };
    const text = typeof record.text === 'string' ? record.text : '';
    if (!text) continue;

    const score = scoreQaChunk(
      {
        text,
        topic: record.topic,
        tags: record.tags,
        metadata: record.metadata,
        crop: record.crop,
        cropStage: record.cropStage ?? null,
      },
      options.terms,
      options.cropKey,
      options.context,
    );
    if (score <= 0) continue;
    const haystack = `${text} ${record.topic ?? ''} ${(record.tags ?? []).join(' ')} ${record.crop ?? ''}`.toLowerCase();
    const termHits = (options.questionTerms ?? options.terms).filter((term) =>
      haystack.includes(term),
    ).length;
    if (termHits === 0) continue;

    scored.push({
      id: record._id.toString(),
      text,
      topic: record.topic ?? 'general',
      cropStage: record.cropStage ?? null,
      sourceTitle: source.title ?? 'Verified source',
      publisher: source.publisher ?? '',
      sourceUrl: source.url,
      retrievedAt:
        source.retrievedAt instanceof Date
          ? source.retrievedAt.toISOString()
          : typeof source.retrievedAt === 'string'
            ? source.retrievedAt
            : new Date().toISOString(),
      score,
      termHits,
      retrievalMode: 'keyword',
    });
  }

  scored.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
  return scored.slice(0, options.limit);
}

/**
 * Rerank retrieved chunks when RAG_RERANK=1 (Round 3 Track A). Embeddings
 * are used only when an embedding key is configured; otherwise the
 * lexical-only ordering runs and is labelled exactly that. Any failure
 * returns the original order — reranking can never lose chunks.
 */
async function maybeRerank(
  question: string,
  chunks: RetrievedQaChunk[],
  precomputedQueryEmbedding?: number[],
): Promise<RetrievedQaChunk[]> {
  if (!isRerankEnabled() || chunks.length <= 1) return chunks;
  try {
    let embeddings: { query: number[]; byChunkId: Map<string, number[]> } | undefined;
    if (precomputedQueryEmbedding || isEmbeddingsConfigured()) {
      const queryEmbedding =
        precomputedQueryEmbedding ?? (await embedText(question, 'RETRIEVAL_QUERY'));
      if (queryEmbedding) {
        const byChunkId = new Map<string, number[]>();
        // Parallel: sequential per-chunk embedding calls were a major
        // source of assistant latency (one API roundtrip per chunk).
        await Promise.all(chunks.map(async (chunk) => {
          const cacheKey = chunk.id + ':' + createHash('sha256').update(chunk.text).digest('hex').slice(0, 16);
          const chunkEmbedding = await rerankerChunkEmbeddingCache.getOrEmbed(cacheKey, () =>
            embedText(chunk.text, 'RETRIEVAL_DOCUMENT'),
          );
          if (chunkEmbedding) byChunkId.set(chunk.id, chunkEmbedding);
        }));
        if (byChunkId.size > 0) embeddings = { query: queryEmbedding, byChunkId };
      }
    }
    const { chunks: reranked, mode } = await rerankChunks(question, chunks, { embeddings });
    logger.info({ mode, chunkCount: chunks.length }, 'Retrieved chunks reranked');
    return reranked.map((chunk) => ({ ...chunk, rerankMode: mode }));
  } catch (error) {
    logger.warn({ err: error }, 'Rerank failed; keeping original retrieval order');
    return chunks;
  }
}

export async function retrieveVerifiedChunksForQuestion(options: {
  question: string;
  cropKey?: string;
  limit?: number;
  /** Contextual RAG: farm context used in chunk scoring. */
  context?: QaRetrievalContext;
  /** Corrective RAG: extra terms added by the retry in advisorQa. */
  extraTerms?: string[];
}): Promise<RetrievedQaChunk[]> {
  const extra = (options.extraTerms ?? []).map((term) => term.trim().toLowerCase()).filter(Boolean);
  const terms = [...new Set([...tokenizeQaQuestion(options.question), ...extra])];
  if (terms.length === 0) return [];
  const limit = options.limit ?? MAX_CHUNKS;

  // Track 5: semantic (pgvector) retrieval is attempted ONLY when
  // DATABASE_URL and an embedding key are configured. Any failure or a
  // result under the similarity floor returns [] from the vector path
  // and the keyword scoring below runs exactly as before.
  if (isVectorStoreConfigured()) {
    const hybrid = isHybridSearchEnabled();
    // Hybrid fusion wants a wider candidate pool from each list.
    const candidateLimit = hybrid ? Math.max(limit * 2, 10) : limit;
    const semanticQuery = extra.length > 0 ? `${options.question} ${extra.join(' ')}` : options.question;
    let queryEmbedding: number[] | undefined;

    // Run semantic (pgvector) and keyword (MongoDB) retrieval in parallel when
    // hybrid search is enabled so the farmer waits for max(t1, t2), not t1 + t2.
    const semanticPromise = semanticRetrieveChunks(semanticQuery, {
      cropKey: options.cropKey,
      stage: options.context?.stage ?? null,
      limit: candidateLimit,
      onQueryEmbedding: (embedding) => {
        // Reuse only when the embedded query matches the exact question.
        if (extra.length === 0) queryEmbedding = embedding;
      },
    });
    const keywordPromise = hybrid
      ? keywordRetrieveChunks({
          terms,
          questionTerms: tokenizeQaQuestion(options.question),
          cropKey: options.cropKey,
          limit: candidateLimit,
          context: options.context,
        })
      : null;

    const [semantic, preloadedKeyword] = await Promise.all([
      semanticPromise,
      keywordPromise ?? Promise.resolve(null),
    ]);
    const vectorChunks: RetrievedQaChunk[] = semantic.map((row) => ({
      id: row.chunkId,
      text: row.text,
      topic: row.topic,
      cropStage: row.cropStage,
      sourceTitle: row.sourceTitle,
      publisher: row.publisher,
      sourceUrl: row.sourceUrl,
      retrievedAt: row.retrievedAt,
      score: row.score,
      retrievalMode: 'vector',
    }));

    if (hybrid && vectorChunks.length > 0) {
      // Hybrid search (RAG_HYBRID_SEARCH=1): fuse keyword + vector with
      // Reciprocal Rank Fusion. Fused score is normalized to the same
      // 0-10 scale the advisor's weak-match threshold expects
      // (top of both lists = 10, top of one list only = 5).
      const keywordChunks = preloadedKeyword ?? [];
      if (keywordChunks.length > 0) {
        const fused = reciprocalRankFusion(
          [
            { name: 'keyword', items: keywordChunks },
            { name: 'vector', items: vectorChunks },
          ],
          (chunk) => chunk.id,
        );
        logger.info(
          { keywordHits: keywordChunks.length, vectorHits: vectorChunks.length },
          'Hybrid keyword+vector retrieval fused with RRF',
        );
        const fusedChunks = fused.slice(0, limit).map((entry) => ({
          ...entry.item,
          score: Math.round(entry.fusedScore * 1000) / 100,
          retrievalMode: 'hybrid-rrf' as const,
        }));
        return maybeRerank(options.question, fusedChunks, queryEmbedding);
      }
      // No keyword hits: vector results stand on their own scores.
      return maybeRerank(options.question, vectorChunks.slice(0, limit), queryEmbedding);
    }

    if (vectorChunks.length > 0) {
      return maybeRerank(options.question, vectorChunks.slice(0, limit), queryEmbedding);
    }

    // Vector path returned nothing: reuse the parallel keyword results when available.
    if (preloadedKeyword) {
      return maybeRerank(options.question, preloadedKeyword.slice(0, limit), queryEmbedding);
    }
  }

  // Keyword-only path: unchanged scoring, unchanged order.
  const keywordChunks = await keywordRetrieveChunks({
    terms,
    questionTerms: tokenizeQaQuestion(options.question),
    cropKey: options.cropKey,
    limit,
    context: options.context,
  });
  return maybeRerank(options.question, keywordChunks);
}
