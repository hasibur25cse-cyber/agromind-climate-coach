import { SEED_CHUNKS, SEED_SOURCES, type SeedChunk } from '../data/knowledgeSeed.js';
import { scoreQaChunk, tokenizeQaQuestion } from '../services/qaRetrieval.js';
import { findUnsupportedClaims } from '../services/groundingCheck.js';
import { isChemicalDoseQuestion } from '../services/advisorQa.js';

/**
 * RAG evaluation harness (Round 3, track F) — RAGAS-style, offline-first.
 *
 * The golden set (server/eval/golden-qa.jsonl) is built ONLY from the
 * verified knowledge-base seed: every positive item cites the seed source
 * key and a verbatim substring of the chunk that should answer it, so the
 * expected relevance set is resolved against the real KB content, never
 * hand-asserted. Negative items are questions the KB cannot answer
 * (including the mustard Kc chunk that is deliberately
 * `needs_verification`) — correct behaviour is weak/no retrieval, which
 * the pipeline turns into the honest "no verified source" fallback.
 *
 * Retrieval here is the production keyword path, scored with the exact
 * production tokenizer and scorer (qaRetrieval.tokenizeQaQuestion /
 * scoreQaChunk) over the verified seed chunks — the same corpus the
 * seed script loads into MongoDB. No database, network or LLM is needed,
 * so `npm run eval:rag` runs anywhere and in CI as a regression gate
 * (tests/ragEval.test.ts pins floors under the measured values).
 *
 * Metrics: precision@k / recall@k / hit@k / MRR over the curated relevant
 * set, answer-grounding (every concrete claim in the reference answer
 * must appear in the retrieved top-k — the production groundingCheck),
 * and negative rejection rate (top score below the pipeline's
 * WEAK_MATCH_SCORE threshold, or nothing retrieved).
 *
 * Honest limits: most golden items have exactly one relevant chunk, so
 * precision@5 is capped at 0.20 by construction — read recall@k / hit@k
 * / MRR as the headline retrieval numbers. The optional LLM-as-judge
 * faithfulness pass lives in llmJudge.ts and only runs env-gated.
 */

export interface GoldenItem {
  id: string;
  lang: 'bn' | 'en';
  question: string;
  cropKey?: string;
  /** Seed source key (SEED_SOURCES) the expected chunk belongs to. */
  sourceKey?: string;
  /** Verbatim substring of the chunk that should answer the question. */
  expectedTextIncludes?: string;
  /** Verbatim substrings of other chunks that also genuinely answer it. */
  alsoRelevantTextIncludes?: string[];
  /** Reference answer using only facts/numbers from the expected chunk. */
  referenceAnswer?: string;
  expectNoVerifiedSource?: boolean;
  note?: string;
}

export interface EvalChunk {
  /** Stable id: seed index, e.g. "seed-12". */
  id: string;
  sourceKey: string;
  topic: string;
  text: string;
  crop?: string;
  cropStage: string | null;
  tags: string[];
  metadata?: Record<string, unknown>;
}

/** Verified seed chunks — exactly what seedKnowledge loads as verified. */
export function verifiedSeedChunks(chunks: SeedChunk[] = SEED_CHUNKS): EvalChunk[] {
  return chunks
    .map((chunk, index) => ({ chunk, index }))
    .filter(({ chunk }) => (chunk.status ?? 'verified') === 'verified')
    .map(({ chunk, index }) => ({
      id: `seed-${index}`,
      sourceKey: chunk.sourceKey,
      topic: chunk.topic,
      text: chunk.text,
      // seedKnowledge defaults crop to 'rice' when a chunk omits it.
      crop: chunk.crop ?? 'rice',
      cropStage: chunk.cropStage ?? null,
      tags: chunk.tags,
      metadata: chunk.metadata,
    }));
}

export function parseGoldenJsonl(content: string): GoldenItem[] {
  return content
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line, index) => {
      try {
        return JSON.parse(line) as GoldenItem;
      } catch {
        throw new Error(`golden-qa.jsonl line ${index + 1} is not valid JSON`);
      }
    });
}

/**
 * Validate the golden set against the real KB: every cited source exists,
 * every expected substring resolves to exactly the cited source's chunk,
 * ids are unique. Throws with the offending item id — a golden set that
 * drifts from the KB must fail loudly, not silently skew metrics.
 */
export function validateGoldenSet(items: GoldenItem[], corpus: EvalChunk[]): void {
  const sourceKeys = new Set(SEED_SOURCES.map((source) => source.key));
  const ids = new Set<string>();
  for (const item of items) {
    if (ids.has(item.id)) throw new Error(`Duplicate golden item id: ${item.id}`);
    ids.add(item.id);
    if (item.expectNoVerifiedSource) continue;
    if (!item.sourceKey || !sourceKeys.has(item.sourceKey)) {
      throw new Error(`Golden item ${item.id} cites unknown sourceKey: ${item.sourceKey}`);
    }
    if (!item.expectedTextIncludes || !item.referenceAnswer) {
      throw new Error(`Golden item ${item.id} is missing expectedTextIncludes/referenceAnswer`);
    }
    const matches = corpus.filter((chunk) => chunk.text.includes(item.expectedTextIncludes!));
    if (matches.length !== 1) {
      throw new Error(
        `Golden item ${item.id} expectedTextIncludes resolves to ${matches.length} verified chunks (want exactly 1)`,
      );
    }
    if (matches[0].sourceKey !== item.sourceKey) {
      throw new Error(
        `Golden item ${item.id} cites ${item.sourceKey} but the chunk belongs to ${matches[0].sourceKey}`,
      );
    }
    for (const extra of item.alsoRelevantTextIncludes ?? []) {
      const extraMatches = corpus.filter((chunk) => chunk.text.includes(extra));
      if (extraMatches.length !== 1) {
        throw new Error(
          `Golden item ${item.id} alsoRelevantTextIncludes "${extra}" resolves to ${extraMatches.length} chunks (want exactly 1)`,
        );
      }
    }
  }
}

function relevantChunkIds(item: GoldenItem, corpus: EvalChunk[]): Set<string> {
  const substrings = [item.expectedTextIncludes!, ...(item.alsoRelevantTextIncludes ?? [])];
  const ids = new Set<string>();
  for (const substring of substrings) {
    for (const chunk of corpus) {
      if (chunk.text.includes(substring)) ids.add(chunk.id);
    }
  }
  return ids;
}

/**
 * Production keyword retrieval over the offline corpus: same tokenizer,
 * same scorer, same score>0 filter and score-desc/id-asc ordering as
 * retrieveVerifiedChunksForQuestion's keyword path (no farm context —
 * the golden set evaluates question-only retrieval).
 */
export function retrieveOffline(
  question: string,
  corpus: EvalChunk[],
  options: { cropKey?: string; limit?: number } = {},
): Array<{ chunk: EvalChunk; score: number }> {
  const terms = tokenizeQaQuestion(question);
  if (terms.length === 0) return [];
  return corpus
    .map((chunk) => ({
      chunk,
      score: scoreQaChunk(
        {
          text: chunk.text,
          topic: chunk.topic,
          tags: chunk.tags,
          metadata: chunk.metadata,
          crop: chunk.crop,
          cropStage: chunk.cropStage,
        },
        terms,
        options.cropKey,
      ),
    }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.chunk.id.localeCompare(b.chunk.id))
    .slice(0, options.limit ?? 5);
}

export interface ItemResult {
  id: string;
  lang: 'bn' | 'en';
  negative: boolean;
  retrievedIds: string[];
  topScore: number;
  /** 1-based rank of the first relevant chunk, null when not retrieved. */
  firstRelevantRank: number | null;
  precisionAt: Record<number, number>;
  recallAt: Record<number, number>;
  /** Reference-answer claims unsupported by the retrieved top-k. */
  unsupportedClaims: string[];
  grounded: boolean;
  /** Negative items only: weak retrieval or pipeline safety-gate escalation. */
  correctlyRejected: boolean | null;
}

export interface EvalSummary {
  totalItems: number;
  positiveItems: number;
  negativeItems: number;
  corpusChunks: number;
  precisionAt: Record<number, number>;
  recallAt: Record<number, number>;
  hitAt: Record<number, number>;
  mrr: number;
  /** Share of positive items whose reference answer is fully supported by top-k. */
  groundingPassRate: number;
  meanUnsupportedClaims: number;
  negativeRejectionRate: number;
  byLang: Record<string, { items: number; recallAt5: number; hitAt5: number; groundingPassRate: number }>;
  items: ItemResult[];
}

export const EVAL_KS = [1, 3, 5] as const;
/** Mirrors advisorQa.WEAK_MATCH_SCORE (kept local to avoid a cycle). */
export const WEAK_MATCH_SCORE = 4;

const mean = (values: number[]) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0);
const round4 = (value: number) => Math.round(value * 10000) / 10000;

export function runRagEval(items: GoldenItem[], corpus: EvalChunk[] = verifiedSeedChunks()): EvalSummary {
  validateGoldenSet(items, corpus);
  const results: ItemResult[] = [];

  for (const item of items) {
    const retrieved = retrieveOffline(item.question, corpus, { cropKey: item.cropKey, limit: 5 });
    const retrievedIds = retrieved.map((entry) => entry.chunk.id);
    const topScore = retrieved[0]?.score ?? 0;

    if (item.expectNoVerifiedSource) {
      results.push({
        id: item.id,
        lang: item.lang,
        negative: true,
        retrievedIds,
        topScore,
        firstRelevantRank: null,
        precisionAt: {},
        recallAt: {},
        unsupportedClaims: [],
        grounded: false,
        // Pipeline rejection, not just weak retrieval: a chemical-dose
        // question is escalated by the safety gate regardless of chunks.
        correctlyRejected:
          retrieved.length === 0 || topScore < WEAK_MATCH_SCORE || isChemicalDoseQuestion(item.question),
      });
      continue;
    }

    const relevant = relevantChunkIds(item, corpus);
    const precisionAt: Record<number, number> = {};
    const recallAt: Record<number, number> = {};
    for (const k of EVAL_KS) {
      const hits = retrievedIds.slice(0, k).filter((id) => relevant.has(id)).length;
      precisionAt[k] = hits / k;
      recallAt[k] = relevant.size ? hits / relevant.size : 0;
    }
    const firstRelevantIndex = retrievedIds.findIndex((id) => relevant.has(id));
    const unsupportedClaims = findUnsupportedClaims(
      item.referenceAnswer!,
      retrieved.map((entry) => entry.chunk.text),
    );
    results.push({
      id: item.id,
      lang: item.lang,
      negative: false,
      retrievedIds,
      topScore,
      firstRelevantRank: firstRelevantIndex >= 0 ? firstRelevantIndex + 1 : null,
      precisionAt,
      recallAt,
      unsupportedClaims,
      grounded: unsupportedClaims.length === 0,
      correctlyRejected: null,
    });
  }

  const positives = results.filter((result) => !result.negative);
  const negatives = results.filter((result) => result.negative);
  const precisionAt: Record<number, number> = {};
  const recallAt: Record<number, number> = {};
  const hitAt: Record<number, number> = {};
  for (const k of EVAL_KS) {
    precisionAt[k] = round4(mean(positives.map((result) => result.precisionAt[k])));
    recallAt[k] = round4(mean(positives.map((result) => result.recallAt[k])));
    hitAt[k] = round4(
      mean(positives.map((result) => (result.firstRelevantRank !== null && result.firstRelevantRank <= k ? 1 : 0))),
    );
  }

  const byLang: EvalSummary['byLang'] = {};
  for (const lang of ['bn', 'en'] as const) {
    const langItems = positives.filter((result) => result.lang === lang);
    if (langItems.length === 0) continue;
    byLang[lang] = {
      items: langItems.length,
      recallAt5: round4(mean(langItems.map((result) => result.recallAt[5]))),
      hitAt5: round4(
        mean(langItems.map((result) => (result.firstRelevantRank !== null && result.firstRelevantRank <= 5 ? 1 : 0))),
      ),
      groundingPassRate: round4(mean(langItems.map((result) => (result.grounded ? 1 : 0)))),
    };
  }

  return {
    totalItems: results.length,
    positiveItems: positives.length,
    negativeItems: negatives.length,
    corpusChunks: corpus.length,
    precisionAt,
    recallAt,
    hitAt,
    mrr: round4(mean(positives.map((result) => (result.firstRelevantRank ? 1 / result.firstRelevantRank : 0)))),
    groundingPassRate: round4(mean(positives.map((result) => (result.grounded ? 1 : 0)))),
    meanUnsupportedClaims: round4(mean(positives.map((result) => result.unsupportedClaims.length))),
    negativeRejectionRate: round4(mean(negatives.map((result) => (result.correctlyRejected ? 1 : 0)))),
    byLang,
    items: results,
  };
}
