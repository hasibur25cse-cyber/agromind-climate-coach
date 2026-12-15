import { env } from '../config/env.js';
import { logger } from '../config/logger.js';

/**
 * Round 3 Track A — RAG upgrades: semantic dedup, hybrid search (RRF),
 * reranking, semantic chunking, HyDE query rewriting.
 *
 * All env-gated with safe defaults (zero new env = previous behaviour),
 * except ingest-time dedup which only affects the offline ingestion
 * script, never a live request path.
 *
 * Honesty rules:
 *  - The reranker that actually runs by default is a lexical+embedding
 *    rerank and is labelled exactly that. A local BGE cross-encoder is
 *    attempted ONLY when RAG_RERANK_BGE=1 and the optional
 *    @huggingface/transformers package is installed (it is deliberately
 *    NOT a project dependency: it pulls a large native ONNX runtime and
 *    a model download, which the free-tier server cannot carry). If the
 *    package/model is unavailable we fall back and label the fallback.
 *    BGE is never claimed unless it genuinely scored the chunks.
 *  - HyDE hypothetical text is used ONLY to widen retrieval. It is never
 *    shown to the farmer and never treated as a verified source; the
 *    grounding self-check still verifies against retrieved excerpts.
 *  - No Graph RAG anywhere in this track.
 */

/* ------------------------------------------------------------------ */
/* Cosine similarity + semantic dedup at ingest                        */
/* ------------------------------------------------------------------ */

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i += 1) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

export function dedupThreshold(envLike: NodeJS.ProcessEnv = process.env): number {
  const raw = Number(envLike.RAG_DEDUP_THRESHOLD ?? env.RAG_DEDUP_THRESHOLD);
  if (!Number.isFinite(raw) || raw <= 0 || raw > 1) return 0.95;
  return raw;
}

export interface DedupResult<T> {
  kept: T[];
  /** Items skipped as near-duplicates, with the kept item they matched. */
  duplicates: Array<{ item: T; matchedId: string; similarity: number }>;
}

/**
 * Semantic chunk dedup for the vector ingest path: a chunk whose embedding
 * is a near-duplicate (cosine > threshold, default 0.95) of an already
 * kept chunk is skipped, so the index does not fill with copies of the
 * same guidance. First occurrence wins (ingest order = source order).
 * Counts are returned for honest ingest reporting.
 */
export function dedupChunksByEmbedding<T extends { chunkId: string; embedding: number[] }>(
  items: T[],
  threshold: number = dedupThreshold(),
): DedupResult<T> {
  const kept: T[] = [];
  const duplicates: DedupResult<T>['duplicates'] = [];
  for (const item of items) {
    let best: { matchedId: string; similarity: number } | null = null;
    for (const existing of kept) {
      const similarity = cosineSimilarity(item.embedding, existing.embedding);
      if (similarity > threshold && (!best || similarity > best.similarity)) {
        best = { matchedId: existing.chunkId, similarity };
      }
    }
    if (best) duplicates.push({ item, matchedId: best.matchedId, similarity: best.similarity });
    else kept.push(item);
  }
  return { kept, duplicates };
}

/* ------------------------------------------------------------------ */
/* Hybrid search: Reciprocal Rank Fusion                               */
/* ------------------------------------------------------------------ */

export function isHybridSearchEnabled(envLike: NodeJS.ProcessEnv = process.env): boolean {
  return (envLike.RAG_HYBRID_SEARCH ?? env.RAG_HYBRID_SEARCH) === '1';
}

export interface RankedItem<T> {
  item: T;
  /** Normalized fused score in [0, 1]; 1 = top of every list. */
  fusedScore: number;
  /** Which lists contained the item, e.g. ['keyword', 'vector']. */
  foundIn: string[];
}

/**
 * Reciprocal Rank Fusion (Cormack et al.): score = Σ weight / (k + rank),
 * rank 1-based, k=60. Rank-based, so keyword scores and cosine
 * similarities never need a shared scale. The result is normalized by the
 * theoretical maximum (top of every list) into [0, 1].
 */
export function reciprocalRankFusion<T>(
  lists: Array<{ name: string; items: T[]; weight?: number }>,
  idOf: (item: T) => string,
  k = 60,
): Array<RankedItem<T>> {
  const maxScore = lists.reduce((sum, list) => sum + (list.weight ?? 1) / (k + 1), 0);
  const byId = new Map<string, { item: T; raw: number; foundIn: string[] }>();
  for (const list of lists) {
    const weight = list.weight ?? 1;
    list.items.forEach((item, index) => {
      const id = idOf(item);
      const contribution = weight / (k + index + 1);
      const existing = byId.get(id);
      if (existing) {
        existing.raw += contribution;
        if (!existing.foundIn.includes(list.name)) existing.foundIn.push(list.name);
      } else {
        byId.set(id, { item, raw: contribution, foundIn: [list.name] });
      }
    });
  }
  return [...byId.values()]
    .map((entry) => ({
      item: entry.item,
      fusedScore: maxScore > 0 ? entry.raw / maxScore : 0,
      foundIn: entry.foundIn,
    }))
    .sort((a, b) => b.fusedScore - a.fusedScore || idOf(a.item).localeCompare(idOf(b.item)));
}

/* ------------------------------------------------------------------ */
/* Reranking: lexical-embedding (runs) + BGE-ready interface           */
/* ------------------------------------------------------------------ */

export type RerankMode = 'lexical-embedding' | 'lexical-only' | 'bge-cross-encoder';

export interface RerankableChunk {
  id: string;
  text: string;
  score: number;
}

export interface RerankResult<T extends RerankableChunk> {
  chunks: T[];
  /** Exactly which reranker produced this ordering. */
  mode: RerankMode;
}

/** Bounded LRU cache for chunk embeddings used by the reranker, so the
 * same verified chunk text is not re-embedded on every question.
 * Key = chunk id + text hash supplied by caller; evicts oldest. */
export class ChunkEmbeddingCache {
  private map = new Map<string, number[]>();
  constructor(private maxEntries = 500) {}
  get size(): number { return this.map.size; }
  async getOrEmbed(key: string, embed: () => Promise<number[] | null>): Promise<number[] | null> {
    const hit = this.map.get(key);
    if (hit) { this.map.delete(key); this.map.set(key, hit); return hit; }
    const value = await embed();
    if (value && value.length > 0) {
      this.map.set(key, value);
      while (this.map.size > this.maxEntries) {
        const oldest = this.map.keys().next().value as string;
        this.map.delete(oldest);
      }
    }
    return value;
  }
  clear(): void { this.map.clear(); }
}
export const rerankerChunkEmbeddingCache = new ChunkEmbeddingCache(500);

export function isRerankEnabled(envLike: NodeJS.ProcessEnv = process.env): boolean {
  return (envLike.RAG_RERANK ?? env.RAG_RERANK) === '1';
}

function lexicalOverlap(query: string, text: string): number {
  const tokenize = (value: string) =>
    new Set(
      value
        .toLowerCase()
        .split(/[^\p{L}\p{N}]+/u)
        .filter((token) => token.length >= 2),
    );
  const queryTerms = tokenize(query);
  if (queryTerms.size === 0) return 0;
  const textTerms = tokenize(text);
  let hits = 0;
  for (const term of queryTerms) if (textTerms.has(term)) hits += 1;
  return hits / queryTerms.size;
}

/**
 * Lexical-embedding rerank: reorders retrieved chunks by
 * 0.5 * normalized original score + 0.3 * lexical overlap +
 * 0.2 * embedding cosine (when embeddings are supplied). Without chunk
 * embeddings it is lexical-only and labelled so. Original scores are
 * preserved on the chunks; only order changes.
 */
export function lexicalEmbeddingRerank<T extends RerankableChunk>(
  query: string,
  chunks: T[],
  embeddings?: { query: number[]; byChunkId: Map<string, number[]> },
): RerankResult<T> {
  if (chunks.length <= 1) {
    return { chunks, mode: embeddings ? 'lexical-embedding' : 'lexical-only' };
  }
  const maxScore = Math.max(...chunks.map((chunk) => chunk.score), 0.0001);
  const scored = chunks.map((chunk) => {
    const base = chunk.score / maxScore;
    const lexical = lexicalOverlap(query, chunk.text);
    const chunkEmbedding = embeddings?.byChunkId.get(chunk.id);
    const semantic =
      embeddings && chunkEmbedding
        ? Math.max(0, cosineSimilarity(embeddings.query, chunkEmbedding))
        : 0;
    const combined = embeddings
      ? 0.5 * base + 0.3 * lexical + 0.2 * semantic
      : 0.65 * base + 0.35 * lexical;
    return { chunk, combined };
  });
  scored.sort((a, b) => b.combined - a.combined || a.chunk.id.localeCompare(b.chunk.id));
  return {
    chunks: scored.map((entry) => entry.chunk),
    mode: embeddings ? 'lexical-embedding' : 'lexical-only',
  };
}

/**
 * BGE cross-encoder interface. A scorer takes (query, text) pairs and
 * returns relevance scores. The default loader tries the optional
 * @huggingface/transformers package; it is NOT in package.json, so on a
 * stock install this resolves to null and the caller falls back to the
 * lexical-embedding rerank with that exact label.
 */
export type CrossEncoderScorer = (query: string, texts: string[]) => Promise<number[] | null>;

export async function loadBgeCrossEncoder(
  envLike: NodeJS.ProcessEnv = process.env,
): Promise<CrossEncoderScorer | null> {
  if ((envLike.RAG_RERANK_BGE ?? env.RAG_RERANK_BGE) !== '1') return null;
  const model =
    (envLike.RAG_BGE_MODEL ?? env.RAG_BGE_MODEL ?? '').trim() || 'Xenova/bge-reranker-base';
  try {
    // Variable specifier: optional peer, absent from dependencies on
    // purpose (native ONNX runtime + model download are too heavy for
    // the free-tier server). TypeScript must not require it at build.
    const specifier = '@huggingface/transformers';
    const transformers = (await import(/* @vite-ignore */ specifier)) as {
      pipeline: (task: string, model: string) => Promise<unknown>;
    };
    const classifier = (await transformers.pipeline('text-classification', model)) as (
      input: Array<{ text: string; text_pair: string }>,
    ) => Promise<Array<{ score: number }>>;
    logger.info({ model }, 'BGE cross-encoder reranker loaded via @huggingface/transformers');
    return async (query, texts) => {
      const results = await classifier(texts.map((text) => ({ text: query, text_pair: text })));
      return results.map((result) => result.score);
    };
  } catch (error) {
    logger.warn(
      { err: error, model },
      'BGE cross-encoder unavailable (optional @huggingface/transformers not installed or model load failed); falling back to lexical-embedding rerank',
    );
    return null;
  }
}

/**
 * Rerank entry point used by retrieval. Tries BGE only when explicitly
 * enabled AND loadable; otherwise lexical-embedding / lexical-only.
 * The returned mode is the honest label of what actually ran.
 */
export async function rerankChunks<T extends RerankableChunk>(
  query: string,
  chunks: T[],
  options: {
    embeddings?: { query: number[]; byChunkId: Map<string, number[]> };
    crossEncoder?: CrossEncoderScorer | null;
    envLike?: NodeJS.ProcessEnv;
  } = {},
): Promise<RerankResult<T>> {
  const crossEncoder =
    options.crossEncoder !== undefined
      ? options.crossEncoder
      : await loadBgeCrossEncoder(options.envLike);
  if (crossEncoder && chunks.length > 1) {
    try {
      const scores = await crossEncoder(query, chunks.map((chunk) => chunk.text));
      if (scores && scores.length === chunks.length) {
        const ordered = chunks
          .map((chunk, index) => ({ chunk, score: scores[index] }))
          .sort((a, b) => b.score - a.score || a.chunk.id.localeCompare(b.chunk.id))
          .map((entry) => entry.chunk);
        return { chunks: ordered, mode: 'bge-cross-encoder' };
      }
    } catch (error) {
      logger.warn({ err: error }, 'BGE rerank scoring failed; falling back to lexical-embedding rerank');
    }
  }
  return lexicalEmbeddingRerank(query, chunks, options.embeddings);
}

/* ------------------------------------------------------------------ */
/* Semantic chunking for ingest                                        */
/* ------------------------------------------------------------------ */

export function isSemanticChunkingEnabled(envLike: NodeJS.ProcessEnv = process.env): boolean {
  return (envLike.RAG_SEMANTIC_CHUNKING ?? env.RAG_SEMANTIC_CHUNKING) === '1';
}

export interface SemanticChunk {
  text: string;
  /** Heading the chunk sits under, when the source had one. */
  heading: string | null;
  index: number;
}

const HEADING_PATTERN = /^(#{1,6}\s+.+|[^\n]{3,80}[:：])\s*$/;

/**
 * Split knowledge text on semantic boundaries instead of fixed sizes:
 *  1. Headings (Markdown `#` or a short "Title:" line) start a new chunk
 *     and are carried as metadata (and prefixed to the chunk text so the
 *     embedding keeps the topic).
 *  2. Paragraphs are merged while they stay under maxChars; a paragraph
 *     that would overflow starts a new chunk.
 *  3. When an embed function is supplied, adjacent paragraphs whose
 *     cosine similarity drops below `similarityFloor` also split, even
 *     under the size cap (topic shift). Without embeddings this step is
 *     skipped — heading/paragraph structure only, honestly.
 * Short text returns ONE chunk with the original text unchanged, so
 * existing curated chunks stay byte-compatible.
 */
export async function splitSemanticChunks(
  text: string,
  options: {
    maxChars?: number;
    similarityFloor?: number;
    embed?: (text: string) => Promise<number[] | null>;
  } = {},
): Promise<SemanticChunk[]> {
  const maxChars = options.maxChars ?? 1200;
  const trimmed = text.trim();
  if (!trimmed) return [];
  // Byte-compatible fast path: a single-paragraph, heading-free text
  // under the size cap is already one semantic chunk (this is the shape
  // of every existing curated chunk). Multi-paragraph text still goes
  // through boundary detection so topic shifts can split it.
  if (
    trimmed.length <= maxChars &&
    !/^#{1,6}\s/m.test(trimmed) &&
    !/\n\s*\n/.test(trimmed)
  ) {
    return [{ text: trimmed, heading: null, index: 0 }];
  }

  // Segment into (heading, paragraphs) sections.
  interface Section {
    heading: string | null;
    paragraphs: string[];
  }
  const sections: Section[] = [{ heading: null, paragraphs: [] }];
  for (const block of trimmed.split(/\n\s*\n/)) {
    const lines = block.split('\n').map((line) => line.trim()).filter(Boolean);
    for (const line of lines) {
      if (HEADING_PATTERN.test(line) && line.length <= 90) {
        sections.push({ heading: line.replace(/^#{1,6}\s+/, '').replace(/[:：]$/, ''), paragraphs: [] });
      } else {
        sections[sections.length - 1].paragraphs.push(line);
      }
    }
  }

  const chunks: SemanticChunk[] = [];
  const pushChunk = (heading: string | null, body: string) => {
    const textWithHeading = heading ? `${heading}\n${body}` : body;
    chunks.push({ text: textWithHeading, heading, index: chunks.length });
  };

  for (const section of sections) {
    let current = '';
    let currentEmbedding: number[] | null = null;
    for (const paragraph of section.paragraphs) {
      if (!current) {
        current = paragraph;
        currentEmbedding = options.embed ? await options.embed(paragraph) : null;
        continue;
      }
      let topicShift = false;
      if (options.embed && currentEmbedding) {
        const paragraphEmbedding = await options.embed(paragraph);
        if (paragraphEmbedding) {
          topicShift =
            cosineSimilarity(currentEmbedding, paragraphEmbedding) <
            (options.similarityFloor ?? 0.35);
        }
      }
      if (topicShift || current.length + paragraph.length + 1 > maxChars) {
        pushChunk(section.heading, current);
        current = paragraph;
        currentEmbedding = options.embed ? await options.embed(paragraph) : null;
      } else {
        current = `${current}\n${paragraph}`;
      }
    }
    if (current) pushChunk(section.heading, current);
  }

  return chunks.length > 0 ? chunks : [{ text: trimmed, heading: null, index: 0 }];
}

/* ------------------------------------------------------------------ */
/* HyDE query rewriting                                                */
/* ------------------------------------------------------------------ */

/**
 * HyDE is OFF by default (ADVISOR_HYDE=1 to enable): it costs one extra
 * LLM call per question, which works against this track's token-saving
 * goal unless retrieval quality needs it. When enabled, any failure
 * falls back to the original query unchanged.
 */
export function isHydeEnabled(envLike: NodeJS.ProcessEnv = process.env): boolean {
  return (envLike.ADVISOR_HYDE ?? env.ADVISOR_HYDE) === '1';
}

export interface HydeResult {
  /** Query actually used for retrieval. */
  retrievalQuery: string;
  hydeUsed: boolean;
  /** The hypothetical document, when generated. Retrieval-only. */
  hypotheticalDocument: string | null;
}

/**
 * HyDE (Hypothetical Document Embeddings): ask the LLM for a short
 * hypothetical answer passage, then retrieve with question + passage so
 * vocabulary mismatch matters less. The passage is NEVER shown to the
 * farmer and NEVER counts as a source. `generate` is injected so tests
 * (and the llm.ts implementation) stay decoupled; null/throw -> original
 * query, hydeUsed=false.
 */
export async function buildHydeRetrievalQuery(
  question: string,
  generate: (question: string) => Promise<string | null>,
  envLike: NodeJS.ProcessEnv = process.env,
): Promise<HydeResult> {
  if (!isHydeEnabled(envLike)) {
    return { retrievalQuery: question, hydeUsed: false, hypotheticalDocument: null };
  }
  try {
    const hypothetical = (await generate(question))?.trim();
    if (!hypothetical) {
      logger.info('HyDE generation returned nothing; retrieving with the original query');
      return { retrievalQuery: question, hydeUsed: false, hypotheticalDocument: null };
    }
    logger.info(
      { hypotheticalChars: hypothetical.length },
      'HyDE query rewriting applied (hypothetical passage used for retrieval only, never shown)',
    );
    return {
      retrievalQuery: `${question}\n${hypothetical}`,
      hydeUsed: true,
      hypotheticalDocument: hypothetical,
    };
  } catch (error) {
    logger.warn({ err: error }, 'HyDE generation failed; retrieving with the original query');
    return { retrievalQuery: question, hydeUsed: false, hypotheticalDocument: null };
  }
}
