/**
 * PII / secret redaction for structured logs (Round 3, track F).
 *
 * Two layers, both wired in config/logger.ts:
 *  1. Pino's built-in `redact` paths for well-known sensitive field names
 *     (password, token, authorization, cookie, email, phone, ...).
 *  2. This deep sanitizer, applied to every log object via
 *     `formatters.log`, which also scrubs PII that appears inside free-text
 *     strings (error messages, URLs with query strings, farmer questions
 *     quoted in a log line) where path-based redaction cannot reach.
 *
 * Redaction is deliberately conservative about what it leaves alone:
 * district names, crop names, request ids, Mongo ObjectIds and ordinary
 * numbers are NOT touched, so logs stay useful for debugging. Only
 * email addresses, phone numbers, bearer/JWT/API-key shaped tokens and
 * values stored under sensitive field names are replaced.
 */

export const REDACTED = '[REDACTED]';

/** Field names whose value is always replaced, wherever they appear. */
const SENSITIVE_KEY_PATTERN =
  /^(password|passwd|pwd|token|access_?token|refresh_?token|id_?token|secret|api_?key|authorization|cookie|set-cookie|email|phone|mobile|otp|verification_?code|private_?key|vapid.*|jwt)$/i;

/**
 * Free-text patterns, applied in order. Each is anchored to a shape that
 * is unambiguously a credential or contact detail, to avoid mangling
 * ordinary agricultural text (doses, prices, dates, coordinates).
 */
const TEXT_PATTERNS: Array<{ pattern: RegExp; replacement: string }> = [
  // Email addresses.
  { pattern: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, replacement: REDACTED },
  // Authorization bearer tokens (before the JWT rule so the whole token goes).
  { pattern: /\bBearer\s+[A-Za-z0-9\-._~+/]+=*/gi, replacement: `Bearer ${REDACTED}` },
  // JWTs (three base64url segments, header starts with eyJ).
  { pattern: /\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, replacement: REDACTED },
  // Well-known API key shapes: Google (AIza...), OpenAI-style (sk-...), Groq (gsk_...).
  { pattern: /\bAIza[A-Za-z0-9_-]{10,}\b/g, replacement: REDACTED },
  { pattern: /\bsk-[A-Za-z0-9_-]{16,}\b/g, replacement: REDACTED },
  { pattern: /\bgsk_[A-Za-z0-9_-]{16,}\b/g, replacement: REDACTED },
  // Bangladeshi mobile numbers, with or without +880 / 880 country code,
  // and Bangla-digit spellings of the same (০১[৩-৯]...).
  { pattern: /(?:\+?880|0)1[3-9]\d{8}\b/g, replacement: REDACTED },
  { pattern: /০১[৩-৯][০-৯]{8}/g, replacement: REDACTED },
  // Generic international phone numbers (+<country> followed by 7-14 digits,
  // allowing spaces/dashes). Requires the leading + so plain numbers,
  // prices and doses in log text are never eaten.
  { pattern: /\+\d[\d\s-]{6,16}\d/g, replacement: REDACTED },
  // Secrets in URL query strings / key=value text: ?token=..., password=...
  {
    pattern: /\b(password|passwd|token|secret|api[_-]?key|access[_-]?token)=([^\s&"']+)/gi,
    replacement: `$1=${REDACTED}`,
  },
];

/** Scrub emails, phone numbers and credential-shaped tokens from a string. */
export function redactPiiText(text: string): string {
  let result = text;
  for (const { pattern, replacement } of TEXT_PATTERNS) {
    result = result.replace(pattern, replacement);
  }
  return result;
}

const MAX_DEPTH = 8;

/**
 * Deep-sanitize a log payload: sensitive field names are replaced whole,
 * every remaining string is passed through redactPiiText. Circular
 * references, Errors and Dates are handled; primitives pass through.
 */
export function redactPii(value: unknown, depth = 0, seen = new WeakSet<object>()): unknown {
  if (typeof value === 'string') return redactPiiText(value);
  if (value === null || typeof value !== 'object') return value;
  if (value instanceof Date) return value;
  if (depth >= MAX_DEPTH) return REDACTED;
  if (seen.has(value)) return '[Circular]';
  seen.add(value);

  if (value instanceof Error) {
    return {
      name: value.name,
      message: redactPiiText(value.message),
      stack: value.stack ? redactPiiText(value.stack) : undefined,
    };
  }

  if (Array.isArray(value)) {
    return value.map((item) => redactPii(item, depth + 1, seen));
  }

  const result: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    result[key] = SENSITIVE_KEY_PATTERN.test(key) ? REDACTED : redactPii(entry, depth + 1, seen);
  }
  return result;
}

/**
 * Pino `redact` paths (fast-redact syntax). Belt-and-braces alongside the
 * deep sanitizer: these fire even if a future logger change drops the
 * formatter. Wildcards cover one nesting level, which is where request
 * headers and auth payloads actually sit.
 */
export const PINO_REDACT_PATHS = [
  'password',
  'token',
  'secret',
  'apiKey',
  'api_key',
  'authorization',
  'cookie',
  'email',
  'phone',
  '*.password',
  '*.token',
  '*.secret',
  '*.apiKey',
  '*.api_key',
  '*.authorization',
  '*.cookie',
  '*.email',
  '*.phone',
  'req.headers.authorization',
  'req.headers.cookie',
  'headers.authorization',
  'headers.cookie',
];
