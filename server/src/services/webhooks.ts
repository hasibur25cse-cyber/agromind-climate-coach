import { createHmac, randomUUID } from 'node:crypto';
import {
  Webhook,
  WebhookDelivery,
  type IWebhookDocument,
  type WebhookEventType,
} from '../models/Webhook.js';
import { logger } from '../config/logger.js';

export type { WebhookEventType } from '../models/Webhook.js';
export { WEBHOOK_EVENT_TYPES } from '../models/Webhook.js';

/**
 * Outbound webhook dispatch (Round 3, track C).
 *
 * Env-gated: with WEBHOOKS_ENABLED unset (the default) dispatch is a
 * no-op and behaviour is exactly as before this feature existed. The
 * one exception is an explicit test delivery requested by the webhook
 * owner (POST /api/webhooks/:id/test, `force: true`) — that is a direct
 * user action, and it is recorded in the delivery log like any other.
 *
 * Signing: every delivery carries
 *   X-AgroMind-Event:     <event type>
 *   X-AgroMind-Delivery:  <uuid, stable across the retry>
 *   X-AgroMind-Timestamp: <unix seconds>
 *   X-AgroMind-Signature: sha256=<HMAC-SHA256(secret, "<timestamp>.<body>")>
 * Receivers should verify the signature and reject stale timestamps.
 *
 * Delivery policy: 5s timeout per attempt, exactly one retry on a
 * network error or non-2xx response. Every final outcome is written to
 * the WebhookDelivery log. Dispatch never throws into a request handler.
 */

const DELIVERY_TIMEOUT_MS = 5_000;
const MAX_ATTEMPTS = 2; // initial attempt + retry-once

export function isWebhooksEnabled(
  source: Record<string, string | undefined> = process.env,
): boolean {
  const value = source.WEBHOOKS_ENABLED?.trim().toLowerCase();
  return value === '1' || value === 'true' || value === 'yes' || value === 'on';
}

export function signWebhookPayload(secret: string, timestamp: string, body: string): string {
  const digest = createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex');
  return `sha256=${digest}`;
}

/**
 * SSRF guard for registered URLs: HTTPS only, except plain HTTP to a
 * loopback host (for local test receivers). Literal private/link-local
 * IPs are rejected. Note this cannot fully prevent DNS-rebinding to a
 * private address; receivers are registered by officers/admins only and
 * payloads contain no secrets, which bounds the risk — see docs.
 */
export function isSafeWebhookUrl(raw: string): boolean {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  const host = url.hostname.toLowerCase();
  const isLoopback =
    host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]';
  if (url.username || url.password) return false;
  if (url.protocol === 'http:') return isLoopback;
  if (url.protocol !== 'https:') return false;
  // HTTPS to loopback is still loopback — the old code allowed it.
  if (isLoopback) return false;
  // IPv6 literal: reject loopback / link-local / unique-local.
  const ipv6 = host.replace(/^\[|\]$/g, '');
  if (ipv6.includes(':')) {
    const lower = ipv6.toLowerCase();
    if (lower === '::1' || lower === '::') return false;
    if (/^fe[89ab]/.test(lower)) return false; // fe80::/10 link-local
    if (/^f[cd]/.test(lower)) return false; // fc00::/7 unique-local
    if (lower.startsWith('::ffff:')) return false; // v4-mapped
  }
  // Single-integer / hex IP forms (e.g. 2130706433 = 127.0.0.1).
  if (/^(0x[0-9a-f]+|\d+)$/i.test(host)) return false;
  // Literal IPv4 in private / link-local / reserved ranges.
  const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const [a, b] = [Number(ipv4[1]), Number(ipv4[2])];
    if (a === 10 || a === 127 || a === 0) return false;
    if (a === 172 && b >= 16 && b <= 31) return false;
    if (a === 192 && b === 168) return false;
    if (a === 169 && b === 254) return false;
  }
  if (host.endsWith('.local') || host.endsWith('.internal')) return false;
  return true;
}

export interface WebhookDispatchDeps {
  fetchFn?: typeof fetch;
  now?: () => Date;
}

export interface WebhookDeliveryResult {
  webhookId: string;
  deliveryId: string;
  status: 'success' | 'failed';
  attempts: number;
  statusCode: number | null;
  error: string | null;
}

export interface WebhookDispatchResult {
  enabled: boolean;
  attempted: number;
  delivered: number;
  failed: number;
  results: WebhookDeliveryResult[];
}

/**
 * Deliver one event to one webhook (with retry-once) and log the
 * outcome. `webhook.secret` must be loaded (select('+secret')).
 * Never throws.
 */
export async function deliverToWebhook(
  webhook: Pick<IWebhookDocument, '_id' | 'url' | 'secret'>,
  eventType: WebhookEventType,
  payload: Record<string, unknown>,
  deps: WebhookDispatchDeps = {},
): Promise<WebhookDeliveryResult> {
  const fetchFn = deps.fetchFn ?? fetch;
  const now = deps.now ?? (() => new Date());
  const deliveryId = randomUUID();
  const body = JSON.stringify({
    id: deliveryId,
    type: eventType,
    createdAt: now().toISOString(),
    data: payload,
  });

  let attempts = 0;
  let statusCode: number | null = null;
  let error: string | null = null;
  let status: 'success' | 'failed' = 'failed';

  while (attempts < MAX_ATTEMPTS) {
    attempts += 1;
    const timestamp = String(Math.floor(now().getTime() / 1000));
    try {
      const response = await fetchFn(webhook.url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': 'AgroMind-Webhooks/1.0',
          'X-AgroMind-Event': eventType,
          'X-AgroMind-Delivery': deliveryId,
          'X-AgroMind-Timestamp': timestamp,
          'X-AgroMind-Signature': signWebhookPayload(webhook.secret, timestamp, body),
        },
        body,
        signal: AbortSignal.timeout(DELIVERY_TIMEOUT_MS),
      });
      statusCode = response.status;
      if (response.ok) {
        status = 'success';
        error = null;
        break;
      }
      error = `Receiver responded ${response.status}`;
    } catch (caught) {
      statusCode = null;
      error = caught instanceof Error ? caught.message : String(caught);
    }
  }

  const result: WebhookDeliveryResult = {
    webhookId: String(webhook._id),
    deliveryId,
    status,
    attempts,
    statusCode,
    error: error ? error.slice(0, 500) : null,
  };

  try {
    await WebhookDelivery.create({
      webhook: webhook._id,
      eventType,
      deliveryId,
      status,
      attempts,
      statusCode,
      error: result.error,
      payload: JSON.parse(body) as Record<string, unknown>,
    });
    await Webhook.updateOne(
      { _id: webhook._id },
      { $set: { lastDeliveryAt: now(), lastStatus: status } },
    );
  } catch (caught) {
    logger.warn({ err: caught, webhookId: result.webhookId }, 'Webhook delivery log failed');
  }

  return result;
}

/**
 * Dispatch an event to every active webhook subscribed to it (honouring
 * the optional district scope). No-op unless WEBHOOKS_ENABLED is set
 * (or `force` for an explicit owner test). Never throws.
 */
export async function dispatchWebhookEvent(
  eventType: WebhookEventType,
  payload: Record<string, unknown>,
  deps: WebhookDispatchDeps & { force?: boolean } = {},
): Promise<WebhookDispatchResult> {
  const enabled = isWebhooksEnabled() || deps.force === true;
  if (!enabled) {
    return { enabled: false, attempted: 0, delivered: 0, failed: 0, results: [] };
  }
  try {
    const webhooks = await Webhook.find({ active: true, events: eventType }).select('+secret');
    const district = typeof payload.district === 'string' ? payload.district : null;
    const targets = webhooks.filter(
      (webhook) => !webhook.district || (district !== null && webhook.district === district),
    );
    const results = await Promise.all(
      targets.map((webhook) => deliverToWebhook(webhook, eventType, payload, deps)),
    );
    return {
      enabled: true,
      attempted: results.length,
      delivered: results.filter((r) => r.status === 'success').length,
      failed: results.filter((r) => r.status === 'failed').length,
      results,
    };
  } catch (caught) {
    logger.warn({ err: caught, eventType }, 'Webhook dispatch failed');
    return { enabled: true, attempted: 0, delivered: 0, failed: 0, results: [] };
  }
}
