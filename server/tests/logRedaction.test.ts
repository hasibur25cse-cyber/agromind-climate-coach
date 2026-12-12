import { describe, expect, it } from 'vitest';
import { Writable } from 'node:stream';
import { createLogger } from '../src/config/logger.js';
import { REDACTED, redactPii, redactPiiText } from '../src/config/redact.js';

/**
 * PII redaction in logs (Round 3, track F): emails, phone numbers and
 * credential-shaped tokens must never reach a log line — neither as
 * structured fields nor inside free-text messages / URLs / error text —
 * while ordinary operational fields stay readable.
 */

function captureLogger() {
  const lines: string[] = [];
  const stream = new Writable({
    write(chunk, _encoding, callback) {
      lines.push(chunk.toString());
      callback();
    },
  });
  const log = createLogger({ level: 'info' }, stream);
  return { log, output: () => lines.join('') };
}

const EMAIL = 'farmer.karim@example.com';
const BD_PHONE = '01712345678';
const BD_PHONE_INTL = '+8801812345678';
const JWT =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJ1c2VySWQiOiIxMjM0NTY3ODkwIn0.signaturepart1234567890';

describe('redactPiiText', () => {
  it('scrubs emails, BD phone numbers and Bangla-digit phone numbers', () => {
    expect(redactPiiText(`contact ${EMAIL} or ${BD_PHONE}`)).toBe(`contact ${REDACTED} or ${REDACTED}`);
    expect(redactPiiText(`call ${BD_PHONE_INTL} now`)).toBe(`call ${REDACTED} now`);
    expect(redactPiiText('ফোন ০১৭১২৩৪৫৬৭৮')).toBe(`ফোন ${REDACTED}`);
  });

  it('scrubs bearer tokens, JWTs and API-key shapes', () => {
    expect(redactPiiText(`Authorization: Bearer ${JWT}`)).toBe(`Authorization: Bearer ${REDACTED}`);
    expect(redactPiiText(`token=${JWT}`)).toBe(`token=${REDACTED}`);
    expect(redactPiiText('key AIzaSyD1234567890abcdefghijklmnopqrstu')).toBe(`key ${REDACTED}`);
  });

  it('scrubs secrets in URL query strings but keeps the path', () => {
    expect(redactPiiText('/api/auth/reset?token=abc123secret&next=/home')).toBe(
      `/api/auth/reset?token=${REDACTED}&next=/home`,
    );
  });

  it('leaves ordinary agricultural text and numbers untouched', () => {
    const text = 'Dhaka district rice flowering: apply 30 kg urea, water 5 cm, price snapshot 2026-11-25';
    expect(redactPiiText(text)).toBe(text);
  });
});

describe('redactPii (deep sanitizer)', () => {
  it('redacts sensitive field names at any depth', () => {
    const sanitized = redactPii({
      user: { email: EMAIL, phone: BD_PHONE, district: 'Dhaka' },
      auth: { password: 'hunter2', token: JWT, nested: { apiKey: 'AIzaSyD1234567890abcdefghijklmnopqrstu' } },
      headers: { authorization: `Bearer ${JWT}`, cookie: 'session=abc' },
    }) as Record<string, Record<string, unknown>>;
    const serialized = JSON.stringify(sanitized);
    expect(serialized).not.toContain(EMAIL);
    expect(serialized).not.toContain(BD_PHONE);
    expect(serialized).not.toContain('hunter2');
    expect(serialized).not.toContain(JWT);
    expect(serialized).not.toContain('session=abc');
    expect(sanitized.user.district).toBe('Dhaka');
  });

  it('handles circular structures and Errors', () => {
    const circular: Record<string, unknown> = { name: 'farm' };
    circular.self = circular;
    expect(() => redactPii(circular)).not.toThrow();
    const sanitized = redactPii({ err: new Error(`login failed for ${EMAIL}`) }) as {
      err: { message: string };
    };
    expect(sanitized.err.message).toBe(`login failed for ${REDACTED}`);
  });
});

describe('logger output (pino redact paths + deep sanitizer)', () => {
  it('never writes PII from structured fields or the message', () => {
    const { log, output } = captureLogger();
    log.info(
      { email: EMAIL, phone: BD_PHONE, password: 'hunter2', district: 'Rajshahi', crop: 'rice' },
      `Farmer ${EMAIL} asked about irrigation, call ${BD_PHONE_INTL}`,
    );
    const written = output();
    expect(written).not.toContain(EMAIL);
    expect(written).not.toContain(BD_PHONE);
    expect(written).not.toContain('1812345678');
    expect(written).not.toContain('hunter2');
    expect(written).toContain(REDACTED);
    // Operational context survives.
    expect(written).toContain('Rajshahi');
    expect(written).toContain('rice');
  });

  it('never writes credentials from nested headers or error text', () => {
    const { log, output } = captureLogger();
    log.warn(
      {
        req: { method: 'POST', url: `/api/advisor/ask?token=${JWT}`, headers: { authorization: `Bearer ${JWT}` } },
        err: new Error(`upstream rejected key for ${EMAIL}`),
      },
      'request failed',
    );
    const written = output();
    expect(written).not.toContain(JWT);
    expect(written).not.toContain(EMAIL);
    expect(written).toContain('/api/advisor/ask');
  });
});
