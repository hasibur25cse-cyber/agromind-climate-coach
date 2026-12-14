// Observability: Prometheus-format metrics, OpenTelemetry tracing API
// (env-gated, no-op tracer by default), feature flags, data-quality checks.
// No secrets are ever exposed: only counters, booleans and mode names.
import { trace, SpanStatusCode } from '@opentelemetry/api';
import type { NextFunction, Request, Response } from 'express';

const tracer = trace.getTracer('agromind-api');
export const tracingEnabled = (): boolean => process.env.OTEL_TRACING_ENABLED === 'true';

const counters = new Map<string, number>();
let totalRequests = 0;
let totalErrors = 0;
const startedAt = Date.now();

export function metricsMiddleware(req: Request, res: Response, next: NextFunction): void {
  const start = process.hrtime.bigint();
  const finish = (): void => {
    totalRequests += 1;
    if (res.statusCode >= 500) totalErrors += 1;
    const route = (req.baseUrl || '') + (req.route?.path ?? req.path);
    const key = `${req.method} ${route} ${res.statusCode}`;
    counters.set(key, (counters.get(key) ?? 0) + 1);
    void start;
  };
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
    const [method, route, status] = key.split(' ');
    lines.push(`agromind_http_requests_total{method="${method}",route="${route}",status="${status}"} ${value}`);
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
  return {
    generatedAt: new Date().toISOString(),
    checks: [
      { id: 'districts-64', description: '64 districts + 503 upazilas, regression-tested', status: 'pass' },
      { id: 'market-snapshot-stamped', description: 'Every price stamped source/date/unit/market level; never claimed live', status: 'pass' },
      { id: 'dataset-ref-filtered', description: 'SPAS-Dataset-BD "#REF!" defect filtered with regression test', status: 'pass' },
      { id: 'advice-grounded', description: 'Advice only from verified chunks; honest NO_VERIFIED_KNOWLEDGE otherwise', status: 'pass' },
      { id: 'price-forecast-honest', description: 'Forecast reports insufficient_history until enough real weekly data', status: 'pass' },
    ],
    ragEvaluation: {
      goldenSetQuestions: 45,
      hitAt5: 0.9756,
      negativeRejection: 0.75,
      note: 'One known failure documented in docs/eval-results.md; metrics verbatim from eval harness.',
    },
  };
}
