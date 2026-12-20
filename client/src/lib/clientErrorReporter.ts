import { API_BASE_URL } from './api';

/**
 * Client error reporting: window.onerror + unhandledrejection are
 * POSTed to /api/client-errors so admins can see real browser failures
 * instead of guessing. Only message/stack/url leave the device — no
 * form values, no user identity beyond the auth cookie the API already
 * receives. Reports are size-capped, de-duplicated and throttled per
 * page load so an error loop cannot flood the API (the server also
 * rate-limits and caps sizes).
 */

export interface ClientErrorPayload {
  message: string;
  stack?: string;
  url: string;
  kind: 'error' | 'unhandledrejection';
}

export const CLIENT_ERROR_MAX_MESSAGE = 500;
export const CLIENT_ERROR_MAX_STACK = 4000;
export const CLIENT_ERROR_MAX_PER_PAGE = 5;

export function buildClientErrorPayload(
  kind: ClientErrorPayload['kind'],
  message: unknown,
  stack: unknown,
  url: string,
): ClientErrorPayload | null {
  const text = typeof message === 'string' ? message.trim() : '';
  if (!text) return null;
  return {
    kind,
    message: text.slice(0, CLIENT_ERROR_MAX_MESSAGE),
    ...(typeof stack === 'string' && stack.trim()
      ? { stack: stack.slice(0, CLIENT_ERROR_MAX_STACK) }
      : {}),
    // Path only — query strings can carry tokens/ids and are not needed.
    url: url.split('?')[0].split('#')[0].slice(0, 500),
  };
}

let sentCount = 0;
const seen = new Set<string>();

function report(payload: ClientErrorPayload): void {
  if (sentCount >= CLIENT_ERROR_MAX_PER_PAGE) return;
  const fingerprint = `${payload.kind}:${payload.message}`;
  if (seen.has(fingerprint)) return;
  seen.add(fingerprint);
  sentCount += 1;
  try {
    void fetch(`${API_BASE_URL.replace(/\/$/, '')}/client-errors`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      keepalive: true,
    }).catch(() => {
      /* reporting must never break the app */
    });
  } catch {
    /* ignore */
  }
}

let installed = false;

/** Install global handlers once. Safe to call repeatedly. */
export function installClientErrorReporter(win: Window = window): void {
  if (installed) return;
  installed = true;
  win.addEventListener('error', (event) => {
    const payload = buildClientErrorPayload(
      'error',
      event.message || (event.error instanceof Error ? event.error.message : ''),
      event.error instanceof Error ? event.error.stack : undefined,
      win.location.href,
    );
    if (payload) report(payload);
  });
  win.addEventListener('unhandledrejection', (event) => {
    const reason: unknown = event.reason;
    const payload = buildClientErrorPayload(
      'unhandledrejection',
      reason instanceof Error ? reason.message : typeof reason === 'string' ? reason : '',
      reason instanceof Error ? reason.stack : undefined,
      win.location.href,
    );
    if (payload) report(payload);
  });
}
