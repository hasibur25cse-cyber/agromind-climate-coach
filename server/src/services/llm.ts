import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import type { RetrievedChunk } from './retrieval.js';

export interface GroundedActionDraft {
  text: string;
  chunkIndex: number;
}

export interface GroundedAdviceDraft {
  actions: GroundedActionDraft[];
  whyThisAdvice: string;
}

export interface LlmGenerationResult {
  draft: GroundedAdviceDraft | null;
  failureReason: string | null;
}

interface LlmContext {
  riskType: string;
  level: string;
  explanation: string;
  observedValue: number | null;
  threshold: number | null;
  unit: string | null;
  crop: string;
  stage: string | null;
  language: 'bn' | 'en';
}

interface GeminiResponse {
  candidates?: Array<{
    content?: { parts?: Array<{ text?: string }> };
    finishReason?: string;
  }>;
}

const GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com';
const REQUEST_TIMEOUT_MS = 30_000;

function buildPrompt(context: LlmContext, chunks: RetrievedChunk[]): string {
  const numberedChunks = chunks
    .map((chunk, index) => `[${index}] (${chunk.publisher}) ${chunk.text}`)
    .join('\n');

  return `You are an agronomic advisory writer for smallholder rice farmers in Bangladesh.
Write in ${context.language === 'en' ? 'English' : 'simple, plain Bangla'}.
Use ONLY the verified source excerpts listed below. Do not add pesticide names, doses, varieties, numbers, or claims that are not present in the excerpts.
Do not invent weather values. You may refer to the supplied risk explanation.
Produce 3 to 5 short, concrete, imperative actions a farmer can take now.
Each action must cite the excerpt it is based on using chunkIndex.
Also write whyThisAdvice: 2 to 3 sentences linking the supplied weather risk to the cited guidance.

Target risk: ${context.riskType} (${context.level})
Risk explanation (Bangla, from the verified rule engine): ${context.explanation}
Observed value: ${context.observedValue ?? 'unknown'} ${context.unit ?? ''}
Threshold: ${context.threshold ?? 'unknown'} ${context.unit ?? ''}
Crop: ${context.crop}
Crop stage: ${context.stage ?? 'unknown'}

Verified source excerpts:
${numberedChunks}

Return strict JSON only, with this exact shape:
{"actions":[{"text":"...","chunkIndex":0}],"whyThisAdvice":"..."}`;
}

function extractJson(text: string): unknown {
  const trimmed = text.trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  const start = trimmed.indexOf('{');
  const end = trimmed.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(trimmed.slice(start, end + 1));
  } catch {
    return null;
  }
}

function validateDraft(
  value: unknown,
  chunks: RetrievedChunk[],
): GroundedAdviceDraft | null {
  if (!value || typeof value !== 'object') return null;
  const record = value as Record<string, unknown>;
  if (!Array.isArray(record.actions)) return null;

  const actions: GroundedActionDraft[] = [];
  for (const item of record.actions) {
    if (!item || typeof item !== 'object') continue;
    const action = item as Record<string, unknown>;
    const text = typeof action.text === 'string' ? action.text.trim() : '';
    const chunkIndex = typeof action.chunkIndex === 'number' ? action.chunkIndex : -1;
    if (!text || text.length > 500) continue;
    if (!Number.isInteger(chunkIndex) || chunkIndex < 0 || chunkIndex >= chunks.length) continue;
    if (actions.some((existing) => existing.text === text)) continue;
    actions.push({ text, chunkIndex });
    if (actions.length >= 5) break;
  }

  const why = typeof record.whyThisAdvice === 'string' ? record.whyThisAdvice.trim() : '';
  if (actions.length === 0 || !why || why.length > 1200) return null;

  return { actions, whyThisAdvice: why };
}

export interface GroundedAnswerDraft {
  answer: string;
  sourceIndexes: number[];
}

export interface GroundedAnswerResult {
  draft: GroundedAnswerDraft | null;
  failureReason: string | null;
}

function buildAnswerPrompt(options: {
  question: string;
  language: 'bn' | 'en';
  cropKey?: string;
  chunks: RetrievedChunk[];
  escalate: boolean;
  strictGrounding?: boolean;
}): string {
  const numberedChunks = options.chunks
    .map((chunk, index) => `[${index}] (${chunk.publisher}) ${chunk.text}`)
    .join('\n');

  return `You are a careful agricultural question-answering assistant for smallholder farmers in Bangladesh.
Answer in ${options.language === 'en' ? 'English' : 'simple, plain Bangla'}.
Use ONLY the verified source excerpts below. Do not add pesticide names, fertilizer doses, product names, numbers, varieties, or claims that are not present in the excerpts.
If the excerpts do not contain the answer, say clearly that no verified source was found and advise asking the local agriculture officer. Do not guess.
${options.strictGrounding ? 'STRICT GROUNDING MODE: a previous draft contained a number, product name, or variety name that does not appear in the excerpts and was rejected. Copy every number, product name, and variety name EXACTLY as written in the excerpts. If a helpful detail has no matching excerpt text, leave it out instead of approximating it.' : ''}
${options.escalate ? 'The question asks about pesticide, insecticide, fungicide, herbicide, or another chemical dose. Do not give a dose. Tell the farmer to ask the local agriculture officer and follow the product label.' : ''}
Crop: ${options.cropKey ?? 'not specified'}
Question: ${options.question}

Verified source excerpts:
${numberedChunks}

Return strict JSON only, with this exact shape:
{"answer":"...","sourceIndexes":[0]}`;
}

function validateAnswerDraft(
  value: unknown,
  chunks: RetrievedChunk[],
): GroundedAnswerDraft | null {
  if (!value || typeof value !== 'object') return null;
  const record = value as Record<string, unknown>;
  const answer = typeof record.answer === 'string' ? record.answer.trim() : '';
  if (!answer || answer.length > 1600) return null;

  const sourceIndexes = Array.isArray(record.sourceIndexes)
    ? [...new Set(record.sourceIndexes)].filter(
        (index): index is number =>
          typeof index === 'number' && Number.isInteger(index) && index >= 0 && index < chunks.length,
      )
    : [];

  if (sourceIndexes.length === 0) return null;
  return { answer, sourceIndexes };
}

export async function generateGroundedAnswer(options: {
  question: string;
  language: 'bn' | 'en';
  cropKey?: string;
  chunks: RetrievedChunk[];
  escalate: boolean;
  /** Self-check retry: regenerate with the strict grounding instruction. */
  strictGrounding?: boolean;
}): Promise<GroundedAnswerResult> {
  if (!isLlmConfigured()) return { draft: null, failureReason: 'not_configured' };
  if (options.chunks.length === 0) return { draft: null, failureReason: 'no_chunks' };

  const url = `${GEMINI_BASE_URL}/v1beta/models/${encodeURIComponent(env.LLM_MODEL)}:generateContent`;
  const body = {
    contents: [{ role: 'user', parts: [{ text: buildAnswerPrompt(options) }] }],
    generationConfig: {
      temperature: 0.1,
      maxOutputTokens: 1200,
      responseMimeType: 'application/json',
      thinkingConfig: { thinkingBudget: 0 },
    },
  };

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': env.LLM_API_KEY,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    if (!response.ok) {
      logger.warn(
        { status: response.status, model: env.LLM_MODEL },
        'Q&A LLM request failed; source-only fallback will be used',
      );
      return { draft: null, failureReason: `http_${response.status}` };
    }

    const payload = (await response.json()) as GeminiResponse;
    const text = payload.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) return { draft: null, failureReason: 'empty_response' };

    const draft = validateAnswerDraft(extractJson(text), options.chunks);
    if (!draft) return { draft: null, failureReason: 'invalid_answer' };
    return { draft, failureReason: null };
  } catch (error) {
    logger.warn({ err: error, model: env.LLM_MODEL }, 'Q&A LLM request errored; source-only fallback will be used');
    return { draft: null, failureReason: 'request_error' };
  }
}

export function isLlmConfigured(): boolean {
  return env.LLM_PROVIDER === 'gemini' && env.LLM_API_KEY.trim().length > 0;
}

export async function generateGroundedAdvice(
  context: LlmContext,
  chunks: RetrievedChunk[],
): Promise<LlmGenerationResult> {
  if (!isLlmConfigured()) return { draft: null, failureReason: 'not_configured' };
  if (chunks.length === 0) return { draft: null, failureReason: 'no_chunks' };

  const url = `${GEMINI_BASE_URL}/v1beta/models/${encodeURIComponent(env.LLM_MODEL)}:generateContent`;
  const body = {
    contents: [{ role: 'user', parts: [{ text: buildPrompt(context, chunks) }] }],
    generationConfig: {
      temperature: 0.2,
      maxOutputTokens: 2048,
      responseMimeType: 'application/json',
      thinkingConfig: { thinkingBudget: 0 },
    },
  };

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': env.LLM_API_KEY,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    if (!response.ok) {
      logger.warn(
        { status: response.status, model: env.LLM_MODEL },
        'LLM request failed; grounded source fallback will be used',
      );
      return { draft: null, failureReason: `http_${response.status}` };
    }

    const payload = (await response.json()) as GeminiResponse;
    const finishReason = payload.candidates?.[0]?.finishReason ?? 'unknown';
    const text = payload.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) {
      logger.warn({ model: env.LLM_MODEL, finishReason }, 'LLM returned no text; grounded source fallback will be used');
      return { draft: null, failureReason: `empty_response:${finishReason}` };
    }

    const parsed = extractJson(text);
    const draft = validateDraft(parsed, chunks);
    if (!draft) {
      const stage = parsed === null ? 'unparseable_json' : 'invalid_draft';
      logger.warn(
        { model: env.LLM_MODEL, finishReason, stage, textLength: text.length },
        'LLM returned untraceable output; grounded source fallback will be used',
      );
      return { draft: null, failureReason: `${stage}:${finishReason}:${text.length}` };
    }
    return { draft, failureReason: null };
  } catch (error) {
    logger.warn({ err: error, model: env.LLM_MODEL }, 'LLM request errored; grounded source fallback will be used');
    return { draft: null, failureReason: 'request_error' };
  }
}
