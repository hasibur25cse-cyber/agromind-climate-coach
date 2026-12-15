import { ApiError, ERROR_CODE_MESSAGES } from './api';

export function getApiErrorMessage(
  error: unknown,
  t: (key: string, options?: Record<string, unknown>) => string,
): string {
  if (error instanceof ApiError) {
    if ((error.code.endsWith('_UNAVAILABLE') || error.code.endsWith('_QUOTA')) && error.message) return error.message;
    const key = ERROR_CODE_MESSAGES[error.code];
    if (key) return t(key);
    if (error.status === 429) return t('errors.rateLimited');
    if (error.status === 400) return t('errors.validation');
    if (error.status === 401) return t('errors.invalidCredentials');
    if (error.status === 403) return t('errors.forbidden');
    if (error.status === 404) return t('errors.notFound');
    if (error.status === 501) return t('errors.notImplemented');
    if (error.status >= 500) return t('errors.server');
    return error.message || t('errors.genericBody');
  }
  if (error instanceof Error && error.message) return error.message;
  return t('errors.genericBody');
}

export function isRateLimited(error: unknown): boolean {
  return error instanceof ApiError && error.status === 429;
}

export function isNotImplemented(error: unknown): boolean {
  return error instanceof ApiError && error.isNotImplemented;
}
