import pino, { type LoggerOptions } from 'pino';
import { PINO_REDACT_PATHS, REDACTED, redactPii, redactPiiText } from './redact.js';

/**
 * PII redaction (Round 3, track F): every log line passes through two
 * layers before it is written —
 *  1. Pino `redact` paths for sensitive field names (password, token,
 *     authorization, cookie, email, phone, ...) at any common nesting.
 *  2. A deep sanitizer (config/redact.ts) via `formatters.log` that also
 *     scrubs emails, phone numbers and credential-shaped tokens inside
 *     free-text strings (messages, error text, URLs).
 * Ordinary operational fields (district, crop, requestId, ids, numbers)
 * are untouched. See docs/guardrails.md.
 */
export const loggerOptions: LoggerOptions = {
  level: process.env.NODE_ENV === 'test' ? 'silent' : process.env.LOG_LEVEL || 'info',
  redact: { paths: PINO_REDACT_PATHS, censor: REDACTED },
  formatters: {
    log: (object) => redactPii(object) as Record<string, unknown>,
  },
  hooks: {
    // formatters.log never sees the message string (pino keeps `msg`
    // separate), so scrub string arguments here — otherwise PII quoted
    // in a log message would bypass the deep sanitizer entirely.
    logMethod(args, method) {
      const scrubbed = args.map((arg) => (typeof arg === 'string' ? redactPiiText(arg) : arg));
      return method.apply(this, scrubbed as Parameters<typeof method>);
    },
  },
  transport:
    process.env.NODE_ENV === 'development'
      ? {
          target: 'pino-pretty',
          options: {
            colorize: true,
            translateTime: 'SYS:standard',
            ignore: 'pid,hostname',
          },
        }
      : undefined,
};

/** Create a logger with the production redaction config (used by tests). */
export function createLogger(overrides: LoggerOptions = {}, destination?: pino.DestinationStream) {
  return destination
    ? pino({ ...loggerOptions, transport: undefined, ...overrides }, destination)
    : pino({ ...loggerOptions, ...overrides });
}

export const logger = pino(loggerOptions);
