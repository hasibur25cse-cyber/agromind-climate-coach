import { Router, Request, Response } from 'express';
import { authenticate } from '../middleware/auth.js';
import { resolveDistrict } from '../services/districtScope.js';
import {
  subscribeLiveEvents,
  type LiveEvent,
} from '../services/eventBus.js';

/**
 * Server-Sent Events live notifications (Round 3, track C).
 *
 *   GET /api/events/stream   (authenticated; cookie or Bearer)
 *
 * Streams `community.post.created`, `officer_advice.created` and
 * `risk.alert` events from the in-process bus (services/eventBus.ts),
 * filtered per user/district there. A `ready` event is sent on connect
 * and a `: heartbeat` comment every 25s keeps proxies from idling the
 * connection out. This is a change signal only — clients re-fetch the
 * real state over REST; nothing is persisted for offline clients.
 *
 * Auth note: the browser EventSource API cannot set headers, so the
 * client relies on the existing httpOnly auth cookie
 * (withCredentials: true). Bearer tokens also work for non-browser
 * clients via the shared `authenticate` middleware.
 */

export const SSE_HEARTBEAT_MS = 25_000;

export function formatSseEvent(event: LiveEvent): string {
  return `id: ${event.id}\nevent: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`;
}

export interface EventStreamHandlerOptions {
  heartbeatMs?: number;
}

export function createEventStreamHandler(options: EventStreamHandlerOptions = {}) {
  const heartbeatMs = options.heartbeatMs ?? SSE_HEARTBEAT_MS;
  return (req: Request, res: Response): void => {
    const user = req.user!;
    const district = resolveDistrict(user.district)?.canonical ?? user.district ?? null;

    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    // Disable proxy buffering (nginx-style) so events arrive immediately.
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    res.write(
      `event: ready\ndata: ${JSON.stringify({
        userId: user.id,
        district,
        heartbeatMs,
      })}\n\n`,
    );

    const unsubscribe = subscribeLiveEvents(
      { userId: user.id, district, role: user.role },
      (event) => {
        res.write(formatSseEvent(event));
      },
    );

    const heartbeat = setInterval(() => {
      res.write(': heartbeat\n\n');
    }, heartbeatMs);
    heartbeat.unref?.();

    const cleanup = (): void => {
      clearInterval(heartbeat);
      unsubscribe();
    };
    req.on('close', cleanup);
    res.on('close', cleanup);
  };
}

const router = Router();
router.get('/stream', authenticate, createEventStreamHandler());

export const eventsRoutes = router;
