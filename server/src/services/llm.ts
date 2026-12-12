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
// A local CPU model is far slower than the Gemini API, so the Ollama path
// gets a longer budget. Gemini timing is unchanged.
const OLLAMA_REQUEST_TIMEOUT_MS = 120_000;

interface OllamaChatResponse {
  message?: { role?: string; content?: string };
  done_reason?: string;
}

/** Model name that will actually be called for the active provider. */
export function activeLlmModel(): string {
  return env.LLM_PROVIDER === 'ollama' ? env.OLLAMA_MODEL : env.LLM_MODEL;
}

type LlmTextResult =
  | { text: string; finishReason: string; failureReason: null }
  | { text: null; finishReason: string; failureReason: string };

/**
 * One JSON-mode text completion from the active provider.
 * - gemini (production default): Google Gemini generateContent, API key auth.
 * - ollama (local/offline): POST {OLLAMA_BASE_URL}/api/chat, no key.
 * Both paths return the raw model text; callers validate it exactly the
 * same way, so grounding checks do not depend on the provider.
 */
async function callTextLlm(options: {
  prompt: string;
  temperature: number;
  maxOutputTokens: number;
  logLabel: string;
}): Promise<LlmTextResult> {
  if (env.LLM_PROVIDER === 'ollama') {
    const baseUrl = env.OLLAMA_BASE_URL.replace(/\/+$/, '');
    try {
      const response = await fetch(`${baseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: env.OLLAMA_MODEL,
          messages: [{ role: 'user', content: options.prompt }],
          stream: false,
          format: 'json',
          options: {
            temperature: options.temperature,
            num_predict: options.maxOutputTokens,
          },
        }),
        signal: AbortSignal.timeout(OLLAMA_REQUEST_TIMEOUT_MS),
      });

      if (!response.ok) {
        logger.warn(
          { status: response.status, model: env.OLLAMA_MODEL, provider: 'ollama' },
          `${options.logLabel} failed; source-only fallback will be used`,
        );
        return { text: null, finishReason: 'unknown', failureReason: `http_${response.status}` };
      }

      const payload = (await response.json()) as OllamaChatResponse;
      const text = payload.message?.content;
      const finishReason = payload.done_reason ?? 'unknown';
      if (!text) return { text: null, finishReason, failureReason: 'empty_response' };
      return { text, finishReason, failureReason: null };
    } catch (error) {
      logger.warn(
        { err: error, model: env.OLLAMA_MODEL, provider: 'ollama' },
        `${options.logLabel} errored; source-only fallback will be used`,
      );
      return { text: null, finishReason: 'unknown', failureReason: 'request_error' };
    }
  }

  const url = `${GEMINI_BASE_URL}/v1beta/models/${encodeURIComponent(env.LLM_MODEL)}:generateContent`;
  const body = {
    contents: [{ role: 'user', parts: [{ text: options.prompt }] }],
    generationConfig: {
      temperature: options.temperature,
      maxOutputTokens: options.maxOutputTokens,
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
        `${options.logLabel} failed; source-only fallback will be used`,
      );
      return { text: null, finishReason: 'unknown', failureReason: `http_${response.status}` };
    }

    const payload = (await response.json()) as GeminiResponse;
    const finishReason = payload.candidates?.[0]?.finishReason ?? 'unknown';
    const text = payload.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) return { text: null, finishReason, failureReason: 'empty_response' };
    return { text, finishReason, failureReason: null };
  } catch (error) {
    logger.warn(
      { err: error, model: env.LLM_MODEL },
      `${options.logLabel} errored; source-only fallback will be used`,
    );
    return { text: null, finishReason: 'unknown', failureReason: 'request_error' };
  }
}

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

  const result = await callTextLlm({
    prompt: buildAnswerPrompt(options),
    temperature: 0.1,
    maxOutputTokens: 1200,
    logLabel: 'Q&A LLM request',
  });
  if (!result.text) return { draft: null, failureReason: result.failureReason };

  const draft = validateAnswerDraft(extractJson(result.text), options.chunks);
  if (!draft) return { draft: null, failureReason: 'invalid_answer' };
  return { draft, failureReason: null };
}

export type DiagnosisLikelihood = 'high' | 'medium' | 'low';

export interface DiagnosisCause {
  nameBn: string;
  nameEn: string;
  likelihood: DiagnosisLikelihood;
  signsBn: string;
  signsEn: string;
}

export interface DiagnosisDraft {
  possibleCauses: DiagnosisCause[];
  actionsBn: string[];
  actionsEn: string[];
  seeOfficer: boolean;
  unclear: boolean;
  unclearReasonBn: string | null;
  unclearReasonEn: string | null;
}

export interface DiagnosisResult {
  draft: DiagnosisDraft | null;
  failureReason: string | null;
}

export interface KnownPestName {
  name: string;
  nameBn: string;
}

function buildDiagnosisPrompt(options: {
  cropKey?: string;
  knownPests: KnownPestName[];
}): string {
  const knownList = options.knownPests
    .map((pest) => `- ${pest.name} (${pest.nameBn})`)
    .join('\n');

  return `You are a careful crop-health assistant for smallholder farmers in Bangladesh.
The farmer sent a photo of a crop${options.cropKey ? ` (crop: ${options.cropKey})` : ''} that may be sick or pest-damaged.
Look at the photo and judge what problem it most likely shows. This is an estimate from a photo, never a certain diagnosis.
${options.knownPests.length > 0 ? `Choose possible causes ONLY from this verified list for the crop. Use the exact English and Bangla names from the list:\n${knownList}\nIf none of the listed problems match what you see, set unclear to true instead of inventing a name.` : 'Name only well-known crop pests or diseases common in Bangladesh. If you cannot tell the crop or the problem, set unclear to true.'}
If the photo is blurry, too dark, not a plant, or shows no clear symptoms, set unclear to true and explain briefly what photo would help.
NEVER give pesticide, insecticide, fungicide, or herbicide names or doses. Actions must be safe cultural steps only (for example: remove and destroy badly infected leaves away from the field, improve drainage, avoid working in the wet field, check neighbouring plants, take a clearer photo, show the plant to the local agriculture officer).
Set seeOfficer to true when the damage looks severe, spreading fast, or you are not confident.
Write Bangla fields in simple, plain Bangla and English fields in simple English.
Give at most 3 possible causes, most likely first, and 3 to 5 actions. When unclear is true, possibleCauses and actions may be empty.

Return strict JSON only, with this exact shape:
{"possibleCauses":[{"nameBn":"...","nameEn":"...","likelihood":"high|medium|low","signsBn":"...","signsEn":"..."}],"actionsBn":["..."],"actionsEn":["..."],"seeOfficer":true,"unclear":false,"unclearReasonBn":null,"unclearReasonEn":null}`;
}

function cleanStringList(value: unknown, maxItems: number, maxLength: number): string[] {
  if (!Array.isArray(value)) return [];
  const items: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string') continue;
    const text = item.trim();
    if (!text || text.length > maxLength || items.includes(text)) continue;
    items.push(text);
    if (items.length >= maxItems) break;
  }
  return items;
}

function validateDiagnosisDraft(
  value: unknown,
  knownPests: KnownPestName[],
): DiagnosisDraft | null {
  if (!value || typeof value !== 'object') return null;
  const record = value as Record<string, unknown>;

  const unclear = record.unclear === true;
  const causes: DiagnosisCause[] = [];
  if (Array.isArray(record.possibleCauses)) {
    for (const item of record.possibleCauses) {
      if (!item || typeof item !== 'object') continue;
      const cause = item as Record<string, unknown>;
      const nameBn = typeof cause.nameBn === 'string' ? cause.nameBn.trim() : '';
      const nameEn = typeof cause.nameEn === 'string' ? cause.nameEn.trim() : '';
      const likelihood = cause.likelihood;
      if (!nameBn || !nameEn || nameBn.length > 120 || nameEn.length > 120) continue;
      if (likelihood !== 'high' && likelihood !== 'medium' && likelihood !== 'low') continue;
      // When a verified list was supplied, only listed problems may be
      // reported — anything else is dropped, never shown to the farmer.
      if (
        knownPests.length > 0 &&
        !knownPests.some(
          (pest) =>
            pest.name.toLowerCase() === nameEn.toLowerCase() || pest.nameBn === nameBn,
        )
      ) {
        continue;
      }
      if (causes.some((existing) => existing.nameEn.toLowerCase() === nameEn.toLowerCase())) {
        continue;
      }
      causes.push({
        nameBn,
        nameEn,
        likelihood,
        signsBn: typeof cause.signsBn === 'string' ? cause.signsBn.trim().slice(0, 400) : '',
        signsEn: typeof cause.signsEn === 'string' ? cause.signsEn.trim().slice(0, 400) : '',
      });
      if (causes.length >= 3) break;
    }
  }

  const actionsBn = cleanStringList(record.actionsBn, 5, 400);
  const actionsEn = cleanStringList(record.actionsEn, 5, 400);
  const unclearReasonBn =
    typeof record.unclearReasonBn === 'string' && record.unclearReasonBn.trim()
      ? record.unclearReasonBn.trim().slice(0, 400)
      : null;
  const unclearReasonEn =
    typeof record.unclearReasonEn === 'string' && record.unclearReasonEn.trim()
      ? record.unclearReasonEn.trim().slice(0, 400)
      : null;

  if (unclear || causes.length === 0) {
    // Honest unclear: no causes are reported, whatever the model claimed.
    return {
      possibleCauses: [],
      actionsBn,
      actionsEn,
      seeOfficer: true,
      unclear: true,
      unclearReasonBn,
      unclearReasonEn,
    };
  }
  if (actionsBn.length === 0 && actionsEn.length === 0) return null;

  return {
    possibleCauses: causes,
    actionsBn,
    actionsEn,
    seeOfficer: record.seeOfficer === true,
    unclear: false,
    unclearReasonBn: null,
    unclearReasonEn: null,
  };
}

/**
 * Photo-based crop disease/pest identification via Gemini vision.
 * Gemini-only: the local Ollama provider is text-only (see docs/local-llm.md).
 * Returns a null draft on any failure — the caller must surface an honest
 * error, never a fabricated diagnosis.
 */
export async function diagnoseCropPhoto(options: {
  imageBase64: string;
  mimeType: string;
  cropKey?: string;
  knownPests: KnownPestName[];
}): Promise<DiagnosisResult> {
  if (!isLlmConfigured()) return { draft: null, failureReason: 'not_configured' };
  // Photo diagnosis needs a vision model. The local Ollama text models
  // (e.g. qwen2.5:3b, gemma2:2b) cannot see images, so fail honestly
  // instead of pretending to diagnose. Production (Gemini) is unaffected.
  if (env.LLM_PROVIDER !== 'gemini') {
    return { draft: null, failureReason: 'vision_not_supported_by_provider' };
  }

  const url = `${GEMINI_BASE_URL}/v1beta/models/${encodeURIComponent(env.LLM_MODEL)}:generateContent`;
  const body = {
    contents: [
      {
        role: 'user',
        parts: [
          { text: buildDiagnosisPrompt(options) },
          { inlineData: { mimeType: options.mimeType, data: options.imageBase64 } },
        ],
      },
    ],
    generationConfig: {
      temperature: 0.1,
      maxOutputTokens: 1500,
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
        'Photo diagnosis LLM request failed',
      );
      return { draft: null, failureReason: `http_${response.status}` };
    }

    const payload = (await response.json()) as GeminiResponse;
    const text = payload.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) return { draft: null, failureReason: 'empty_response' };

    const draft = validateDiagnosisDraft(extractJson(text), options.knownPests);
    if (!draft) return { draft: null, failureReason: 'invalid_diagnosis' };
    return { draft, failureReason: null };
  } catch (error) {
    logger.warn({ err: error, model: env.LLM_MODEL }, 'Photo diagnosis LLM request errored');
    return { draft: null, failureReason: 'request_error' };
  }
}

export function isLlmConfigured(): boolean {
  if (env.LLM_PROVIDER === 'gemini') return env.LLM_API_KEY.trim().length > 0;
  // Local Ollama needs no API key — only a model name (has a default).
  // Reachability is checked per request; failures fall back to source-only.
  if (env.LLM_PROVIDER === 'ollama') return env.OLLAMA_MODEL.trim().length > 0;
  return false;
}

export async function generateGroundedAdvice(
  context: LlmContext,
  chunks: RetrievedChunk[],
): Promise<LlmGenerationResult> {
  if (!isLlmConfigured()) return { draft: null, failureReason: 'not_configured' };
  if (chunks.length === 0) return { draft: null, failureReason: 'no_chunks' };

  const result = await callTextLlm({
    prompt: buildPrompt(context, chunks),
    temperature: 0.2,
    maxOutputTokens: 2048,
    logLabel: 'LLM request',
  });
  if (!result.text) {
    // Preserve the historical Gemini empty-response detail in the reason.
    const failureReason =
      env.LLM_PROVIDER === 'gemini' && result.failureReason === 'empty_response'
        ? `empty_response:${result.finishReason}`
        : result.failureReason;
    if (result.failureReason === 'empty_response') {
      logger.warn(
        { model: activeLlmModel(), provider: env.LLM_PROVIDER, finishReason: result.finishReason },
        'LLM returned no text; grounded source fallback will be used',
      );
    }
    return { draft: null, failureReason };
  }

  const parsed = extractJson(result.text);
  const draft = validateDraft(parsed, chunks);
  if (!draft) {
    const stage = parsed === null ? 'unparseable_json' : 'invalid_draft';
    logger.warn(
      {
        model: activeLlmModel(),
        provider: env.LLM_PROVIDER,
        finishReason: result.finishReason,
        stage,
        textLength: result.text.length,
      },
      'LLM returned untraceable output; grounded source fallback will be used',
    );
    return {
      draft: null,
      failureReason: `${stage}:${result.finishReason}:${result.text.length}`,
    };
  }
  return { draft, failureReason: null };
}
