import { useEffect, useRef, useState } from 'react';
import { API_BASE_URL } from './api';

/**
 * SSE live-notification hook (Round 3, track C) — additive and
 * feature-detected: on a browser without EventSource (or when
 * `enabled` is false) it simply reports `supported/connected: false`
 * and the app behaves exactly as before (REST polling/manual refresh).
 *
 * Connects to GET /api/events/stream with credentials (the httpOnly
 * auth cookie — EventSource cannot set an Authorization header).
 * Reconnects with exponential backoff (1s → 30s cap) after errors.
 * Events are change signals: callers re-fetch real state over REST.
 */

export type LiveEventType =
  | 'community.post.created'
  | 'officer_advice.created'
  | 'risk.alert'
  | 'marketplace.request.created';

export interface LiveEvent {
  id: string;
  type: LiveEventType;
  createdAt: string;
  district: string | null;
  userId: string | null;
  payload: Record<string, unknown>;
}

export interface UseEventStreamOptions {
  enabled?: boolean;
  /** Event types to listen for. Default: all three. */
  types?: LiveEventType[];
  onEvent?: (event: LiveEvent) => void;
}

export interface UseEventStreamResult {
  /** False when the browser has no EventSource implementation. */
  supported: boolean;
  connected: boolean;
  lastEvent: LiveEvent | null;
}

const ALL_TYPES: LiveEventType[] = [
  'community.post.created',
  'officer_advice.created',
  'risk.alert',
];

const INITIAL_BACKOFF_MS = 1_000;
const MAX_BACKOFF_MS = 30_000;

export function useEventStream(options: UseEventStreamOptions = {}): UseEventStreamResult {
  const { enabled = true, types = ALL_TYPES } = options;
  const supported = typeof window !== 'undefined' && 'EventSource' in window;
  const [connected, setConnected] = useState(false);
  const [lastEvent, setLastEvent] = useState<LiveEvent | null>(null);
  const onEventRef = useRef(options.onEvent);
  onEventRef.current = options.onEvent;
  const typesKey = types.join(',');

  useEffect(() => {
    if (!enabled || !supported) return undefined;

    let source: EventSource | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let backoffMs = INITIAL_BACKOFF_MS;
    let disposed = false;

    const connect = (): void => {
      if (disposed) return;
      source = new EventSource(`${API_BASE_URL}/events/stream`, {
        withCredentials: true,
      });

      source.addEventListener('ready', () => {
        backoffMs = INITIAL_BACKOFF_MS;
        setConnected(true);
      });

      for (const type of typesKey.split(',') as LiveEventType[]) {
        source.addEventListener(type, (message) => {
          try {
            const event = JSON.parse((message as MessageEvent).data) as LiveEvent;
            setLastEvent(event);
            onEventRef.current?.(event);
          } catch {
            // Malformed frame: ignore; REST state remains the truth.
          }
        });
      }

      source.onerror = () => {
        setConnected(false);
        source?.close();
        source = null;
        if (disposed) return;
        reconnectTimer = setTimeout(connect, backoffMs);
        backoffMs = Math.min(MAX_BACKOFF_MS, backoffMs * 2);
      };
    };

    connect();

    return () => {
      disposed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      source?.close();
      setConnected(false);
    };
  }, [enabled, supported, typesKey]);

  return { supported, connected, lastEvent };
}
