import type { ApiErrorBody, ErrorDetail } from '@/api/types';

export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '/api';

export class ApiError extends Error {
  status: number;
  code: string;
  details?: ErrorDetail[];
  requestId?: string;

  constructor(
    message: string,
    status = 0,
    code = 'UNKNOWN_ERROR',
    details?: ErrorDetail[],
    requestId?: string,
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
    this.requestId = requestId;
  }

  get isNotImplemented(): boolean {
    return this.status === 501 || this.code === 'NOT_IMPLEMENTED';
  }

  get isNetwork(): boolean {
    return this.status === 0;
  }

  get isUnauthorized(): boolean {
    return this.status === 401;
  }

  get isForbidden(): boolean {
    return this.status === 403;
  }

  get fieldErrors(): Record<string, string> {
    const result: Record<string, string> = {};
    for (const detail of this.details ?? []) {
      if (detail.field) result[detail.field] = detail.message;
    }
    return result;
  }
}

export const ERROR_CODE_MESSAGES: Record<string, string> = {
  NETWORK_ERROR: 'errors.network',
  TIMEOUT: 'errors.timeout',
  INVALID_CREDENTIALS: 'errors.invalidCredentials',
  EMAIL_EXISTS: 'errors.emailExists',
  OFFICER_NOT_APPROVED: 'errors.officerNotApproved',
  DISTRICT_REQUIRED: 'errors.districtRequired',
  VALIDATION_ERROR: 'errors.validation',
  UNAUTHORIZED: 'errors.unauthorized',
  FORBIDDEN: 'errors.forbidden',
  NOT_FOUND: 'errors.notFound',
  RATE_LIMITED: 'errors.rateLimited',
  TOO_MANY_REQUESTS: 'errors.rateLimited',
  NOT_IMPLEMENTED: 'errors.notImplemented',
  SERVER_ERROR: 'errors.server',
  NO_ACTIVE_RISK: 'errors.noActiveRisk',
  NO_VERIFIED_KNOWLEDGE: 'errors.noVerifiedKnowledge',
  WEATHER_UNAVAILABLE: 'errors.weatherUnavailable',
  DIAGNOSIS_UNAVAILABLE: 'assistant.diagnose.failed',
  DIAGNOSIS_NOT_CONFIGURED: 'assistant.diagnose.notConfigured',
  OCR_UNAVAILABLE: 'r3d.ocr.failed',
  OCR_NOT_CONFIGURED: 'r3d.ocr.notConfigured',
  INVALID_IMAGE: 'assistant.diagnose.invalidType',
  IMAGE_TOO_LARGE: 'assistant.diagnose.tooLarge',
};

let unauthorizedHandler: (() => void) | null = null;

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

/**
 * Cold-start notice hook: the free-tier API can take ~20s to wake, which
 * reads as a broken app. When a request is still pending after
 * SLOW_REQUEST_MS the registered handler is notified once for that
 * request (the ToastProvider throttles repeats and shows the localized
 * "server is waking up" message).
 */
export const SLOW_REQUEST_MS = 6_000;

let slowRequestHandler: (() => void) | null = null;

export function setSlowRequestHandler(handler: (() => void) | null): void {
  slowRequestHandler = handler;
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  signal?: AbortSignal;
  headers?: Record<string, string>;
  timeoutMs?: number;
  unwrap?: boolean;
}

function buildUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  const base = API_BASE_URL.replace(/\/$/, '');
  const suffix = path.startsWith('/') ? path : `/${path}`;
  return `${base}${suffix}`;
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, signal, headers, timeoutMs = 30_000, unwrap = true } = options;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort('timeout'), timeoutMs);
  const slowTimer = setTimeout(() => slowRequestHandler?.(), SLOW_REQUEST_MS);

  const abortFromCaller = () => controller.abort(signal?.reason);
  if (signal) {
    if (signal.aborted) controller.abort(signal.reason);
    else signal.addEventListener('abort', abortFromCaller, { once: true });
  }

  let response: Response;
  try {
    response = await fetch(buildUrl(path), {
      method,
      credentials: 'include',
      headers: {
        Accept: 'application/json',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...headers,
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
  } catch (error) {
    clearTimeout(timer);
    clearTimeout(slowTimer);
    if (signal?.aborted) {
      throw new ApiError('Request cancelled', 0, 'ABORTED');
    }
    const timedOut = controller.signal.reason === 'timeout';
    throw new ApiError(
      timedOut ? 'The request timed out' : 'Could not reach the AgroMind server',
      0,
      timedOut ? 'TIMEOUT' : 'NETWORK_ERROR',
    );
  } finally {
    clearTimeout(timer);
    clearTimeout(slowTimer);
    if (signal) signal.removeEventListener('abort', abortFromCaller);
  }

  const contentType = response.headers.get('content-type') ?? '';
  const isJson = contentType.includes('application/json');
  const payload = isJson ? await response.json().catch(() => null) : null;

  if (!response.ok) {
    const errorBody = (payload?.error ?? null) as ApiErrorBody | null;
    const apiError = new ApiError(
      errorBody?.message ?? `Request failed with status ${response.status}`,
      response.status,
      errorBody?.code ?? `HTTP_${response.status}`,
      errorBody?.details,
      errorBody?.requestId,
    );

    if (response.status === 401) unauthorizedHandler?.();
    throw apiError;
  }

  if (unwrap && payload && typeof payload === 'object' && 'data' in payload) {
    return (payload as { data: T }).data;
  }
  return payload as T;
}

export function shouldRetry(failureCount: number, error: unknown): boolean {
  if (error instanceof ApiError) {
    if (error.isUnauthorized || error.isForbidden || error.isNotImplemented) return false;
    if (error.status === 404 || error.status === 409 || error.status === 429) return false;
  }
  return failureCount < 2;
}

/** Download an authenticated file endpoint (e.g. admin CSV export). */
export async function apiDownload(path: string, filename: string): Promise<void> {
  const response = await fetch(buildUrl(path), { credentials: 'include' });
  if (!response.ok) {
    throw new ApiError(`Request failed with status ${response.status}`, response.status, `HTTP_${response.status}`);
  }
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
