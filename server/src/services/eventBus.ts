import { randomUUID } from 'node:crypto';

/**
 * In-process live-event bus backing the SSE endpoint
 * (GET /api/events/stream, routes/events.routes.ts).
 *
 * Scope, honestly: this is a single-process pub/sub. It is correct for
 * AgroMind's current single-instance Render deployment; if the server is
 * ever scaled to multiple instances, events published on one instance
 * will not reach subscribers connected to another (that would need a
 * shared broker such as Redis pub/sub). No persistence: a client that is
 * disconnected simply misses events and re-fetches state over REST on
 * reconnect — SSE here is a "something changed, refresh" signal, never
 * the source of truth.
 *
 * Routing rules:
 * - An event with `userId` goes only to that user's subscribers.
 * - An event with `district` goes to subscribers in that district and
 *   to admins (who oversee all districts).
 * - An event with neither goes to every authenticated subscriber.
 */

export type LiveEventType =
  | 'community.post.created'
  | 'community.group.updated'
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

export interface LiveSubscriber {
  userId: string;
  district?: string | null;
  role?: string | null;
}

type LiveListener = (event: LiveEvent) => void;

interface Subscription {
  subscriber: LiveSubscriber;
  listener: LiveListener;
}

const subscriptions = new Set<Subscription>();

function isVisibleTo(event: LiveEvent, subscriber: LiveSubscriber): boolean {
  if (event.userId) return event.userId === subscriber.userId;
  if (event.district) {
    if (subscriber.role === 'admin') return true;
    return (subscriber.district ?? null) === event.district;
  }
  return true;
}

/** Publish an event to matching subscribers. Never throws. */
export function publishLiveEvent(input: {
  type: LiveEventType;
  district?: string | null;
  userId?: string | null;
  payload?: Record<string, unknown>;
}): LiveEvent {
  const event: LiveEvent = {
    id: randomUUID(),
    type: input.type,
    createdAt: new Date().toISOString(),
    district: input.district ?? null,
    userId: input.userId ?? null,
    payload: input.payload ?? {},
  };
  for (const subscription of subscriptions) {
    if (!isVisibleTo(event, subscription.subscriber)) continue;
    try {
      subscription.listener(event);
    } catch {
      // A broken subscriber (e.g. a half-closed socket) must not break
      // publishing for everyone else; the route's close handler removes it.
    }
  }
  return event;
}

/** Subscribe; returns an unsubscribe function. */
export function subscribeLiveEvents(
  subscriber: LiveSubscriber,
  listener: LiveListener,
): () => void {
  const subscription: Subscription = { subscriber, listener };
  subscriptions.add(subscription);
  return () => {
    subscriptions.delete(subscription);
  };
}

export function liveSubscriberCount(): number {
  return subscriptions.size;
}

/** Test helper. */
export function resetLiveEventBus(): void {
  subscriptions.clear();
}
