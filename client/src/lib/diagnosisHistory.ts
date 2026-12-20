/**
 * Photo-diagnosis history kept on the device, per signed-in user.
 *
 * Only date + crop + result summary are stored — the photo itself is
 * NEVER persisted (it can identify a farmer's field/home and would
 * bloat localStorage). Capped at the most recent entries.
 */

export interface DiagnosisHistoryEntry {
  /** ISO timestamp of the check. */
  at: string;
  /** Crop key/name reported by the diagnosis, null when unknown. */
  crop: string | null;
  /** Top possible cause (Bangla + English), null when unclear. */
  resultBn: string | null;
  resultEn: string | null;
  unclear: boolean;
}

export const DIAGNOSIS_HISTORY_MAX = 20;

export function diagnosisHistoryKey(userId: string): string {
  return `agromind:diagnosis-history:${userId}`;
}

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function defaultStorage(): StorageLike | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

function isEntry(value: unknown): value is DiagnosisHistoryEntry {
  if (typeof value !== 'object' || value === null) return false;
  const entry = value as Record<string, unknown>;
  return (
    typeof entry.at === 'string' &&
    (entry.crop === null || typeof entry.crop === 'string') &&
    (entry.resultBn === null || typeof entry.resultBn === 'string') &&
    (entry.resultEn === null || typeof entry.resultEn === 'string') &&
    typeof entry.unclear === 'boolean'
  );
}

export function loadDiagnosisHistory(
  userId: string | null | undefined,
  storage: StorageLike | null = defaultStorage(),
): DiagnosisHistoryEntry[] {
  if (!userId || !storage) return [];
  try {
    const raw = storage.getItem(diagnosisHistoryKey(userId));
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isEntry).slice(0, DIAGNOSIS_HISTORY_MAX);
  } catch {
    return [];
  }
}

/** Prepend one entry (newest first), cap, persist. Returns the list. */
export function addDiagnosisHistory(
  userId: string | null | undefined,
  entry: DiagnosisHistoryEntry,
  storage: StorageLike | null = defaultStorage(),
): DiagnosisHistoryEntry[] {
  const next = [entry, ...loadDiagnosisHistory(userId, storage)].slice(0, DIAGNOSIS_HISTORY_MAX);
  if (userId && storage) {
    try {
      storage.setItem(diagnosisHistoryKey(userId), JSON.stringify(next));
    } catch {
      /* quota/private mode: history is best-effort */
    }
  }
  return next;
}

export function clearDiagnosisHistory(
  userId: string | null | undefined,
  storage: StorageLike | null = defaultStorage(),
): void {
  if (!userId || !storage) return;
  try {
    storage.removeItem(diagnosisHistoryKey(userId));
  } catch {
    /* ignore */
  }
}
