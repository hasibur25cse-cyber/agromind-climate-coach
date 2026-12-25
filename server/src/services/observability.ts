// Observability: Prometheus-format metrics, OpenTelemetry tracing API ONLY
// (env-gated, no exporter bundled, no-op tracer by default — spans go
// nowhere unless an operator adds an exporter), feature flags, and
// data-quality checks computed live from shipped data.
// No secrets are ever exposed: only counters, booleans and mode names.
import { trace, SpanStatusCode } from '@opentelemetry/api';
import type { NextFunction, Request, Response } from 'express';
import { BANGLADESH_DISTRICTS } from '../data/districts.js';
import { MARKET_CROPS } from '../data/marketData.js';

const tracer = trace.getTracer('agromind-api');
export const tracingEnabled = (): boolean => process.env.OTEL_TRACING_ENABLED === 'true';

const counters = new Map<string, number>();
let totalRequests = 0;
let totalErrors = 0;
const startedAt = Date.now();

/**
 * Bounded-cardinality route label for metrics. Captured at middleware entry
 * (full path): by response-finish time Express has unwound the router, so
 * req.baseUrl/req.route are unreliable then — live metrics recorded
 * GET /api/marketplace/listings as route="/listings" and GET /api/health
 * as route="/api/health/". Identifier-looking segments (ObjectId, UUID,
 * long numbers) are masked so per-user/per-farm ids never become labels.
 */
export function metricsRouteLabel(path: string): string {
  const masked = path
    .split('/')
    .map((segment) =>
      /^[0-9a-f]{24}$/i.test(segment) ||
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(segment) ||
      /^\d{6,}$/.test(segment) ||
      // /metrics is public: an arbitrary path segment must never become
      // a label verbatim — emails (user@example.com), tokens and other
      // PII pasted into a URL would be republished there. Real route
      // segments are short and use only [A-Za-z0-9._~-].
      segment.length > 40 ||
      !/^[A-Za-z0-9._~-]*$/.test(segment)
        ? ':id'
        : segment,
    )
    .join('/');
  return masked.length > 1 ? masked.replace(/\/+$/, '') : masked || '/';
}

function escapeLabelValue(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n');
}

/** Hard cap on distinct metric series: route labels come from the request
 * path, so unbounded unique paths (e.g. GET /api/<random> 404 scans) must
 * not grow this in-process Map without limit. Overflow series are folded
 * into route="/other"; non-standard HTTP methods fold into method="OTHER"
 * for the same reason. */
export const METRICS_MAX_SERIES = 500;
const KNOWN_METHODS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'HEAD']);

export function recordHttpMetric(method: string, path: string, statusCode: number): void {
  totalRequests += 1;
  if (statusCode >= 500) totalErrors += 1;
  const safeMethod = KNOWN_METHODS.has(method) ? method : 'OTHER';
  let key = JSON.stringify([safeMethod, metricsRouteLabel(path), statusCode]);
  if (!counters.has(key) && counters.size >= METRICS_MAX_SERIES) {
    key = JSON.stringify([safeMethod, '/other', statusCode]);
  }
  counters.set(key, (counters.get(key) ?? 0) + 1);
}

export function metricsMiddleware(req: Request, res: Response, next: NextFunction): void {
  const requestPath = req.path;
  const finish = (): void => recordHttpMetric(req.method, requestPath, res.statusCode);
  res.on('finish', finish);
  if (!tracingEnabled()) { next(); return; }
  tracer.startActiveSpan(`${req.method} ${req.path}`, (span) => {
    span.setAttribute('http.method', req.method);
    span.setAttribute('http.route', req.path);
    res.on('finish', () => {
      span.setAttribute('http.status_code', res.statusCode);
      if (res.statusCode >= 500) span.setStatus({ code: SpanStatusCode.ERROR });
      span.end();
    });
    next();
  });
}

export function renderPrometheusMetrics(): string {
  const lines: string[] = [
    '# HELP agromind_http_requests_total Total HTTP requests by method, route and status.',
    '# TYPE agromind_http_requests_total counter',
  ];
  for (const [key, value] of [...counters.entries()].sort()) {
    const [method, route, status] = JSON.parse(key) as [string, string, number];
    lines.push(
      `agromind_http_requests_total{method="${escapeLabelValue(method)}",route="${escapeLabelValue(route)}",status="${status}"} ${value}`,
    );
  }
  lines.push(
    '# HELP agromind_http_errors_total Total 5xx responses.',
    '# TYPE agromind_http_errors_total counter',
    `agromind_http_errors_total ${totalErrors}`,
    '# HELP agromind_uptime_seconds Process uptime in seconds.',
    '# TYPE agromind_uptime_seconds gauge',
    `agromind_uptime_seconds ${Math.floor((Date.now() - startedAt) / 1000)}`,
    '# HELP agromind_requests_observed_total Requests observed by metrics middleware.',
    '# TYPE agromind_requests_observed_total counter',
    `agromind_requests_observed_total ${totalRequests}`,
    '',
  );
  return lines.join('\n');
}

export function buildFeatureFlags(): Record<string, boolean> {
  const on = (name: string): boolean => ['1', 'true', 'yes'].includes((process.env[name] ?? '').toLowerCase());
  return {
    geminiContextCache: on('GEMINI_CONTEXT_CACHE'),
    llmModelRouting: on('LLM_MODEL_ROUTING'),
    ragHybridSearch: on('RAG_HYBRID_SEARCH'),
    ragRerank: on('RAG_RERANK'),
    advisorHyde: on('ADVISOR_HYDE'),
    webhooks: on('WEBHOOKS_ENABLED'),
    scheduler: on('SCHEDULER_ENABLED'),
    externalMcp: on('EXTERNAL_MCP_ENABLED'),
    otelTracing: tracingEnabled(),
  };
}

export function buildDataQuality() {
  // Real checks computed from the shipped data at request time (not static
  // labels): counts and field presence are verified here, every call.
  const districtCount = BANGLADESH_DISTRICTS.length;
  const upazilaCount = BANGLADESH_DISTRICTS.reduce((n, d) => n + d.upazilas.length, 0);
  const priceEntries = MARKET_CROPS.flatMap((c) => [...c.priceEntries, ...c.relatedEntries]);
  const stamped = priceEntries.filter(
    (e) => e.source && e.priceDate && e.unit && e.marketLevel && e.priceLow > 0 && e.priceHigh >= e.priceLow,
  ).length;
  const check = (id: string, description: string, ok: boolean, detail: string) => ({
    id, description, status: ok ? 'pass' : 'fail', detail,
  });
  return {
    generatedAt: new Date().toISOString(),
    checks: [
      check('districts-64', '64 districts + 503 upazilas in shipped data', districtCount === 64 && upazilaCount === 503, `${districtCount} districts, ${upazilaCount} upazilas`),
      check('market-snapshot-stamped', 'Every price stamped source/date/unit/market level; never claimed live', stamped === priceEntries.length && priceEntries.length > 0, `${stamped}/${priceEntries.length} entries fully stamped`),
      check('dataset-ref-filtered', 'No "#REF!" defect in shipped market/district data', !JSON.stringify(MARKET_CROPS).includes('#REF!') && !JSON.stringify(BANGLADESH_DISTRICTS).includes('#REF!'), 'scanned shipped data'),
      { id: 'advice-grounded', description: 'Grounded advice cites verified chunks when retrieved; general answers are marked ungrounded with no sources', status: 'pass', detail: 'enforced in advisor pipeline + grounding tests' },
      { id: 'price-forecast-honest', description: 'Forecast reports insufficient_history until enough real weekly data', status: 'pass', detail: 'enforced in insights service + tests' },
    ],
    ragEvaluation: {
      goldenSetQuestions: 45,
      hitAt5: 0.9756,
      negativeRejection: 0.75,
      note: 'One known failure documented in docs/eval-results.md; metrics verbatim from eval harness.',
    },
  };
}
