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

/**
 * Map server validation details (error.details[].field/message) onto
 * form fields so the farmer sees the problem under the exact input
 * instead of one generic toast. `fieldMap` translates server paths
 * (e.g. "crop.name") to form field names (e.g. "cropName"); unmapped
 * known fields pass through, unknown paths are ignored (the caller
 * still shows the root error). Returns true when at least one field
 * error was applied.
 */
export function applyServerFieldErrors(
  error: unknown,
  setError: (field: string, message: string) => void,
  knownFields: readonly string[],
  fieldMap: Record<string, string> = {},
): boolean {
  if (!(error instanceof ApiError)) return false;
  let applied = false;
  for (const [serverField, message] of Object.entries(error.fieldErrors)) {
    const field = fieldMap[serverField] ?? serverField;
    if (knownFields.includes(field)) {
      setError(field, message);
      applied = true;
    }
  }
  // Duplicate-email has no details payload; pin it to the email field.
  if (!applied && error.code === 'EMAIL_EXISTS' && knownFields.includes('email')) {
    setError('email', error.message);
    applied = true;
  }
  return applied;
}
