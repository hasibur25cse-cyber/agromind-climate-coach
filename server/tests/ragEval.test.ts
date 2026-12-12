import { describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  parseGoldenJsonl,
  runRagEval,
  validateGoldenSet,
  verifiedSeedChunks,
} from '../src/eval/ragEval.js';
import { buildJudgePrompt, isJudgeEnabled, parseJudgeVerdict, runLlmJudge } from '../src/eval/llmJudge.js';

/**
 * RAG evaluation regression gate (Round 3, track F).
 *
 * Runs the full offline harness (golden set vs verified KB seed, production
 * tokenizer + scorer) inside the normal test suite, so a retrieval or KB
 * change that hurts recall/grounding fails CI instead of silently
 * degrading answers. Floors sit below the measured values recorded in
 * docs/eval-results.md — raise them when a run improves, never lower
 * them to make a regression pass without investigating.
 */

const goldenPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'eval', 'golden-qa.jsonl');
const items = parseGoldenJsonl(fs.readFileSync(goldenPath, 'utf8'));
const corpus = verifiedSeedChunks();
const summary = runRagEval(items, corpus);

describe('golden set integrity', () => {
  it('has 30-50 items across Bangla and English, with negatives', () => {
    expect(items.length).toBeGreaterThanOrEqual(30);
    expect(items.length).toBeLessThanOrEqual(50);
    expect(items.some((item) => item.lang === 'bn')).toBe(true);
    expect(items.some((item) => item.lang === 'en')).toBe(true);
    expect(summary.negativeItems).toBeGreaterThanOrEqual(3);
  });

  it('every positive item cites a real seed source and a verbatim chunk substring', () => {
    // validateGoldenSet throws on any drift; runRagEval already called it.
    expect(() => validateGoldenSet(items, corpus)).not.toThrow();
  });

  it('corpus is exactly the verified seed (needs_verification chunks excluded)', () => {
    expect(corpus.every((chunk) => !chunk.text.includes('No verified FAO-56'))).toBe(true);
    expect(summary.corpusChunks).toBe(corpus.length);
  });
});

describe('retrieval + grounding regression floors', () => {
  it('recall@5 and hit@5 stay at or above the measured floor', () => {
    expect(summary.recallAt[5]).toBeGreaterThanOrEqual(0.85);
    expect(summary.hitAt[5]).toBeGreaterThanOrEqual(0.85);
  });

  it('MRR stays at or above the measured floor', () => {
    expect(summary.mrr).toBeGreaterThanOrEqual(0.6);
  });

  it('reference answers stay grounded in the retrieved top-5', () => {
    expect(summary.groundingPassRate).toBeGreaterThanOrEqual(0.85);
  });

  it('unanswerable questions are rejected, not answered from weak matches', () => {
    // Measured 0.75 (docs/eval-results.md): neg-mustard-kc still retrieves
    // other crops' Kc chunks above the weak threshold — a known, listed
    // failure, not hidden. Floor pins the measured rate; raise to 1 only
    // when a run actually achieves it.
    expect(summary.negativeRejectionRate).toBeGreaterThanOrEqual(0.75);
  });
});

describe('LLM-as-judge (env-gated, mocked — no real model calls)', () => {
  it('is disabled without EVAL_JUDGE=1', () => {
    expect(isJudgeEnabled({})).toBe(false);
    expect(isJudgeEnabled({ EVAL_JUDGE: '0' })).toBe(false);
  });

  it('parses claim-level verdicts into a faithfulness score', () => {
    const verdict = parseJudgeVerdict(
      'item-1',
      'Keep 5 cm water. Spray malathion.',
      '{"claims":[{"claim":"Keep 5 cm water","supported":true},{"claim":"Spray malathion","supported":false}]}',
    );
    expect(verdict).toMatchObject({ totalClaims: 2, supportedClaims: 1, faithfulness: 0.5 });
    expect(parseJudgeVerdict('item-1', 'x', 'not json')).toBeNull();
    expect(parseJudgeVerdict('item-1', 'x', '{"claims":[]}')).toBeNull();
  });

  it('judge prompt demands claim decomposition against the excerpts', () => {
    const prompt = buildJudgePrompt('q?', 'answer', ['excerpt one']);
    expect(prompt).toContain('excerpt one');
    expect(prompt).toContain('"claims"');
  });

  it('scores generated answers with injected generator + judge fetch', async () => {
    const generate = vi.fn(async () => ({
      draft: { answer: 'Keep the field drained.', sourceIndexes: [0] },
      failureReason: null,
    }));
    const fetchFn = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        candidates: [
          {
            content: {
              parts: [{ text: '{"claims":[{"claim":"Keep the field drained","supported":true}]}' }],
            },
          },
        ],
      }),
    })) as unknown as typeof fetch;

    const judge = await runLlmJudge(items.slice(0, 3), {
      corpus,
      generate: generate as never,
      fetchFn,
    });
    expect(judge.judgedItems).toBeGreaterThan(0);
    expect(judge.meanFaithfulness).toBe(1);
  });
});
