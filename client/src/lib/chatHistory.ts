/**
 * Assistant chat history persisted in localStorage, per signed-in user.
 *
 * Privacy/shape rules:
 * - keyed by user id so two farmers sharing one phone never see each
 *   other's conversation;
 * - only role + text (+ optional link) is stored — no farm data, no
 *   sources payload, no failed-message notices;
 * - capped by message count and total characters; oldest turns drop
 *   first. Storage failures (quota/private mode) are silent — the chat
 *   keeps working in memory.
 */

export interface StoredChatMessage {
  role: 'user' | 'assistant';
  text: string;
  link?: { label: string; to: string };
}

export const CHAT_HISTORY_MAX_MESSAGES = 60;
export const CHAT_HISTORY_MAX_CHARS = 60_000;
export const CHAT_HISTORY_MAX_MESSAGE_CHARS = 4_000;

export function chatHistoryKey(userId: string): string {
  return `agromind:assistant-chat:${userId}`;
}

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function defaultStorage(): StorageLike | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

/** Trim to the caps, dropping oldest messages first. */
export function capChatHistory(messages: StoredChatMessage[]): StoredChatMessage[] {
  const cleaned = messages
    .filter(
      (message) =>
        (message.role === 'user' || message.role === 'assistant') &&
        typeof message.text === 'string' &&
        message.text.trim().length > 0,
    )
    .map((message) => ({
      role: message.role,
      text: message.text.slice(0, CHAT_HISTORY_MAX_MESSAGE_CHARS),
      ...(message.link &&
      typeof message.link.label === 'string' &&
      typeof message.link.to === 'string' &&
      message.link.to.startsWith('/')
        ? { link: { label: message.link.label.slice(0, 120), to: message.link.to } }
        : {}),
    }));
  let kept = cleaned.slice(-CHAT_HISTORY_MAX_MESSAGES);
  let total = kept.reduce((sum, message) => sum + message.text.length, 0);
  while (kept.length > 1 && total > CHAT_HISTORY_MAX_CHARS) {
    total -= kept[0].text.length;
    kept = kept.slice(1);
  }
  return kept;
}

export function loadChatHistory(
  userId: string | null | undefined,
  storage: StorageLike | null = defaultStorage(),
): StoredChatMessage[] {
  if (!userId || !storage) return [];
  try {
    const raw = storage.getItem(chatHistoryKey(userId));
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return capChatHistory(parsed as StoredChatMessage[]);
  } catch {
    return [];
  }
}

export function saveChatHistory(
  userId: string | null | undefined,
  messages: StoredChatMessage[],
  storage: StorageLike | null = defaultStorage(),
): void {
  if (!userId || !storage) return;
  try {
    const capped = capChatHistory(messages);
    if (capped.length === 0) {
      storage.removeItem(chatHistoryKey(userId));
      return;
    }
    storage.setItem(chatHistoryKey(userId), JSON.stringify(capped));
  } catch {
    /* quota/private mode: chat still works in memory */
  }
}

export function clearChatHistory(
  userId: string | null | undefined,
  storage: StorageLike | null = defaultStorage(),
): void {
  if (!userId || !storage) return;
  try {
    storage.removeItem(chatHistoryKey(userId));
  } catch {
    /* ignore */
  }
}
