import { env } from '../config/env.js';
import { generateGroundedAnswer, isLlmConfigured, resolveGeminiModel, supportsThinkingConfig } from '../services/llm.js';
import { retrieveOffline, verifiedSeedChunks, type EvalChunk, type GoldenItem } from './ragEval.js';

/**
 * LLM-as-judge faithfulness evaluation (Round 3, track F) — env-gated.
 *
 * Runs ONLY when EVAL_JUDGE=1 and an LLM key is configured
 * (LLM_API_KEY, same Gemini provider as production). Without both, the
 * runner reports the judge as skipped — it never fabricates a score.
 *
 * Method (RAGAS faithfulness style): for each positive golden item the
 * production generator (generateGroundedAnswer) answers from the
 * offline-retrieved top-5 chunks; a second, independent judge call then
 * decomposes the answer into claims and marks each claim supported or
 * not by the retrieved excerpts. Faithfulness = supported / total
 * claims, averaged over items. The judge prompt demands strict JSON so
 * scores are machine-parsed, never eyeballed.
 *
 * Both the generator and the judge fetch are injectable so the parsing
 * and scoring logic is unit-tested with mocks (tests/ragEval.test.ts) —
 * no test ever calls a real model.
 */

export interface JudgeVerdict {
  id: string;
  answer: string;
  totalClaims: number;
  supportedClaims: number;
  faithfulness: number;
}

export interface JudgeSummary {
  judgedItems: number;
  meanFaithfulness: number;
  verdicts: JudgeVerdict[];
}

export function isJudgeEnabled(envVars: NodeJS.ProcessEnv = process.env): boolean {
  return envVars.EVAL_JUDGE === '1' && isLlmConfigured();
}

export function buildJudgePrompt(question: string, answer: string, chunkTexts: string[]): string {
  const excerpts = chunkTexts.map((text, index) => `[${index}] ${text}`).join('\n');
  return `You are a strict faithfulness judge for a farming question-answering system.
Decompose the ANSWER into its individual factual claims. For each claim, decide whether it is directly supported by the VERIFIED EXCERPTS below. A claim with a number, product name or variety name that does not appear in the excerpts is NOT supported. General wording with no factual content is not a claim.
Question: ${question}
Answer: ${answer}
Verified excerpts:
${excerpts}
Return strict JSON only, with this exact shape:
{"claims":[{"claim":"...","supported":true}]}`;
}

export function parseJudgeVerdict(id: string, answer: string, rawText: string): JudgeVerdict | null {
  const start = rawText.indexOf('{');
  const end = rawText.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText.slice(start, end + 1));
  } catch {
    return null;
  }
  const claims = (parsed as { claims?: unknown })?.claims;
  if (!Array.isArray(claims) || claims.length === 0) return null;
  const valid = claims.filter(
    (claim): claim is { claim: string; supported: boolean } =>
      Boolean(claim) &&
      typeof (claim as { claim?: unknown }).claim === 'string' &&
      typeof (claim as { supported?: unknown }).supported === 'boolean',
  );
  if (valid.length === 0) return null;
  const supportedClaims = valid.filter((claim) => claim.supported).length;
  return {
    id,
    answer,
    totalClaims: valid.length,
    supportedClaims,
    faithfulness: Math.round((supportedClaims / valid.length) * 10000) / 10000,
  };
}

type FetchFn = typeof fetch;

/** One Gemini JSON-mode call for the judge (same provider shape as llm.ts). */
async function callJudgeModel(prompt: string, fetchFn: FetchFn): Promise<string | null> {
  const judgeModel = resolveGeminiModel();
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(judgeModel)}:generateContent`;
  try {
    const response = await fetchFn(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.LLM_API_KEY },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0, maxOutputTokens: 4096, responseMimeType: 'application/json', ...(supportsThinkingConfig(judgeModel) ? { thinkingConfig: { thinkingBudget: 0 } } : {}) },
      }),
      signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) return null;
    const payload = (await response.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    return payload.candidates?.[0]?.content?.parts?.[0]?.text ?? null;
  } catch {
    return null;
  }
}

export async function runLlmJudge(
  items: GoldenItem[],
  options: {
    corpus?: EvalChunk[];
    generate?: typeof generateGroundedAnswer;
    fetchFn?: FetchFn;
  } = {},
): Promise<JudgeSummary> {
  const corpus = options.corpus ?? verifiedSeedChunks();
  const generate = options.generate ?? generateGroundedAnswer;
  const fetchFn = options.fetchFn ?? fetch;
  const verdicts: JudgeVerdict[] = [];

  for (const item of items.filter((entry) => !entry.expectNoVerifiedSource)) {
    const retrieved = retrieveOffline(item.question, corpus, { cropKey: item.cropKey, limit: 5 });
    if (retrieved.length === 0) continue;
    const { draft } = await generate({
      question: item.question,
      language: item.lang,
      cropKey: item.cropKey,
      chunks: retrieved.map((entry) => ({
        id: entry.chunk.id,
        text: entry.chunk.text,
        topic: entry.chunk.topic,
        cropStage: null,
        sourceTitle: entry.chunk.sourceKey,
        publisher: entry.chunk.sourceKey,
        sourceUrl: '',
      })),
      escalate: false,
    });
    if (!draft) continue;
    const judgeText = await callJudgeModel(
      buildJudgePrompt(item.question, draft.answer, retrieved.map((entry) => entry.chunk.text)),
      fetchFn,
    );
    if (!judgeText) continue;
    const verdict = parseJudgeVerdict(item.id, draft.answer, judgeText);
    if (verdict) verdicts.push(verdict);
  }

  const meanFaithfulness = verdicts.length
    ? Math.round((verdicts.reduce((sum, verdict) => sum + verdict.faithfulness, 0) / verdicts.length) * 10000) / 10000
    : 0;
  return { judgedItems: verdicts.length, meanFaithfulness, verdicts };
}
