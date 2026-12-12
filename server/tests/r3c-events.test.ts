import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { EventEmitter } from 'node:events';
import { app } from '../src/app.js';
import {
  liveSubscriberCount,
  publishLiveEvent,
  resetLiveEventBus,
  subscribeLiveEvents,
} from '../src/services/eventBus.js';
import { createEventStreamHandler, formatSseEvent } from '../src/routes/events.routes.js';

/**
 * SSE live notifications (Round 3 track C): bus routing
 * (per-user / per-district / broadcast), stream handler framing +
 * heartbeat + cleanup, and 401 for unauthenticated stream requests.
 */

beforeEach(() => {
  resetLiveEventBus();
});

afterEach(() => {
  resetLiveEventBus();
  vi.useRealTimers();
});

describe('live event bus routing', () => {
  it('delivers district events only to that district and admins', () => {
    const bogura: string[] = [];
    const dhaka: string[] = [];
    const admin: string[] = [];
    subscribeLiveEvents({ userId: 'u1', district: 'Bogura', role: 'farmer' }, (e) =>
      bogura.push(e.type),
    );
    subscribeLiveEvents({ userId: 'u2', district: 'Dhaka', role: 'farmer' }, (e) =>
      dhaka.push(e.type),
    );
    subscribeLiveEvents({ userId: 'u3', district: null, role: 'admin' }, (e) =>
      admin.push(e.type),
    );
    publishLiveEvent({ type: 'officer_advice.created', district: 'Bogura', payload: {} });
    expect(bogura).toEqual(['officer_advice.created']);
    expect(dhaka).toEqual([]);
    expect(admin).toEqual(['officer_advice.created']);
  });

  it('delivers per-user events only to that user', () => {
    const owner: string[] = [];
    const other: string[] = [];
    subscribeLiveEvents({ userId: 'owner', district: 'Bogura' }, (e) => owner.push(e.type));
    subscribeLiveEvents({ userId: 'other', district: 'Bogura' }, (e) => other.push(e.type));
    publishLiveEvent({
      type: 'risk.alert',
      userId: 'owner',
      district: 'Bogura',
      payload: { riskType: 'heavy_rain' },
    });
    expect(owner).toEqual(['risk.alert']);
    expect(other).toEqual([]);
  });

  it('broadcasts events with no user/district and unsubscribes cleanly', () => {
    const seen: string[] = [];
    const unsubscribe = subscribeLiveEvents({ userId: 'u1' }, (e) => seen.push(e.type));
    publishLiveEvent({ type: 'community.post.created', payload: {} });
    unsubscribe();
    publishLiveEvent({ type: 'community.post.created', payload: {} });
    expect(seen).toEqual(['community.post.created']);
    expect(liveSubscriberCount()).toBe(0);
  });
});

describe('SSE stream handler', () => {
  function fakeReqRes() {
    const req = new EventEmitter() as EventEmitter & Record<string, unknown>;
    req.user = { id: 'u1', role: 'farmer', district: 'Bogura' };
    const writes: string[] = [];
    const headers: Record<string, string> = {};
    const res = new EventEmitter() as EventEmitter & Record<string, unknown>;
    res.status = vi.fn(() => res);
    res.setHeader = vi.fn((name: string, value: string) => {
      headers[name] = value;
    });
    res.flushHeaders = vi.fn();
    res.write = vi.fn((chunk: string) => {
      writes.push(chunk);
      return true;
    });
    return { req, res, writes, headers };
  }

  it('sends ready, streams matching events, heartbeats, and cleans up on close', () => {
    vi.useFakeTimers();
    const { req, res, writes, headers } = fakeReqRes();
    const handler = createEventStreamHandler({ heartbeatMs: 1_000 });
    handler(req as never, res as never);

    expect(headers['Content-Type']).toBe('text/event-stream');
    expect(writes[0]).toContain('event: ready');
    expect(liveSubscriberCount()).toBe(1);

    publishLiveEvent({
      type: 'officer_advice.created',
      district: 'Bogura',
      payload: { postId: 'p1' },
    });
    publishLiveEvent({ type: 'officer_advice.created', district: 'Dhaka', payload: {} });
    const frames = writes.join('');
    expect(frames).toContain('event: officer_advice.created');
    expect(frames).toContain('"postId":"p1"');
    expect(frames.match(/^event: officer_advice\.created$/gm)).toHaveLength(1);

    vi.advanceTimersByTime(1_000);
    expect(writes.join('')).toContain(': heartbeat\n\n');

    req.emit('close');
    expect(liveSubscriberCount()).toBe(0);
    vi.advanceTimersByTime(5_000);
    expect(writes.join('').match(/: heartbeat/g)).toHaveLength(1);
  });

  it('formats SSE frames with id/event/data', () => {
    const frame = formatSseEvent({
      id: 'abc',
      type: 'risk.alert',
      createdAt: '2026-12-13T00:00:00.000Z',
      district: 'Bogura',
      userId: 'u1',
      payload: { level: 'high' },
    });
    expect(frame).toBe(
      'id: abc\nevent: risk.alert\ndata: {"id":"abc","type":"risk.alert","createdAt":"2026-12-13T00:00:00.000Z","district":"Bogura","userId":"u1","payload":{"level":"high"}}\n\n',
    );
  });

  it('stream requires authentication', async () => {
    const res = await request(app).get('/api/events/stream');
    expect(res.status).toBe(401);
  });
});
