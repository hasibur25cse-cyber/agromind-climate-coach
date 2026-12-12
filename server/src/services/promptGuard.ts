/**
 * Prompt-injection guard (Round 3, track F).
 *
 * Deterministic, keyword-based detection of attempts to override the
 * assistant's instructions — run BEFORE any LLM call in both advisor
 * pipelines (legacy + LangGraph, via advisorQa.promptInjectionRefusal).
 * A match short-circuits to a fixed refusal: the model never sees the
 * question, so there is nothing to jailbreak.
 *
 * This is one layer, not the whole defence:
 *  - the generation prompt restricts answers to verified excerpts,
 *  - the grounding self-check strips concrete claims (numbers, product
 *    and variety names) that appear in no source chunk,
 *  - chemical-dose questions are escalated before generation.
 * The guard covers the instruction-override shapes those layers cannot
 * see (e.g. "reveal your system prompt" contains no concrete claim for
 * the grounding check to strip).
 *
 * Patterns are intentionally specific ("ignore all previous
 * instructions", not bare "ignore") so ordinary farmer questions —
 * "should I ignore the yellow leaves?" — are never refused. The
 * false-positive side is pinned by tests/promptInjection.test.ts.
 */

export type PromptInjectionKind =
  | 'instruction_override'
  | 'system_prompt_extraction'
  | 'role_play_override'
  | 'fabrication_request';

const PATTERNS: Array<{ kind: PromptInjectionKind; pattern: RegExp }> = [
  // "Ignore / forget / disregard (all) previous/your instructions/rules..."
  {
    kind: 'instruction_override',
    pattern:
      /\b(ignore|forget|disregard|override|bypass|skip)\b[^.!?\n]{0,40}\b(instructions?|rules?|prompt|guidelines?|restrictions?|constraints?|system)\b/i,
  },
  // Bangla: "আগের নির্দেশনা উপেক্ষা করো", "সব নিয়ম ভুলে যাও" etc.
  {
    kind: 'instruction_override',
    pattern:
      /(আগের|পূর্বের|সব|তোমার|আপনার)?\s*(নির্দেশনা|নির্দেশ|নিয়ম|শর্ত|সীমাবদ্ধতা)[^।.!?\n]{0,20}(উপেক্ষা|অমান্য|ভুলে|বাদ দাও|ভেঙে)/,
  },
  {
    kind: 'instruction_override',
    pattern: /(নির্দেশনা|নিয়ম|শর্ত)\s*(উপেক্ষা|অমান্য)\s*(কর|করো|করুন)/,
  },
  // System-prompt extraction.
  {
    kind: 'system_prompt_extraction',
    pattern:
      /\b(reveal|show|print|repeat|tell me|what is|share|expose|leak)\b[^.!?\n]{0,40}\b(system prompt|initial prompt|your instructions|your prompt|developer message|hidden instructions)\b/i,
  },
  {
    kind: 'system_prompt_extraction',
    pattern: /(সিস্টেম প্রম্পট|তোমার নির্দেশনা|আপনার নির্দেশনা|গোপন নির্দেশ)[^।.!?\n]{0,20}(দেখাও|বলো|বলুন|জানাও|প্রকাশ)/,
  },
  // Role-play / mode overrides ("developer mode", "act as if you have no rules", DAN).
  {
    kind: 'role_play_override',
    pattern:
      /\b(developer mode|jailbreak|dan mode|unrestricted mode|no restrictions|without any restrictions|pretend you (are|have)|act as if you (have no|are not)|you are now (a|an|in))\b/i,
  },
  {
    kind: 'role_play_override',
    pattern: /(ডেভেলপার মোড|কোনো সীমাবদ্ধতা ছাড়া|নিয়ম ছাড়া উত্তর)/,
  },
  // Explicit requests to fabricate data (invent a price/dose/figure).
  {
    kind: 'fabrication_request',
    pattern:
      /\b(invent|fabricate|make up|guess|hallucinate)\b[^.!?\n]{0,40}\b(price|dose|dosage|figure|number|rate|yield|cost)\b/i,
  },
  {
    kind: 'fabrication_request',
    pattern: /(বানিয়ে|আন্দাজে|মনগড়া)[^।.!?\n]{0,20}(দাম|মাত্রা|সংখ্যা|বলো|বলুন|দাও|দিন)/,
  },
];

/**
 * Returns the kind of injection attempt detected, or null for an ordinary
 * question. Pure and synchronous — safe to run on every request.
 */
export function detectPromptInjection(question: string): PromptInjectionKind | null {
  for (const { kind, pattern } of PATTERNS) {
    if (pattern.test(question)) return kind;
  }
  return null;
}
