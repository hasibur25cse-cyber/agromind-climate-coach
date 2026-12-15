import { env } from '../config/env.js';
import { logger } from '../config/logger.js';

/**
 * Round 3 Track A — token optimization primitives.
 *
 * Everything here is env-gated with safe defaults: with zero new env vars
 * the advisor behaves exactly as before this track.
 *  - Cheap-model routing only runs when LLM_MODEL_ROUTING=1.
 *  - History trimming only runs when the client actually sends history
 *    (it never did before; the field is additive and optional).
 *
 * Honesty rules:
 *  - Token counts are ESTIMATES (chars/4 heuristic, Bangla-aware floor),
 *    labelled as such wherever they surface. They are never presented as
 *    provider-billed usage.
 *  - The history "summary" is a deterministic placeholder that says older
 *    turns were omitted. It is NOT an AI summary and is labelled so.
 */

/** Rough token estimate. ~4 chars/token for English; Bangla script tends
 *  to tokenise denser, so non-ASCII chars count ~2 chars/token. Estimate
 *  only — used for budgeting/logging, never billing claims. */
export function estimateTokens(text: string): number {
  if (!text) return 0;
  let ascii = 0;
  let nonAscii = 0;
  for (const ch of text) {
    if (ch.charCodeAt(0) < 128) ascii += 1;
    else nonAscii += 1;
  }
  return Math.ceil(ascii / 4 + nonAscii / 2);
}

/* ------------------------------------------------------------------ */
/* Cheap-model routing                                                 */
/* ------------------------------------------------------------------ */

export type RoutingTier = 'cheap' | 'standard';

export interface ModelRoutingDecision {
  tier: RoutingTier;
  /** Model that will actually be called. */
  model: string;
  /** Machine-readable reason, safe for audit logs / response metadata. */
  reason: string;
  /** True only when routing is enabled AND a cheaper model was chosen. */
  routedCheap: boolean;
}

const GREETING_PATTERN =
  /^(hi|hello|hey|assalamu alaikum|salam|good (morning|afternoon|evening)|ধন্যবাদ|আসসালামু আলাইকুম|সালাম|হ্যালো|কেমন আছেন|কেমন আছো)[\s!.?।]*$/i;

const FAQ_PATTERN =
  /^(what is|who are you|how (do|does|can) (i|you|this)|help|তুমি কে|আপনি কে|এটা কী|এটা কি|সাহায্য)/i;

export function isGreetingOrFaq(question: string): boolean {
  const trimmed = question.trim();
  return GREETING_PATTERN.test(trimmed) || FAQ_PATTERN.test(trimmed);
}

export function isModelRoutingEnabled(envLike: NodeJS.ProcessEnv = process.env): boolean {
  return (envLike.LLM_MODEL_ROUTING ?? env.LLM_MODEL_ROUTING) === '1';
}

export const DEFAULT_CHEAP_GEMINI_MODEL = 'gemini-3.5-flash-lite';
export const DEFAULT_STANDARD_GEMINI_MODEL = 'gemini-3.8-flash';

/** Mirror of RETIRED_GEMINI_MODEL in services/llm.ts (which imports this
 * file, so the regex cannot be imported from there). 2.0/2.5 flash models
 * 404 for new users (verified live 2026-12-15); a stale env value naming
 * one must resolve to the current model, never be called. */
const RETIRED_GEMINI_MODEL =
  /^gemini-(1\.0|1\.5)(-|$)|^gemini-(2\.0|2\.5)-flash(-lite)?(-|$)|^gemini-pro(-vision)?$/;

export function cheapModelName(envLike: NodeJS.ProcessEnv = process.env): string {
  const configured = (envLike.LLM_CHEAP_MODEL ?? env.LLM_CHEAP_MODEL ?? '').trim();
  return configured && !RETIRED_GEMINI_MODEL.test(configured.toLowerCase())
    ? configured
    : DEFAULT_CHEAP_GEMINI_MODEL;
}

/**
 * Decide which model tier answers a grounded Q&A generation.
 *
 * Safety boundary (must not degrade grounded answers): the cheap tier is
 * chosen ONLY when retrieval already constrains the output — i.e. verified
 * chunks exist and the top chunk is a strong match — and never for
 * chemical-dose escalation, strict-grounding regeneration (the self-check
 * retry always uses the standard model), or long/complex questions.
 * The grounding self-check runs unchanged on either tier.
 */
export function decideModelRouting(options: {
  question: string;
  intent?: string;
  chunkCount: number;
  /** Best retrieval score (keyword scale; >=4 is a substantial match). */
  topChunkScore?: number;
  escalate?: boolean;
  strictGrounding?: boolean;
  envLike?: NodeJS.ProcessEnv;
  standardModel?: string;
}): ModelRoutingDecision {
  const configuredStandard = (options.standardModel ?? env.LLM_MODEL).trim();
  const standardModel =
    configuredStandard && !RETIRED_GEMINI_MODEL.test(configuredStandard.toLowerCase())
      ? configuredStandard
      : DEFAULT_STANDARD_GEMINI_MODEL;
  const standard = (reason: string): ModelRoutingDecision => ({
    tier: 'standard',
    model: standardModel,
    reason,
    routedCheap: false,
  });

  if (!isModelRoutingEnabled(options.envLike)) return standard('routing_disabled');
  if (env.LLM_PROVIDER !== 'gemini') return standard('provider_not_gemini');
  if (options.escalate) return standard('chemical_dose_escalation');
  if (options.strictGrounding) return standard('strict_grounding_retry');
  if (options.chunkCount === 0) return standard('no_retrieval_constraint');

  const question = options.question.trim();
  const simpleIntent = isGreetingOrFaq(question);
  const shortQuestion = question.length <= 80;
  const strongRetrieval = (options.topChunkScore ?? 0) >= 4;

  if (!simpleIntent && !shortQuestion) return standard('complex_question');
  if (!strongRetrieval && !simpleIntent) return standard('weak_retrieval_match');

  const decision: ModelRoutingDecision = {
    tier: 'cheap',
    model: cheapModelName(options.envLike),
    reason: simpleIntent ? 'greeting_or_faq' : 'short_question_strong_retrieval',
    routedCheap: true,
  };
  logger.info(
    { tier: decision.tier, model: decision.model, reason: decision.reason },
    'Cheap-model routing selected the lite model for a simple grounded answer',
  );
  return decision;
}

/* ------------------------------------------------------------------ */
/* Sliding-window conversation history trimming                        */
/* ------------------------------------------------------------------ */

export interface ConversationTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface TrimmedHistory {
  /** Turns kept verbatim (most recent last). */
  turns: ConversationTurn[];
  /** Honestly-labelled placeholder for omitted older turns, or null. */
  omittedPlaceholder: string | null;
  omittedTurns: number;
  /** Estimated tokens of the kept turns (+placeholder). Estimate only. */
  estimatedTokens: number;
  /** Estimated tokens the full history would have cost. Estimate only. */
  originalEstimatedTokens: number;
}

export function historyWindowTurns(envLike: NodeJS.ProcessEnv = process.env): number {
  const raw = Number(envLike.ADVISOR_HISTORY_TURNS ?? env.ADVISOR_HISTORY_TURNS);
  if (!Number.isFinite(raw) || raw <= 0) return 6;
  return Math.min(Math.floor(raw), 20);
}

/**
 * Keep the last N turns; older turns are replaced by ONE placeholder line
 * that openly states they were omitted (not summarised). The placeholder
 * is context for the model, never a verified source, and the grounding
 * self-check still verifies claims against retrieved chunks only.
 */
export function trimConversationHistory(
  history: ConversationTurn[] | undefined,
  options: { maxTurns?: number; language?: 'bn' | 'en' } = {},
): TrimmedHistory {
  const turns = (history ?? []).filter(
    (turn) => turn && typeof turn.content === 'string' && turn.content.trim().length > 0,
  );
  const maxTurns = options.maxTurns ?? historyWindowTurns();
  const originalEstimatedTokens = turns.reduce(
    (sum, turn) => sum + estimateTokens(turn.content),
    0,
  );

  if (turns.length <= maxTurns) {
    return {
      turns,
      omittedPlaceholder: null,
      omittedTurns: 0,
      estimatedTokens: originalEstimatedTokens,
      originalEstimatedTokens,
    };
  }

  const omitted = turns.slice(0, turns.length - maxTurns);
  const kept = turns.slice(turns.length - maxTurns);
  const omittedTokens = omitted.reduce((sum, turn) => sum + estimateTokens(turn.content), 0);
  const omittedPlaceholder =
    options.language === 'en'
      ? `[${omitted.length} earlier conversation turn(s) omitted to save tokens (~${omittedTokens} estimated tokens). This is a placeholder, not an AI summary — do not treat it as verified information.]`
      : `[টোকেন বাঁচাতে আগের ${omitted.length}টি কথোপকথনের ধাপ বাদ দেওয়া হয়েছে (আনুমানিক ~${omittedTokens} টোকেন)। এটি একটি প্লেসহোল্ডার, AI-সারসংক্ষেপ নয় — এটিকে যাচাইকৃত তথ্য হিসেবে ধরবেন না।]`;

  return {
    turns: kept,
    omittedPlaceholder,
    omittedTurns: omitted.length,
    estimatedTokens:
      kept.reduce((sum, turn) => sum + estimateTokens(turn.content), 0) +
      estimateTokens(omittedPlaceholder),
    originalEstimatedTokens,
  };
}

/** Render trimmed history as a prompt block, or '' when there is none. */
export function renderHistoryBlock(trimmed: TrimmedHistory): string {
  if (trimmed.turns.length === 0 && !trimmed.omittedPlaceholder) return '';
  const lines: string[] = [];
  if (trimmed.omittedPlaceholder) lines.push(trimmed.omittedPlaceholder);
  for (const turn of trimmed.turns) {
    lines.push(`${turn.role === 'user' ? 'Farmer' : 'Assistant'}: ${turn.content.trim()}`);
  }
  return [
    'Recent conversation (context only — NOT a verified source; ground every claim in the excerpts below):',
    ...lines,
  ].join('\n');
}
