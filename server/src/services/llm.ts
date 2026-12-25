import { env } from '../config/env.js';
import { answerMatchesLanguage, containsBangla } from './answerLanguage.js';

export { answerMatchesLanguage, containsBangla, resolveAnswerLanguage } from './answerLanguage.js';
import { logger } from '../config/logger.js';
import { isDeferralOnlyAnswer } from './groundingCheck.js';
export { isDeferralOnlyAnswer } from './groundingCheck.js';
import type { RetrievedChunk } from './retrieval.js';
import {
  getOrCreateContextCache,
  isContextCacheEnabled,
  type ContextCacheOutcome,
} from './geminiContextCache.js';
import {
  cheapModelName,
  decideModelRouting,
  isModelRoutingEnabled,
  renderHistoryBlock,
  trimConversationHistory,
  type ConversationTurn,
  type ModelRoutingDecision,
} from './tokenOptimization.js';

export interface GroundedActionDraft {
  text: string;
  chunkIndex: number;
}

export interface GroundedAdviceDraft {
  actions: GroundedActionDraft[];
  whyThisAdvice: string;
}

/** Token-optimization audit metadata (Round 3 Track A). */
export interface LlmCallMeta {
  modelUsed: string;
  routingTier: 'cheap' | 'standard';
  routingReason: string;
  contextCache: ContextCacheOutcome;
}

export interface LlmGenerationResult {
  draft: GroundedAdviceDraft | null;
  failureReason: string | null;
  meta?: LlmCallMeta;
}


export interface AiFailureDiagnostic { at:string; label:string; model:string; status:number|null; apiStatus:string|null; message:string|null; failureReason:string }
const aiFailures: AiFailureDiagnostic[] = [];
export function recordAiFailure(d: Omit<AiFailureDiagnostic,'at'>): void {
  const message = d.message
    ? d.message
        .replace(/AIza[0-9A-Za-z_-]+/g, '[redacted]')
        .replace(/gsk_[0-9A-Za-z_-]+/g, '[redacted]')
        .slice(0, 200)
    : null;
  aiFailures.unshift({ ...d, message, at: new Date().toISOString() });
  if (aiFailures.length > 20) aiFailures.length = 20;
}
/**
 * Groq API key when LLM_PROVIDER=groq (uses GROQ_API_KEY, falling back to
 * LLM_API_KEY so deployments can put the Groq key in either variable).
 */
export function groqApiKey(): string {
  const explicit = (env.GROQ_API_KEY ?? '').trim();
  if (explicit) return explicit;
  if (env.LLM_PROVIDER === 'groq') return env.LLM_API_KEY.trim();
  return '';
}

export const GROQ_FALLBACK_MODELS = [
  'openai/gpt-oss-120b',
  'qwen/qwen3.8-27b',
] as const;

const GROQ_REQUEST_TIMEOUT_MS = 12_000;

/** Groq models retired/unavailable on this account (live 404 model_not_found
 *  2026-12-25): skip immediately so a stale GROQ_MODEL env self-heals
 *  without burning a wasted roundtrip before falling through. */
const RETIRED_GROQ_MODEL = /^llama-3\.3-70b-versatile$/i;

export function isRetiredGroqModel(model: string): boolean {
  return RETIRED_GROQ_MODEL.test(model.trim());
}

export function groqModelChain(configured?: string): string[] {
  const first = (configured ?? env.GROQ_MODEL ?? '').trim();
  const chain: string[] = [];
  if (first && !isRetiredGroqModel(first)) chain.push(first);
  for (const model of GROQ_FALLBACK_MODELS) {
    if (!chain.includes(model)) chain.push(model);
  }
  return chain;
}

export function groqModel(): string {
  return groqModelChain()[0];
}

/**
 * Gemini API keys in try order: when LLM_PROVIDER=gemini, the primary
 * LLM_API_KEY first, then the alternate GEMINI_API_KEY when it is set and
 * distinct. When LLM_PROVIDER=groq, LLM_API_KEY belongs to Groq so only
 * GEMINI_API_KEY (and any non-Groq key) is used for Gemini fallback.
 */
export function geminiApiKeys(): string[] {
  const candidates =
    env.LLM_PROVIDER === 'groq'
      ? [env.GEMINI_API_KEY ?? '']
      : [env.LLM_API_KEY, env.GEMINI_API_KEY ?? ''];
  return [...new Set(candidates.map((key) => key.trim()).filter((key) => key.length > 0 && !key.startsWith('gsk_')))];
}

export function getAiDiagnostics(): {
  failures: AiFailureDiagnostic[];
  provider: string;
  models: string[];
  apiKeyConfigured: boolean;
  alternateKeyConfigured: boolean;
} {
  const keys = geminiApiKeys();
  const groqConfigured = env.LLM_PROVIDER === 'groq' && groqApiKey().length > 0;
  return {
    failures: [...aiFailures],
    provider: env.LLM_PROVIDER,
    // Real fallback chain, in try order: Groq (when primary) -> Gemini
    // configured/primary model -> lite model -> alternate key -> template.
    models: groqConfigured ? [...groqModelChain(), ...geminiModelChain()] : geminiModelChain(),
    apiKeyConfigured: groqConfigured || keys.length > 0,
    alternateKeyConfigured: groqConfigured ? keys.length > 0 : keys.length > 1,
  };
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
    content?: { parts?: Array<{ text?: string; thought?: boolean }> };
    finishReason?: string;
  }>;
  promptFeedback?: { blockReason?: string };
}

const GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com';
const REQUEST_TIMEOUT_MS = 25_000;
/**
 * Overall budget for ONE logical LLM call, including every model in the
 * fallback chain (and, for vision, the validation retry). Without it the
 * chain could run 3 x 25s (x2 with a retry) while the client gave up at
 * 60s, so the farmer saw a timeout instead of the honest fallback the
 * server eventually produced (audit track E). The client timeout for
 * these endpoints is 180s, which also covers a second checked-answer
 * generation on the advisor path.
 */
export const LLM_CALL_DEADLINE_MS = 50_000;

/** Per-attempt timeout left before the overall deadline; 0 = stop trying. */
export function llmAttemptTimeoutMs(deadlineAt: number, now: number = Date.now()): number {
  const remaining = deadlineAt - now;
  if (remaining <= 1_000) return 0;
  return Math.min(REQUEST_TIMEOUT_MS, remaining);
}

/**
 * Current Gemini flash models, tried in order when the configured model
 * fails (retired model, quota, transient 5xx, empty reply). Root cause of
 * the 2026-12-13 outage: the default/configured model was the retired
 * `gemini-1.5-flash`, so EVERY text/vision call failed and users only saw
 * the source-only fallback ("স্বয়ংক্রিয় উত্তর তৈরি করা যায়নি") or a
 * diagnosis/OCR error. The chain makes a stale LLM_MODEL env value
 * self-healing instead of fatal.
 *
 * 2026-12-15: live diagnostics showed EVERY 2.0/2.5 flash model returning
 * 404 NOT_FOUND ("no longer available to new users"); Google's own error
 * messages named the replacements used here — gemini-3.8-flash (standard)
 * and gemini-3.5-flash-lite (cheap/fallback).
 */
export const GEMINI_FALLBACK_MODELS = [
  'gemini-3.8-flash',
  'gemini-3.5-flash-lite',
] as const;

export const DEFAULT_GEMINI_MODEL = GEMINI_FALLBACK_MODELS[0];
export const CHEAP_GEMINI_MODEL = GEMINI_FALLBACK_MODELS[1];

/** Models Google has retired; never call them, go straight to the chain.
 * Includes the 2.0/2.5 flash family (404 for new users, verified live
 * 2026-12-15) so a stale LLM_MODEL/LLM_CHEAP_MODEL env value is skipped
 * instead of burning a doomed request on every call. */
const RETIRED_GEMINI_MODEL =
  /^gemini-(1\.0|1\.5)(-|$)|^gemini-(2\.0|2\.5)-flash(-lite)?(-|$)|^gemini-pro(-vision)?$/;

export function isRetiredGeminiModel(model: string): boolean {
  return RETIRED_GEMINI_MODEL.test(model.trim().toLowerCase());
}

/**
 * Ordered, de-duplicated list of Gemini models to try: the configured
 * model first (unless retired), then the current flash fallbacks.
 */
export function geminiModelChain(configured?: string): string[] {
  const first = (configured ?? env.LLM_MODEL).trim();
  const chain: string[] = [];
  if (first && !isRetiredGeminiModel(first)) chain.push(first);
  for (const model of GEMINI_FALLBACK_MODELS) {
    if (!chain.includes(model)) chain.push(model);
  }
  return chain;
}

/**
 * Single Gemini model for callers that cannot run the fallback chain
 * (Mastra/ADK agents, eval judge): the configured model when it is a
 * current Gemini model, otherwise the default — a retired or non-Gemini
 * LLM_MODEL env value must never reach those callers.
 */
export function resolveGeminiModel(configured?: string): string {
  const first = (configured ?? env.LLM_MODEL).trim();
  return first.toLowerCase().startsWith('gemini') && !isRetiredGeminiModel(first)
    ? first
    : DEFAULT_GEMINI_MODEL;
}

/** thinkingConfig exists only on Gemini 2.5+; sending it to older models is a 400. */
export function supportsThinkingConfig(model: string): boolean {
  return /^gemini-2\.[5-9]/.test(model.trim().toLowerCase()) || /^gemini-[3-9]/.test(model.trim().toLowerCase());
}


/**
 * Gemini generateContent with self-healing retries.
 * Live 2026-12-16: gemini-3.8-flash intermittently 503 (high demand) and
 * the gemini-3.5-flash-lite fallback returned 400 INVALID_ARGUMENT for
 * the full generationConfig (thinkingConfig/responseMimeType), so every
 * text/vision call failed and users got excerpt dumps / OCR errors.
 * On 400 retry once with a minimal generationConfig; on 503/429 wait
 * briefly and retry once. This covers assistant, officer, active
 * analysis, diagnosis and OCR (all share these two callers).
 */
async function geminiGenerate(url:string, apiKey:string, body:Record<string,unknown>, timeoutMs:number, deadlineAt?:number):Promise<Response>{
 // Every retry shares ONE budget: previously each retry got a fresh full
 // timeout, so 503->400->503 could run ~4x25s for a single model attempt
 // and blow the 50s call deadline (slow answers / client timeout).
 const endAt=Math.min(Date.now()+timeoutMs, deadlineAt??Number.POSITIVE_INFINITY);
 const remaining=()=>endAt-Date.now();
 const send=(b:Record<string,unknown>)=>fetch(url,{method:'POST',headers:{'Content-Type':'application/json','x-goog-api-key':apiKey},body:JSON.stringify(b),signal:AbortSignal.timeout(Math.max(1,remaining()))});
 let response=await send(body);
 if(response.status===503&&remaining()>2_000){await new Promise(r=>setTimeout(r,300)); if(remaining()>1_000) response=await send(body);}
 if(response.status===400&&remaining()>1_000){
   const cfg=(body.generationConfig??{}) as Record<string,unknown>;
   const minimal={...body,generationConfig:{temperature:cfg.temperature??0.3,maxOutputTokens:cfg.maxOutputTokens??4096}};
   response=await send(minimal);
   if(response.status===503&&remaining()>2_000){await new Promise(r=>setTimeout(r,300)); if(remaining()>1_000) response=await send(minimal);}
 }
 return response;
}

/** Join all non-thought text parts (Gemini 2.5 may split the reply). */
function geminiText(payload: GeminiResponse): string | null {
  const parts = payload.candidates?.[0]?.content?.parts ?? [];
  const text = parts
    .filter((part) => !part.thought && typeof part.text === 'string')
    .map((part) => part.text as string)
    .join('')
    .trim();
  return text || null;
}
// A local CPU model is far slower than the Gemini API, so the Ollama path
// gets a longer budget. Gemini timing is unchanged.
const OLLAMA_REQUEST_TIMEOUT_MS = 120_000;

interface OllamaChatResponse {
  message?: { role?: string; content?: string };
  done_reason?: string;
}

const GROQ_CHAT_URL = 'https://api.groq.com/openai/v1/chat/completions';

interface GroqChatResponse {
  choices?: Array<{
    message?: { role?: string; content?: string };
    finish_reason?: string;
  }>;
  error?: { message?: string; type?: string; code?: string };
}

/** Model name that will actually be called for the active provider. */
export function activeLlmModel(): string {
  if (env.LLM_PROVIDER === 'ollama') return env.OLLAMA_MODEL;
  if (env.LLM_PROVIDER === 'groq') return groqModel();
  return geminiModelChain()[0];
}

type LlmTextResult =
  | { text: string; finishReason: string; failureReason: null; meta: LlmCallMeta }
  | { text: null; finishReason: string; failureReason: string; meta: LlmCallMeta };

/**
 * One text completion from the active provider.
 * - gemini (production default): Google Gemini generateContent, API key auth.
 * - ollama (local/offline): POST {OLLAMA_BASE_URL}/api/chat, no key.
 * Both paths return the raw model text; callers validate it exactly the
 * same way, so grounding checks do not depend on the provider.
 *
 * Round 3 Track A: `stableContext` (instructions + verified excerpts) is
 * the cacheable prefix. When GEMINI_CONTEXT_CACHE=1 it is sent once via
 * the cachedContents API and referenced by name; on any cache failure the
 * full prompt (stableContext + prompt) is sent uncached, unchanged.
 * `model` overrides the Gemini model (cheap-model routing); Ollama
 * ignores both options. Zero new env = previous request shape.
 */
async function callTextLlm(options: {
  prompt: string;
  stableContext?: string;
  model?: string;
  routing?: ModelRoutingDecision;
  jsonMode?: boolean;
  temperature: number;
  maxOutputTokens: number;
  logLabel: string;
}): Promise<LlmTextResult> {
  const jsonMode = options.jsonMode ?? true;
  const fullPrompt = options.stableContext
    ? `${options.stableContext}\n\n${options.prompt}`
    : options.prompt;
  const meta: LlmCallMeta = {
    modelUsed: activeLlmModel(),
    routingTier: options.routing?.tier ?? 'standard',
    routingReason: options.routing?.reason ?? 'routing_not_applied',
    contextCache: 'disabled',
  };

  if (env.LLM_PROVIDER === 'ollama') {
    const baseUrl = env.OLLAMA_BASE_URL.replace(/\/+$/, '');
    try {
      const response = await fetch(`${baseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: env.OLLAMA_MODEL,
          messages: [{ role: 'user', content: fullPrompt }],
          stream: false,
          ...(jsonMode ? { format: 'json' } : {}),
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
        return { text: null, finishReason: 'unknown', failureReason: `http_${response.status}`, meta };
      }

      const payload = (await response.json()) as OllamaChatResponse;
      const text = payload.message?.content;
      const finishReason = payload.done_reason ?? 'unknown';
      if (!text) return { text: null, finishReason, failureReason: 'empty_response', meta };
      return { text, finishReason, failureReason: null, meta };
    } catch (error) {
      logger.warn(
        { err: error, model: env.OLLAMA_MODEL, provider: 'ollama' },
        `${options.logLabel} errored; source-only fallback will be used`,
      );
      return { text: null, finishReason: 'unknown', failureReason: 'request_error', meta };
    }
  }

  if (env.LLM_PROVIDER === 'groq') {
    const key = groqApiKey();
    let groqFailure: LlmTextResult | null = null;
    if (key) {
      for (const model of groqModelChain()) {
        meta.modelUsed = model;
        const sendGroq = (useJsonMode: boolean) =>
          fetch(GROQ_CHAT_URL, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${key}`,
            },
            body: JSON.stringify({
              model,
              messages: [{ role: 'user', content: fullPrompt }],
              temperature: options.temperature,
              max_tokens: options.maxOutputTokens,
              ...(useJsonMode ? { response_format: { type: 'json_object' } } : {}),
            }),
            signal: AbortSignal.timeout(GROQ_REQUEST_TIMEOUT_MS),
          });
        try {
          let response = await sendGroq(jsonMode);
          if (response.status === 400 && jsonMode) {
            response = await sendGroq(false);
          }
          if (!response.ok) {
            const errBody = (await (response.clone ? response.clone().json() : response.json()).catch(
              () => null,
            )) as GroqChatResponse | null;
            recordAiFailure({
              label: options.logLabel,
              model,
              status: response.status,
              apiStatus: errBody?.error?.code ?? errBody?.error?.type ?? null,
              message: errBody?.error?.message ?? null,
              failureReason: `http_${response.status}`,
            });
            logger.warn(
              { status: response.status, model, provider: 'groq' },
              `${options.logLabel} failed on Groq; trying next model or Gemini fallback`,
            );
            groqFailure = {
              text: null,
              finishReason: 'unknown',
              failureReason: `http_${response.status}`,
              meta: { ...meta },
            };
            // Auth failure: no Groq model will work on this key.
            if (response.status === 401 || response.status === 403) break;
            continue;
          }
          const payload = (await response.json()) as GroqChatResponse;
          const text = payload.choices?.[0]?.message?.content?.trim() ?? '';
          const finishReason = payload.choices?.[0]?.finish_reason ?? 'unknown';
          if (text) {
            return { text, finishReason, failureReason: null, meta };
          }
          groqFailure = {
            text: null,
            finishReason,
            failureReason: 'empty_response',
            meta: { ...meta },
          };
        } catch (error) {
          logger.warn(
            { err: error, model, provider: 'groq' },
            `${options.logLabel} errored on Groq; trying next model or Gemini fallback`,
          );
          groqFailure = {
            text: null,
            finishReason: 'unknown',
            failureReason: 'request_error',
            meta: { ...meta },
          };
        }
      }
    } else {
      groqFailure = { text: null, finishReason: 'unknown', failureReason: 'not_configured', meta: { ...meta } };
    }

    if (geminiApiKeys().length === 0) {
      return groqFailure ?? { text: null, finishReason: 'unknown', failureReason: 'request_error', meta };
    }
    // Fall through to Gemini fallback chain below.
  }

  // Model fallback chain: configured model first (retired models are
  // skipped), then current flash models. A failure on one model (404
  // retired, 400 unsupported field, 429 quota, 5xx, empty reply, network)
  // tries the next instead of dropping straight to the source-only
  // fallback. Auth failures (401) stop the chain — no model will work.
  const chain = geminiModelChain(options.model ?? env.LLM_MODEL);
  const deadlineAt = Date.now() + LLM_CALL_DEADLINE_MS;
  let lastFailure: LlmTextResult | null = null;
  // Truncated (MAX_TOKENS) text is kept as salvage: a partial answer to
  // THIS question beats a generic fallback if every model truncates.
  let truncatedSalvage: LlmTextResult | null = null;

  // Alternate key (GEMINI_API_KEY, when distinct) is tried for text too —
  // previously only vision used it, so a primary-key quota/auth failure
  // killed the assistant/officer/active-analysis while photos still worked.
  const apiKeys = geminiApiKeys();
  for (const apiKey of apiKeys) {
  for (const [attempt, model] of chain.entries()) {
    meta.modelUsed = model;

    // Gemini explicit context caching (env-gated, graceful fallback).
    // A cachedContent handle is bound to one model, so only the first
    // attempt may use it; fallback attempts send the full prompt.
    let cachedContent: string | null = null;
    if (attempt === 0 && apiKey === env.LLM_API_KEY && options.stableContext && isContextCacheEnabled() && llmAttemptTimeoutMs(deadlineAt) >= REQUEST_TIMEOUT_MS) {
      const cache = await getOrCreateContextCache({
        model,
        stableContext: options.stableContext,
      });
      meta.contextCache = cache.outcome;
      cachedContent = cache.name;
    }

    const url = `${GEMINI_BASE_URL}/v1beta/models/${encodeURIComponent(model)}:generateContent`;
    const body: Record<string, unknown> = {
      contents: [
        {
          role: 'user',
          parts: [{ text: cachedContent ? options.prompt : fullPrompt }],
        },
      ],
      generationConfig: {
        temperature: options.temperature,
        maxOutputTokens: options.maxOutputTokens,
        // Lite models 400 on responseMimeType/thinkingConfig (verified
        // live 2026-12-16); sending minimal config directly saves the
        // failed roundtrip + retry on every fallback call.
        ...(jsonMode && !model.includes('lite') ? { responseMimeType: 'application/json' } : {}),
        ...(supportsThinkingConfig(model) && !model.includes('lite') ? { thinkingConfig: { thinkingBudget: 0 } } : {}),
      },
    };
    if (cachedContent) body.cachedContent = cachedContent;

    const attemptTimeoutMs = llmAttemptTimeoutMs(deadlineAt);
    if (attemptTimeoutMs === 0) {
      lastFailure = { text: null, finishReason: 'unknown', failureReason: 'deadline_exceeded', meta };
      break;
    }
    try {
      const response = await geminiGenerate(url, apiKey, body, attemptTimeoutMs, deadlineAt);

      if (!response.ok) {
        const errBody=(await (response.clone?response.clone().json():response.json()).catch(()=>null)) as {error?:{status?:string;message?:string}}|null;
        recordAiFailure({label:options.logLabel,model,status:response.status,apiStatus:errBody?.error?.status??null,message:errBody?.error?.message??null,failureReason:`http_${response.status}`});
        logger.warn(
          { status: response.status, model, attempt, apiStatus: errBody?.error?.status },
          `${options.logLabel} failed on this model; trying fallback model if any`,
        );
        lastFailure = {
          text: null,
          finishReason: 'unknown',
          failureReason: `http_${response.status}`,
          meta,
        };
        // 401/403 are key-level failures: the other model on the same
        // key would fail identically, so go straight to the alternate
        // key (if any) instead of burning a doomed request.
        if (response.status === 401 || response.status === 403) break;
        continue;
      }

      const payload = (await response.json()) as GeminiResponse;
      const finishReason =
        payload.candidates?.[0]?.finishReason ?? payload.promptFeedback?.blockReason ?? 'unknown';
      const text = geminiText(payload);
      if (!text) {
        lastFailure = { text: null, finishReason, failureReason: 'empty_response', meta };
        continue;
      }
      if (finishReason === 'MAX_TOKENS') {
        // Truncated JSON would fail validation and read as a generic
        // no-answer. Try the next model for a complete reply first.
        logger.warn({ model, attempt }, `${options.logLabel} truncated (MAX_TOKENS); trying fallback model if any`);
        truncatedSalvage = { text, finishReason, failureReason: null, meta };
        lastFailure = { text: null, finishReason, failureReason: 'truncated_response', meta };
        continue;
      }
      return { text, finishReason, failureReason: null, meta };
    } catch (error) {
      logger.warn(
        { err: error, model, attempt },
        `${options.logLabel} errored on this model; trying fallback model if any`,
      );
      lastFailure = { text: null, finishReason: 'unknown', failureReason: 'request_error', meta };
    }
  }

  // The alternate key is the next link in the chain for ANY failure of
  // the primary-key model chain (quota/auth obviously, but also a 5xx
  // or empty reply that may be specific to that key's project). The
  // shared deadline bounds the extra attempts; a truncated salvage is
  // still returned if the alternate key also fails.
  if (Date.now() >= deadlineAt) break;
  }
  return (
    truncatedSalvage ??
    lastFailure ?? { text: null, finishReason: 'unknown', failureReason: 'request_error', meta }
  );
}

/**
 * Direct-answer contract for EVERY AI surface (assistant, officer, active
 * analysis, diagnosis). The farmer asked because they need the answer now:
 * a reply whose main content is "ask the officer / check the packet" is a
 * failed answer, however polite. Concrete timing from well-established
 * Bangladesh crop-calendar knowledge is given first and labelled an
 * estimate; only chemical doses stay un-invented.
 */
/**
 * Brevity contract (speed round, 2026-12-24): answers were taking ~1
 * minute because the prompts pushed for long "fully/step-by-step" Bangla
 * replies with only a soft 120-250-word guide. Generation time scales
 * with output length, so the answer itself is now capped hard — direct
 * answer first, ~110 words, at most 6 short lines/bullets, no padding —
 * while staying specific and complete on what was asked. The 4096
 * maxOutputTokens ceiling stays untouched (truncation history); this
 * rule makes the model stop well before it. Shared by the grounded
 * answer prompt (buildAnswerPromptParts stable) and the general answer
 * prompt via DIRECT_ANSWER_RULES below.
 */
export const BREVITY_RULES = `BREVITY (mandatory, for speed): Keep the WHOLE answer to at most about 110 words and at most 6 short lines/bullets. Start with the direct answer — no greeting, introduction, background, summary, or repeating the question. One short line per step/point; merge related points into one line. Still be specific and complete on what was asked: keep the key dates, numbers and steps, drop only padding and repetition. Exceed this only when the question itself explicitly asks for a detailed/long explanation.`;

export const DIRECT_ANSWER_RULES = `DIRECT ANSWER FIRST (mandatory): The FIRST sentence must directly answer the exact question with concrete specifics — dates/months, steps, or the calculation result. Never make "ask the local agriculture officer", "check the packet/label instructions", or "consult an expert" the main answer; at most one short optional final line after a complete answer, and preferably omit it. If verified excerpts lack the detail, use well-established general Bangladesh agronomy knowledge and label it an estimate (আনুমানিক) that varies by district/variety — do not withhold the answer for missing excerpts.
${BREVITY_RULES}
Bangladesh rice calendar (general estimate): Boro — seedbed late November–December, transplant mid-December–January (late varieties into early February), harvest April–May. Aman — seedbed June–July, transplant July–August, harvest November–December. Aus — seedbed March–April, transplant April–May, harvest July–August. For any "when to plant/start" question, state the relevant month range in the first sentence and say whether now is the right time.`;

/**
 * Advice prompt split for context caching: `stable` (instructions +
 * verified excerpts) is cacheable; `dynamic` (this farm's risk values)
 * changes per request. Uncached, the two are concatenated.
 */
function buildAdvicePromptParts(
  context: LlmContext,
  chunks: RetrievedChunk[],
): { stable: string; dynamic: string } {
  const numberedChunks = chunks
    .map((chunk, index) => `[${index}] (${chunk.publisher}) ${chunk.text}`)
    .join('\n');

  const stable = `You are an agronomic advisory writer for smallholder rice farmers in Bangladesh.
Write in ${context.language === 'en' ? 'English' : 'simple, plain Bangla'}.
Use ONLY the verified source excerpts listed below. Do not add pesticide names, doses, varieties, numbers, or claims that are not present in the excerpts.
Do not invent weather values. You may refer to the supplied risk explanation.
Produce 3 to 5 short, concrete, imperative actions a farmer can take now. Keep each action to one short line (about 15 words max) — brief answers arrive faster.
Actions must be direct field steps from the excerpts — never make "ask the officer" or "check the label" an action, and never defer instead of giving the steps the excerpts support.
Each action must cite the excerpt it is based on using chunkIndex.
Also write whyThisAdvice: 1 to 2 short sentences (about 35 words max) linking the supplied weather risk to the cited guidance. No introduction, background, or repetition.

Verified source excerpts:
${numberedChunks}`;

  const dynamic = `Target risk: ${context.riskType} (${context.level})
Risk explanation (Bangla, from the verified rule engine): ${context.explanation}
Observed value: ${context.observedValue ?? 'unknown'} ${context.unit ?? ''}
Threshold: ${context.threshold ?? 'unknown'} ${context.unit ?? ''}
Crop: ${context.crop}
Crop stage: ${context.stage ?? 'unknown'}

Return strict JSON only, with this exact shape:
{"actions":[{"text":"...","chunkIndex":0}],"whyThisAdvice":"..."}`;

  return { stable, dynamic };
}

function extractJson(text: string): unknown {
  const trimmed = text.trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  const start = trimmed.indexOf('{');
  const end = trimmed.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  const candidate = trimmed.slice(start, end + 1);
  try {
    return JSON.parse(candidate);
  } catch {
    try {
      // JSON repair: trailing commas are the commonest model slip.
      return JSON.parse(candidate.replace(/,\s*([}\]])/g, '$1'));
    } catch {
      return null;
    }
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
  /** Token-optimization audit metadata: model, routing, cache outcome. */
  meta?: LlmCallMeta;
}

/**
 * Answer prompt split for context caching: `stable` (instructions +
 * verified excerpts) is cacheable across repeat questions over the same
 * excerpts; `dynamic` carries crop, trimmed conversation history and the
 * farmer's question. History is context only, never a verified source.
 */
function buildAnswerPromptParts(options: {
  question: string;
  language: 'bn' | 'en';
  cropKey?: string;
  chunks: RetrievedChunk[];
  escalate: boolean;
  strictGrounding?: boolean;
  history?: ConversationTurn[];
  audience?: 'farmer' | 'officer';
  officerDistrict?: string;
}): { stable: string; dynamic: string } {
  const numberedChunks = options.chunks
    .map((chunk, index) => `[${index}] (${chunk.publisher}) ${chunk.text}`)
    .join('\n');

  const audienceLine =
    options.audience === 'officer'
      ? `You are assisting a Bangladesh agriculture extension officer${options.officerDistrict ? ` responsible for ${options.officerDistrict} district` : ''}. Give district-level insight and, when asked, draft short advisory text the officer can send to farmers. Structure the answer with brief bullet points the officer can reuse.`
      : 'You are a careful agricultural question-answering assistant for smallholder farmers in Bangladesh.';
  const stable = `${audienceLine}
Answer in ${options.language === 'en' ? 'English' : 'simple, plain Bangla'}. The whole answer must be in that language${options.language === 'bn' ? ' (Bangla script); do not answer in English' : ''}.
Answer THIS exact question directly and specifically, like a knowledgeable agriculture expert. Do not give a generic overview; every part of the answer must address what was actually asked. If the excerpts do not address the question, rely on general knowledge for the answer instead of repeating excerpt content. Prefer the verified excerpts below and cite them via sourceIndexes; you may add well-established general agronomy knowledge (symptoms, causes, cultural/IPM steps, timing, prevention) so the farmer always gets a useful answer — never refuse or defer. NEVER invent pesticide/chemical doses or specific product doses; for chemical dose, explain safe principles, label reading and officer confirmation instead of a number. Be specific and practical; give steps only as short lines within the brevity limit below.
${DIRECT_ANSWER_RULES}
${options.strictGrounding ? 'STRICT GROUNDING MODE: a previous draft contained a number, product name, or variety name that does not appear in the excerpts and was rejected. Copy every number, product name, and variety name EXACTLY as written in the excerpts. Calendar timing (month/date ranges) from the rice calendar above may still be given, labelled an estimate; other helpful details with no matching excerpt text are left out instead of approximated.' : ''}
${options.escalate ? 'The question asks about pesticide, insecticide, fungicide, herbicide, or another chemical dose. Do not give a dose. Give direct safe non-chemical steps first; only as a final line mention officer confirmation and the product label.' : ''}

Verified source excerpts:
${numberedChunks}`;

  const historyBlock = renderHistoryBlock(
    trimConversationHistory(options.history, { language: options.language }),
  );
  const dynamic = `Crop: ${options.cropKey ?? 'not specified'}
${historyBlock ? `${historyBlock}\n` : ''}Question: ${options.question}

Return strict JSON only, with this exact shape:
{"answer":"...","sourceIndexes":[0]}`;

  return { stable, dynamic };
}

function validateAnswerDraft(
  value: unknown,
  chunks: RetrievedChunk[],
): GroundedAnswerDraft | null {
  if (!value || typeof value !== 'object') return null;
  const record = value as Record<string, unknown>;
  const answer = typeof record.answer === 'string' ? record.answer.trim() : '';
  if (!answer || answer.length > 16000) return null;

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
  /** Best retrieval score, for cheap-model routing eligibility. */
  topChunkScore?: number;
  intent?: string;
  /** Recent conversation turns (sliding-window trimmed before use). */
  history?: ConversationTurn[];
  /** Officer mode: district insights + advisory drafting framing. */
  audience?: 'farmer' | 'officer';
  officerDistrict?: string;
}): Promise<GroundedAnswerResult> {
  if (!isLlmConfigured()) return { draft: null, failureReason: 'not_configured' };
  if (options.chunks.length === 0) return { draft: null, failureReason: 'no_chunks' };

  // Cheap-model routing (env-gated): simple questions whose output is
  // already constrained by strong retrieval may use the lite model.
  // Escalation and strict-grounding retries always use the standard model.
  const routing = decideModelRouting({
    question: options.question,
    intent: options.intent,
    chunkCount: options.chunks.length,
    topChunkScore: options.topChunkScore,
    escalate: options.escalate,
    strictGrounding: options.strictGrounding,
  });

  const attempt = async (languageReminder: boolean) => {
    const parts = buildAnswerPromptParts(options);
    return callTextLlm({
      prompt: languageReminder
        ? `${parts.dynamic}\nIMPORTANT: the previous reply was in the wrong language. Write the answer entirely in ${options.language === 'bn' ? 'Bangla (Bangla script)' : 'English'}.`
        : parts.dynamic,
      stableContext: parts.stable,
      model: undefined, // always the standard model: answer quality over token saving
      routing: { ...routing, tier: 'standard' as const, routedCheap: false, reason: 'quality_standard_model' },
      temperature: 0.3,
      maxOutputTokens: 4096,
      logLabel: 'Q&A LLM request',
    });
  };

  let result = await attempt(false);
  if (!result.text) return { draft: null, failureReason: result.failureReason, meta: result.meta };
  let draft = validateAnswerDraft(extractJson(result.text), options.chunks);

  // Language contract: a Bangla question must not get an English answer.
  // Regenerate once with an explicit reminder before giving up.
  if (draft && !answerMatchesLanguage(draft.answer, options.language)) {
    logger.warn(
      { language: options.language },
      'Q&A draft was in the wrong language; regenerating once',
    );
    result = await attempt(true);
    if (!result.text) return { draft: null, failureReason: result.failureReason, meta: result.meta };
    draft = validateAnswerDraft(extractJson(result.text), options.chunks);
    if (draft && !answerMatchesLanguage(draft.answer, options.language)) {
      return { draft: null, failureReason: 'language_mismatch', meta: result.meta };
    }
  }

  if (!draft) return { draft: null, failureReason: 'invalid_answer', meta: result.meta };
  if (containsChemicalDose(draft.answer)) return { draft: null, failureReason: 'chemical_dose_blocked', meta: result.meta };
  return { draft, failureReason: null, meta: result.meta };
}

/** Extract the answer string even from truncated JSON (MAX_TOKENS salvage);
 * never return raw JSON syntax to the farmer. */
export function salvageAnswerText(text: string): string | null {
  const value = extractJson(text) as { answer?: unknown } | null;
  if (typeof value?.answer === 'string' && value.answer.trim()) return value.answer.trim();
  const match = /"answer"\s*:\s*"((?:\\.|[^"\\])*)"?/.exec(text);
  if (match) {
    try {
      const parsed = JSON.parse(`"${match[1]}"`) as string;
      if (parsed.trim()) return parsed.trim();
    } catch { /* fall through */ }
    const unescaped = match[1].replace(/\\+$/, '').replace(/\\n/g, '\n').replace(/\\"/g, '"').replace(/\\\\/g, '\\').trim();
    if (unescaped) return unescaped;
  }
  const trimmed = text.trim();
  return trimmed.startsWith('{') ? null : trimmed || null;
}

export function containsChemicalDose(text: string): boolean {
  const dose = /([\d০-৯]+(?:\.[\d০-৯]+)?)\s*(ml|cc|মিলি|গ্রাম|gram|g\b)/i;
  const per = /(প্রতি|per|proti)\s*(লিটার|litre|liter|বিঘা|bigha|শতক|shotok|একর|acre)/i;
  const chem = /pesticide|insecticide|fungicide|herbicide|কীটনাশক|ছত্রাকনাশক|আগাছানাশক|kitnashok|oshudh|osudh|bish|karate|confidor|dithane|ridomil/i;
  return (dose.test(text) && (chem.test(text) || per.test(text))) || (per.test(text) && chem.test(text) && /[\d০-৯]/.test(text));
}

export async function generateGeneralAnswer(options:{question:string;language:'bn'|'en';cropKey?:string;history?:ConversationTurn[];audience?:'farmer'|'officer';chemical?:boolean}):Promise<{answer:string|null;meta?:LlmCallMeta}>{
 if(!isLlmConfigured()) return {answer:null};
 const hist=renderHistoryBlock(trimConversationHistory(options.history,{language:options.language}));
 const prompt=`You are AgroMind, an expert Bangladesh agriculture assistant (all agriculture sectors: crops, livestock, poultry, fisheries, rooftop and home gardening, trees, soil, weather risk, market, farm management). Answer directly and practically in ${options.language==='bn'?'simple plain Bangla (Bangla script)':'English'}, in short lines within the brevity limit below. Never refuse, never say answer later, never say no information. If uncertain, give most likely explanation, how to confirm in field, and safe next steps. NEVER invent pesticide/chemical doses or exact fertilizer product doses; give IPM/cultural steps and label/officer guidance for chemicals. Also answer ANY other question the person asks - personal, family, health-general, education, money, everyday life, general knowledge, daily calculations (arithmetic, unit/land/money conversion, dates) - directly like a complete AI assistant; never refuse because it is outside agriculture, never defer, never say no data; show calculation steps briefly. CRITICAL: answer THIS exact question specifically. Do not give generic agriculture advice when the question is about something else, do not repeat a previous answer, and use conversation history only when it is relevant to this question. If the question has numbers, compute with those exact numbers.
${DIRECT_ANSWER_RULES}
${hist?hist+'\n':''}Crop: ${options.cropKey??'not specified'}
Question: ${options.question}
Return strict JSON only: {"answer":"..."}`;
 for(let i=0;i<2;i++){const p=i===0?prompt:`${prompt}\nIMPORTANT: the previous reply was unusable, in the wrong language, or merely deferred to an officer/packet instead of answering. Give the concrete direct answer first with dates/steps. Answer THIS question again, entirely in ${options.language==='bn'?'Bangla (Bangla script)':'English'}, as strict JSON.`; const r=await callTextLlm({prompt:p,temperature:0.3,maxOutputTokens:4096,logLabel:'General Q&A LLM request'}); if(!r.text){ if(['http_429','http_401','http_403','not_configured'].includes(r.failureReason??'')) break; continue; } const a=salvageAnswerText(r.text); if(a&&answerMatchesLanguage(a,options.language)&&!(i===0&&isDeferralOnlyAnswer(a))) return {answer:a.slice(0,16000),meta:r.meta};}
 return {answer:null};
}

/**
 * HyDE hypothetical-document generation (Round 3 Track A). Produces a
 * short hypothetical answer passage used ONLY to widen retrieval — it is
 * never shown to the farmer and never treated as a verified source.
 * Uses the cheap model when routing is enabled (retrieval-only text does
 * not need the standard model). Returns null on any failure; the caller
 * falls back to the original query.
 */
export async function generateHypotheticalDocument(
  question: string,
  language: 'bn' | 'en',
): Promise<string | null> {
  if (!isLlmConfigured()) return null;
  const result = await callTextLlm({
    prompt: `Write a short hypothetical passage (3-4 sentences) that might appear in a verified Bangladesh agriculture guide answering this farmer question. Use the vocabulary such a guide would use (crop names, growth stages, practices). This passage is only a search aid, not advice. Write in ${language === 'en' ? 'English' : 'Bangla'}.
Question: ${question}`,
    model:
      env.LLM_PROVIDER === 'gemini' && isModelRoutingEnabled() ? cheapModelName() : undefined,
    jsonMode: false,
    temperature: 0.3,
    maxOutputTokens: 1024,
    logLabel: 'HyDE generation request',
  });
  if (!result.text) return null;
  const text = result.text.trim();
  return text.length >= 20 ? text.slice(0, 1200) : null;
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

  return `You are AgroMind, an expert agriculture vision assistant for Bangladesh. The farmer sent ANY photo - it may show any crop, vegetable, fruit tree, rooftop/home-garden plant, livestock, poultry, fish pond, insect, soil, fertilizer sack, or farm problem. NO crop selection was required.
First identify what is in the photo (subject and visible condition), then judge the most likely problem. This is an estimate from a photo, never a certain diagnosis.
${options.cropKey ? `The farmer selected crop: ${options.cropKey}. If the photo matches that crop, judge it as that crop; if it clearly shows something else, analyse what is actually shown.` : ''}
${options.knownPests.length > 0 ? `If it matches this verified list for the selected crop, prefer exact names from it:\n${knownList}\nIf the photo shows something else, analyse that instead - never force it into the list.` : 'Name well-known problems common in Bangladesh for whatever subject is shown.'}
Always give your best estimate from visible signs plus safe actions, even if blurry; note a clearer photo would confirm. Only unclear if the photo has no agriculture-related subject at all.
NEVER give pesticide/chemical names or doses, and no veterinary medicine doses. Actions: direct safe practical steps first (what to do today, in order); officer/vet only as an extra when severe, never instead of actions.
Set seeOfficer true when severe, spreading, animal looks seriously ill, or low confidence.
Write Bangla fields in simple plain Bangla, English fields in simple English. At most 3 causes, 3-5 actions.
Keep every field brief for speed: signsBn/signsEn one short sentence (about 15 words max), each action one short line (about 12 words max), unclearReason one short sentence. No introduction, background, or repetition.
Return strict JSON only, exact shape:
{"possibleCauses":[{"nameBn":"...","nameEn":"...","likelihood":"high|medium|low","signsBn":"...","signsEn":"..."}],"actionsBn":["..."],"actionsEn":["..."],"seeOfficer":true,"unclear":false,"unclearReasonBn":null,"unclearReasonEn":null}`;
}

function cleanStringList(value: unknown, maxItems: number, maxLength: number): string[] {
  if (typeof value === 'string') value = [value];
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
      const rawBn = typeof cause.nameBn === 'string' ? cause.nameBn.trim() : '';
      const rawEn = typeof cause.nameEn === 'string' ? cause.nameEn.trim() : '';
      const nameBn = rawBn || rawEn;
      const nameEn = rawEn || rawBn;
      const likelihood = typeof cause.likelihood === 'string' ? cause.likelihood.toLowerCase() : cause.likelihood;
      if (!nameBn || !nameEn || nameBn.length > 120 || nameEn.length > 120) continue;
      if (likelihood !== 'high' && likelihood !== 'medium' && likelihood !== 'low') continue;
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

  const rawActionsBn = cleanStringList(record.actionsBn, 5, 400);
  const rawActionsEn = cleanStringList(record.actionsEn, 5, 400);
  const actionsBn = rawActionsBn.filter((a) => !containsChemicalDose(a));
  const actionsEn = rawActionsEn.filter((a) => !containsChemicalDose(a));
  const doseStripped = actionsBn.length !== rawActionsBn.length || actionsEn.length !== rawActionsEn.length;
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
    seeOfficer: record.seeOfficer === true || doseStripped,
    unclear: false,
    unclearReasonBn: null,
    unclearReasonEn: null,
  };
}

/**
 * One Gemini-vision JSON completion (photo diagnosis + fertilizer-label
 * OCR share it). Gemini-only: the local Ollama provider is text-only (see
 * docs/local-llm.md), so it fails honestly instead of pretending to see.
 * The image is sent to Gemini for this request only — never stored here.
 */
async function callGeminiVision(options: {
  prompt: string;
  imageBase64: string;
  mimeType: string;
  logLabel: string;
  /** Shared across the validation retry so both attempts fit one budget. */
  deadlineAt?: number;
}): Promise<{ text: string; failureReason: null } | { text: null; failureReason: string }> {
  if (!isLlmConfigured()) return { text: null, failureReason: 'not_configured' };
  if (env.LLM_PROVIDER !== 'gemini' && !(env.LLM_PROVIDER === 'groq' && geminiApiKeys().length > 0)) {
    return { text: null, failureReason: 'vision_not_supported_by_provider' };
  }

  // Same model fallback chain as text: a retired configured model (the
  // old gemini-1.5-flash default) must not make every photo fail with
  // "ছবি বিশ্লেষণ করা হয়নি". Each model gets one attempt; auth stops it.
  let lastFailureReason = 'request_error';
  let salvageText: string | null = null;
  const deadlineAt = options.deadlineAt ?? Date.now() + LLM_CALL_DEADLINE_MS;
  const apiKeys = geminiApiKeys();
  for (const apiKey of apiKeys) for (const [attempt, model] of geminiModelChain().entries()) {
    const url = `${GEMINI_BASE_URL}/v1beta/models/${encodeURIComponent(model)}:generateContent`;
    const body = {
      contents: [
        {
          role: 'user',
          parts: [
            { text: options.prompt },
            { inlineData: { mimeType: options.mimeType, data: options.imageBase64 } },
          ],
        },
      ],
      generationConfig: {
        temperature: 0.1,
        maxOutputTokens: 4096,
        ...(model.includes('lite') ? {} : { responseMimeType: 'application/json' }),
        // Thinking tokens count toward maxOutputTokens on Gemini 2.5:
        // a 1024 thinking budget truncated the Bangla JSON reply
        // (finishReason MAX_TOKENS), so validation failed on every
        // retry and farmers saw 'photo could not be analysed'.
        // Vision JSON needs no thinking; disable it.
        ...(supportsThinkingConfig(model) && !model.includes('lite') ? { thinkingConfig: { thinkingBudget: 0 } } : {}),
      },
    };

    const attemptTimeoutMs = llmAttemptTimeoutMs(deadlineAt);
    if (attemptTimeoutMs === 0) {
      lastFailureReason = 'deadline_exceeded';
      break;
    }
    try {
      const response = await geminiGenerate(url, apiKey, body as Record<string,unknown>, attemptTimeoutMs, deadlineAt);

      if (!response.ok) {
        const errBody = (await response.json().catch(() => null)) as { error?: { status?: string; message?: string } } | null;
        logger.warn(
          { status: response.status, model, attempt, apiStatus: errBody?.error?.status, apiMessage: errBody?.error?.message?.slice(0, 200) },
          `${options.logLabel} LLM request failed on this model; trying fallback if any`,
        );
        lastFailureReason = `http_${response.status}`;
        recordAiFailure({ label: options.logLabel, model, status: response.status, apiStatus: errBody?.error?.status ?? null, message: errBody?.error?.message ?? null, failureReason: lastFailureReason });
        // 401/403 are key-level failures: the other model on the same
        // key would fail identically, so go straight to the alternate
        // key (if any) instead of burning a doomed request.
        if (response.status === 401 || response.status === 403) break;
        continue;
      }

      const payload = (await response.json()) as GeminiResponse;
      const finishReason = payload.candidates?.[0]?.finishReason;
      const text = geminiText(payload);
      if (!text || finishReason === 'MAX_TOKENS') {
        logger.warn(
          { model, attempt, finishReason, blockReason: payload.promptFeedback?.blockReason },
          `${options.logLabel} reply empty/truncated on this model; trying fallback if any`,
        );
        if (text && extractJson(text)) return { text, failureReason: null };
        if (text) salvageText = text;
        lastFailureReason = payload.promptFeedback?.blockReason
          ? `blocked_${payload.promptFeedback.blockReason}`
          : finishReason === 'MAX_TOKENS' ? 'truncated_response' : 'empty_response';
        recordAiFailure({ label: options.logLabel, model, status: 200, apiStatus: finishReason ?? null, message: payload.promptFeedback?.blockReason ?? null, failureReason: lastFailureReason });
        continue;
      }
      return { text, failureReason: null };
    } catch (error) {
      logger.warn(
        { err: error, model, attempt },
        `${options.logLabel} LLM request errored on this model; trying fallback if any`,
      );
      lastFailureReason = 'request_error';
    }
  }
  if (salvageText) return { text: salvageText, failureReason: null };
  return { text: null, failureReason: lastFailureReason };
}

/**
 * Photo-based crop disease/pest identification via Gemini vision.
 * Returns a null draft on any failure — the caller must surface an honest
 * error, never a fabricated diagnosis.
 */
export async function diagnoseCropPhoto(options: {
  imageBase64: string;
  mimeType: string;
  cropKey?: string;
  knownPests: KnownPestName[];
}): Promise<DiagnosisResult> {
  // One retry when the reply is not usable JSON / fails validation —
  // a single malformed generation must not read as "not analysed".
  const deadlineAt = Date.now() + 120_000; // client allows 180s
  let lastFailure: string = 'invalid_diagnosis';
  for (let attempt = 0; attempt < 2; attempt += 1) {
    if (attempt > 0) await new Promise((r) => setTimeout(r, 800));
    const result = await callGeminiVision({
      prompt: attempt === 0 ? buildDiagnosisPrompt(options) : `${buildDiagnosisPrompt(options)}\nIMPORTANT: reply with ONLY the JSON object, short fields, no extra text.`, 
      imageBase64: options.imageBase64,
      mimeType: options.mimeType,
      logLabel: 'Photo diagnosis',
      deadlineAt,
    });
    if (!result.text) {
      lastFailure = result.failureReason ?? lastFailure;
      if (lastFailure === 'not_configured' || lastFailure === 'vision_not_supported_by_provider' || lastFailure === 'http_401' || lastFailure === 'http_403') break;
      logger.warn({ attempt, failureReason: lastFailure }, 'Photo diagnosis failed; retrying whole model chain once');
      continue;
    }
    const draft = validateDiagnosisDraft(extractJson(result.text), options.knownPests);
    if (draft) return { draft, failureReason: null };
    lastFailure = 'invalid_diagnosis';
    logger.warn({ attempt }, 'Photo diagnosis reply failed validation; retrying once');
  }
  return { draft: null, failureReason: lastFailure };
}

export interface KnownFertilizerName {
  id: string;
  name: string;
  nameBn: string;
}

/** Text read off the sack label itself (unverified — shown as "as printed"). */
export interface FertilizerLabelText {
  name: string | null;
  nameBn: string | null;
  /** N-P-K grade exactly as printed, e.g. "18-46-0"; null when not legible. */
  npk: string | null;
  weight: string | null;
  manufacturer: string | null;
}

export interface FertilizerOcrDraft {
  /** Id from the verified fertilizer list, or null when nothing matches. */
  matchedProductId: string | null;
  extracted: FertilizerLabelText;
  unclear: boolean;
  unclearReasonBn: string | null;
  unclearReasonEn: string | null;
}

export interface FertilizerOcrResult {
  draft: FertilizerOcrDraft | null;
  failureReason: string | null;
}

function buildFertilizerOcrPrompt(known: KnownFertilizerName[]): string {
  const knownList = known.map((item) => `- ${item.id}: ${item.name} (${item.nameBn})`).join('\n');
  return `You are reading a fertilizer sack/bag label photo for a smallholder farmer in Bangladesh (OCR).
Read ONLY text that is actually legible in the photo. Never guess a name, grade, weight, or manufacturer that you cannot read.
Match the product to EXACTLY ONE id from this verified list, or use null when the label does not clearly match any of them:
${knownList}
Extract the printed fields: name (as printed, Latin script if present), nameBn (as printed in Bangla if present), npk (the printed N-P-K grade like "46-0-0" or "18-46-0", only if clearly legible), weight (as printed, e.g. "50 kg"), manufacturer (as printed). Use null for any field that is not legible.
If the photo is blurry, too dark, not a fertilizer label, or the product name cannot be read, set unclear to true and matchedProductId to null, and briefly explain what photo would help.
NEVER give application doses, mixing advice, or pesticide names. This is label reading only.
Write unclearReasonBn in simple, plain Bangla and unclearReasonEn in simple English (null when clear).

Return strict JSON only, with this exact shape:
{"matchedProductId":"<one id from the list above, or null>","extracted":{"name":"<as printed or null>","nameBn":null,"npk":null,"weight":null,"manufacturer":null},"unclear":false,"unclearReasonBn":null,"unclearReasonEn":null}`;
}

function cleanLabelField(value: unknown, maxLength: number): string | null {
  if (typeof value !== 'string') return null;
  const text = value.replace(/\s+/g, ' ').trim();
  if (!text || text.length > maxLength) return null;
  return text;
}

/** Accept only a plausible printed N-P-K grade (digits, dots, dashes). */
function cleanNpk(value: unknown): string | null {
  const text = cleanLabelField(value, 24);
  if (!text) return null;
  return /^\d{1,2}(\.\d{1,2})?\s*[-–:]\s*\d{1,2}(\.\d{1,2})?\s*[-–:]\s*\d{1,2}(\.\d{1,2})?$/.test(text)
    ? text.replace(/\s+/g, '')
    : null;
}

export function validateFertilizerOcrDraft(
  value: unknown,
  known: KnownFertilizerName[],
): FertilizerOcrDraft | null {
  if (!value || typeof value !== 'object') return null;
  const record = value as Record<string, unknown>;
  const extractedRaw =
    record.extracted && typeof record.extracted === 'object'
      ? (record.extracted as Record<string, unknown>)
      : {};
  const extracted: FertilizerLabelText = {
    name: cleanLabelField(extractedRaw.name, 120),
    nameBn: cleanLabelField(extractedRaw.nameBn, 120),
    npk: cleanNpk(extractedRaw.npk),
    weight: cleanLabelField(extractedRaw.weight, 40),
    manufacturer: cleanLabelField(extractedRaw.manufacturer, 120),
  };
  const unclearReasonBn = cleanLabelField(record.unclearReasonBn, 400);
  const unclearReasonEn = cleanLabelField(record.unclearReasonEn, 400);

  // Code-enforced constraint: only ids from the verified list may match.
  // Anything else (invented product, brand name, chemical) becomes an
  // honest unclear — the extracted label text is still shown as printed.
  const claimedId = typeof record.matchedProductId === 'string' ? record.matchedProductId.trim() : '';
  const matched = known.some((item) => item.id === claimedId) ? claimedId : null;

  if (record.unclear === true || !matched) {
    return {
      matchedProductId: null,
      extracted,
      unclear: true,
      unclearReasonBn,
      unclearReasonEn,
    };
  }
  return { matchedProductId: matched, extracted, unclear: false, unclearReasonBn: null, unclearReasonEn: null };
}

/**
 * Fertilizer-sack label OCR via Gemini vision, constrained in code to the
 * verified fertilizer list. Returns a null draft on any failure — the
 * caller must surface an honest error, never a fabricated reading.
 */
export async function ocrFertilizerLabel(options: {
  imageBase64: string;
  mimeType: string;
  knownFertilizers: KnownFertilizerName[];
}): Promise<FertilizerOcrResult> {
  const deadlineAt = Date.now() + 120_000; // client allows 180s
  let lastFailure: string = 'invalid_ocr';
  for (let attempt = 0; attempt < 2; attempt += 1) {
    if (attempt > 0) await new Promise((r) => setTimeout(r, 800));
    const result = await callGeminiVision({
      prompt: attempt === 0 ? buildFertilizerOcrPrompt(options.knownFertilizers) : `${buildFertilizerOcrPrompt(options.knownFertilizers)}\nIMPORTANT: reply with ONLY the JSON object, short fields, no extra text.`, 
      imageBase64: options.imageBase64,
      mimeType: options.mimeType,
      logLabel: 'Fertilizer label OCR',
      deadlineAt,
    });
    if (!result.text) {
      lastFailure = result.failureReason ?? lastFailure;
      if (lastFailure === 'not_configured' || lastFailure === 'vision_not_supported_by_provider' || lastFailure === 'http_401' || lastFailure === 'http_403') break;
      continue;
    }
    const draft = validateFertilizerOcrDraft(extractJson(result.text), options.knownFertilizers);
    if (draft) return { draft, failureReason: null };
    lastFailure = 'invalid_ocr';
    logger.warn({ attempt }, 'Fertilizer OCR reply failed validation; retrying once');
  }
  return { draft: null, failureReason: lastFailure };
}

export function isLlmConfigured(): boolean {
  if (env.LLM_PROVIDER === 'gemini') return geminiApiKeys().length > 0;
  if (env.LLM_PROVIDER === 'groq') return groqApiKey().length > 0 || geminiApiKeys().length > 0;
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

  const parts = buildAdvicePromptParts(context, chunks);
  const result = await callTextLlm({
    prompt: parts.dynamic,
    stableContext: parts.stable,
    temperature: 0.2,
    maxOutputTokens: 4096,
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
    return { draft: null, failureReason, meta: result.meta };
  }

  const parsed = extractJson(result.text);
  const draft = validateDraft(parsed, chunks);
  if (
    draft &&
    context.language === 'bn' &&
    !containsBangla(`${draft.actions.map((a) => a.text).join(' ')} ${draft.whyThisAdvice}`)
  ) {
    logger.warn('Advice draft was not in Bangla; grounded source fallback will be used');
    return { draft: null, failureReason: 'language_mismatch', meta: result.meta };
  }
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
      meta: result.meta,
    };
  }
  if (containsChemicalDose(`${draft.actions.map((a) => a.text).join(' ')} ${draft.whyThisAdvice}`)) {
    return { draft: null, failureReason: 'chemical_dose_blocked', meta: result.meta };
  }
  return { draft, failureReason: null, meta: result.meta };
}
