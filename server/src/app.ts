import express, { Express, NextFunction, Request, Response } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { pinoHttp } from 'pino-http';
import fs from 'node:fs';
import path from 'node:path';
import type { ServerResponse } from 'node:http';
import { fileURLToPath } from 'node:url';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { redactPiiText } from './config/redact.js';
import { requestIdMiddleware } from './middleware/requestId.js';
import { errorHandler } from './middleware/errorHandler.js';
import { apiRateLimiter } from './middleware/rateLimiter.js';
import { healthRoutes } from './routes/health.routes.js';
import { systemRoutes } from './routes/system.routes.js';
import { metricsMiddleware } from './services/observability.js';
import { authRoutes } from './routes/auth.routes.js';
import { farmRoutes } from './routes/farm.routes.js';
import { cropCareRoutes } from './routes/cropCare.routes.js';
import { ledgerRoutes } from './routes/ledger.routes.js';
import { riskRoutes } from './routes/risk.routes.js';
import { adviceRoutes } from './routes/advice.routes.js';
import { backtestRoutes } from './routes/backtest.routes.js';
import { rotationRoutes } from './routes/rotation.routes.js';
import { fertilizerRoutes } from './routes/fertilizer.routes.js';
import { noteRoutes } from './routes/notes.routes.js';
import { impactRoutes } from './routes/impact.routes.js';
import { officerRoutes } from './routes/officer.routes.js';
import { adminRoutes } from './routes/admin.routes.js';
import { adminPlansRoutes } from './routes/adminPlans.routes.js';
import { adminVectorRoutes } from './routes/adminVector.routes.js';
import { geoRoutes } from './routes/geo.routes.js';
import { meRoutes } from './routes/me.routes.js';
import { advisorRoutes } from './routes/advisor.routes.js';
import { assistantRoutes } from './routes/assistant.routes.js';
import { supportRoutes } from './routes/support.routes.js';
import { farmMessageRoutes } from './routes/messages.routes.js';
import { marketRoutes } from './routes/market.routes.js';
import { yieldRoutes } from './routes/yield.routes.js';
import { pestRoutes } from './routes/pest.routes.js';
import { communityRoutes } from './routes/community.routes.js';
import { weatherRoutes } from './routes/weather.routes.js';
import { pushRoutes } from './routes/push.routes.js';
import { mcpHttpRoutes } from './mcp/http.js';
import { marketplaceRoutes } from './routes/marketplace.routes.js';
import { farmCardsRoutes } from './routes/farmCards.routes.js';
import { marketMcpHttpRoutes, officerMcpHttpRoutes } from './mcp/extraServers.js';
import { registerMcpTools } from './services/aiStatus.js';
import { agentsRoutes } from './routes/agents.routes.js';
import { farmReportMarkdownRoutes, formatsRoutes } from './routes/formats.routes.js';
import { embeddingsRoutes } from './routes/embeddings.routes.js';
import { webhooksRoutes } from './routes/webhooks.routes.js';
import { eventsRoutes } from './routes/events.routes.js';
import { notificationRoutes } from './routes/notifications.routes.js';
import { savedRoutes } from './routes/saved.routes.js';
import { clientErrorRoutes } from './routes/clientErrors.routes.js';

interface CreateAppOptions {
  serveClient?: boolean;
  clientDistPath?: string;
  /**
   * Number of trusted reverse-proxy hops (Express `trust proxy`).
   * Defaults to 1 in production (Render terminates TLS and forwards the
   * real client in X-Forwarded-For) and off elsewhere, so a directly
   * exposed dev server cannot have its rate-limit IP spoofed via that
   * header. Without this, every production user shared the proxy's IP
   * bucket in all rate limiters (see middleware/rateLimiter.ts).
   */
  trustProxy?: boolean | number;
}

/** CORS origins never carry a trailing slash; a CLIENT_URL pasted with
 * one (https://app.example.com/) would silently never match. */
export function normalizeOrigin(origin: string): string {
  return origin.trim().replace(/\/+$/, '');
}

const moduleDir = path.dirname(fileURLToPath(import.meta.url));

function resolveClientDist(): string | null {
  const candidates = [
    path.resolve(process.cwd(), 'client', 'dist'),
    path.resolve(process.cwd(), '..', 'client', 'dist'),
    path.resolve(moduleDir, '..', '..', 'client', 'dist'),
    path.resolve(moduleDir, '..', '..', '..', 'client', 'dist'),
  ];
  return candidates.find((candidate) => fs.existsSync(path.join(candidate, 'index.html'))) ?? null;
}

function setStaticHeaders(res: ServerResponse, filePath: string): void {
  const base = path.basename(filePath);
  if (
    base === 'index.html' ||
    base === 'sw.js' ||
    base === 'manifest.webmanifest' ||
    base === 'theme-init.js'
  ) {
    res.setHeader('Cache-Control', 'no-cache');
  } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  }
}

export function createApp(options: CreateAppOptions = {}): Express {
  const app = express();
  const trustProxy = options.trustProxy ?? (env.NODE_ENV === 'production' ? 1 : false);
  if (trustProxy !== false) app.set('trust proxy', trustProxy);
  const serveClient = options.serveClient ?? env.NODE_ENV === 'production';
  const clientDist = serveClient ? (options.clientDistPath ?? resolveClientDist()) : null;

  const configuredOrigins = env.CLIENT_URL.split(',')
    .map(normalizeOrigin)
    .filter(Boolean);
  const allowedOrigins = new Set(
    env.NODE_ENV === 'production'
      ? configuredOrigins
      : [...configuredOrigins, 'http://localhost:5173', 'http://127.0.0.1:5173'],
  );
  const httpsOrigins = configuredOrigins.every((origin) => origin.startsWith('https://'));

  // Security headers & CORS
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          // OpenStreetMap tiles are loaded directly by Leaflet in the browser.
          'img-src': ["'self'", 'data:', 'https://*.tile.openstreetmap.org'],
          // Keep local HTTP production previews working; enable when CLIENT_URL is HTTPS.
          'upgrade-insecure-requests': httpsOrigins ? [] : null,
        },
      },
    }),
  );
  app.use(
    cors({
      origin: (origin, callback) => callback(null, !origin || allowedOrigins.has(origin)),
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      // MCP Streamable HTTP clients send MCP-Protocol-Version (and, in
      // stateful setups, Mcp-Session-Id / Last-Event-Id) — allow them so
      // browser-based MCP hosts are not blocked by CORS preflight.
      allowedHeaders: [
        'Content-Type',
        'Authorization',
        'X-Request-Id',
        'MCP-Protocol-Version',
        'Mcp-Session-Id',
        'Last-Event-Id',
      ],
      exposedHeaders: ['Mcp-Session-Id'],
    }),
  );

  // Request identification & structured request logging (no headers or cookies logged)
  app.use(requestIdMiddleware);
  app.use(metricsMiddleware);
  app.use(
    pinoHttp({
      logger,
      genReqId: (req) => (req as Request).id ?? 'unknown',
      customProps: (req) => ({ requestId: (req as Request).id }),
      autoLogging: {
        ignore: (req) => req.url === '/api/health' || req.url?.startsWith('/api/health?') === true,
      },
      serializers: {
        // URL query strings can carry emails/tokens — scrub before logging
        // (the logger's deep sanitizer is the second layer; see redact.ts).
        req: (req) => ({ method: req.method, url: redactPiiText(req.url ?? ''), remoteAddress: req.remoteAddress }),
        res: (res) => ({ statusCode: res.statusCode }),
      },
    }),
  );

  // Request parsing
  app.use(cookieParser());

  // CSRF origin guard. Production auth cookies are SameSite=None (the
  // Vercel client and Render API are cross-site), so the browser WILL
  // attach the cookie to cross-site form posts; CORS alone only stops
  // the attacker reading the response, not the state change itself
  // (e.g. a urlencoded POST to /api/farms or DELETE /api/me). Browsers
  // always send Origin on mutating cross-site requests, so: for a
  // mutating request that carries the auth cookie (ambient authority —
  // `authenticate` prefers the cookie even over a Bearer header) or
  // targets /api/auth/* (login CSRF), a present Origin/Referer must be
  // an allowed CORS origin or this API's own host (same-origin SPA).
  // No Origin at all means a non-browser client (curl/MCP/tests),
  // which has no ambient cookie authority to abuse. Bearer-only
  // requests are untouched.
  const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (!MUTATING_METHODS.has(req.method)) return next();
    const hasCookieToken =
      typeof req.cookies?.token === 'string' && req.cookies.token.length > 0;
    // Explicit Bearer with no cookie: no ambient authority, never CSRF.
    if (!hasCookieToken && req.headers.authorization?.startsWith('Bearer ')) return next();
    if (!hasCookieToken && !req.path.startsWith('/api/auth/')) return next();
    let origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
    if (!origin && typeof req.headers.referer === 'string') {
      try {
        origin = new URL(req.headers.referer).origin;
      } catch {
        origin = undefined;
      }
    }
    if (!origin) return next();
    if (allowedOrigins.has(normalizeOrigin(origin))) return next();
    try {
      const originHost = new URL(origin).host;
      const forwardedHost =
        typeof req.headers['x-forwarded-host'] === 'string'
          ? req.headers['x-forwarded-host'].split(',')[0].trim()
          : undefined;
      if (originHost && (originHost === req.headers.host || originHost === forwardedHost)) {
        return next();
      }
    } catch {
      // Unparseable Origin (e.g. the literal "null" from a sandboxed
      // iframe) is never an allowed origin.
    }
    res.status(403).json({
      success: false,
      error: {
        code: 'CSRF_ORIGIN_MISMATCH',
        message: 'Request origin is not allowed for this action.',
        requestId: req.id,
      },
    });
  });
  // Community posts can carry a base64 photo (validated server-side, ~2 MB
  // decoded cap), so this path gets a larger JSON body limit than the rest
  // of the API. This parser runs first for /api/community; the global parser
  // below then skips those requests.
  app.use('/api/community', express.json({ limit: '4mb' }));
  // Photo diagnosis likewise carries a base64 image (validated server-side,
  // ~2 MB decoded cap), so it gets the same larger JSON body limit.
  app.use('/api/assistant', express.json({ limit: '4mb' }));
  // Marketplace listings likewise carry an optional base64 photo (same
  // ~2 MB decoded cap in marketplace.routes.ts); without this the global
  // 1 MB parser 413-rejected any photo over ~750 KB despite the 2 MB cap.
  app.use('/api/marketplace', express.json({ limit: '4mb' }));
  // Admin plan gallery likewise carries an optional base64 photo.
  app.use('/api/admin/my-plans', express.json({ limit: '4mb' }));
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));

  // Global rate limiter on API endpoints
  app.use('/api', apiRateLimiter);

  // Health and System Diagnostics
  app.use('/api/health', healthRoutes);
  app.use('/api/system', systemRoutes);

  // Domain API Routes
  app.use('/api/auth', authRoutes);
  app.use('/api/farms', farmRoutes);
  app.use('/api/farms', cropCareRoutes);
  app.use('/api/farms', ledgerRoutes);
  app.use('/api/farms', riskRoutes);
app.use('/api/farms', backtestRoutes);
  app.use('/api/farms', rotationRoutes);
  app.use('/api/farms', fertilizerRoutes);
app.use('/api/farms', noteRoutes);
  app.use('/api/farms', farmMessageRoutes);
  app.use('/api/farms', impactRoutes);
  app.use('/api', adviceRoutes);
  app.use('/api/officer', officerRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api/admin/my-plans', adminPlansRoutes);
  app.use('/api/admin/vector-store', adminVectorRoutes);
  app.use('/api/geo', geoRoutes);
  app.use('/api/me', meRoutes);
  app.use('/api/advisor', advisorRoutes);
  app.use('/api/assistant', assistantRoutes);
  app.use('/api/support', supportRoutes);
  app.use('/api/market', marketRoutes);
  app.use('/api/yield', yieldRoutes);
  app.use('/api/pests', pestRoutes);
  app.use('/api/community', communityRoutes);
  app.use('/api/weather', weatherRoutes);
  app.use('/api/push', pushRoutes);
  app.use('/api/agents', agentsRoutes);
  // Round-3 track D format exports: Markdown farm report + JSONL/YAML.
  app.use('/api/farms', farmReportMarkdownRoutes);
  app.use('/api/formats', formatsRoutes);
  // Round 3 track C (additive): embeddings model-serving, outbound
  // webhooks (dispatch env-gated), SSE live notifications.
  app.use('/api/embeddings', embeddingsRoutes);
  app.use('/api/webhooks', webhooksRoutes);
  app.use('/api/events', eventsRoutes);
  app.use('/api/notifications', notificationRoutes);
  app.use('/api/saved', savedRoutes);
  app.use('/api/client-errors', clientErrorRoutes);

  // MCP server (Streamable HTTP, stateless, read-only public agriculture
  // data — see src/mcp/README.md). Mounted outside /api so MCP clients
  // connect to a clean /mcp URL; it has its own rate limiter.
  app.use('/api/marketplace', marketplaceRoutes);
  app.use('/api/farms', farmCardsRoutes);
  app.use('/mcp', mcpHttpRoutes);
  app.use('/mcp-market', marketMcpHttpRoutes);
  app.use('/mcp-officer', officerMcpHttpRoutes);
  // Integration: report the real mounted MCP tools in ai-status.
  registerMcpTools(
    ['crop_recommendations', 'market_prices', 'weather_forecast', 'pest_risks', 'yield_estimate', 'marketplace_listings'],
    { enabled: true },
  );

  // In production, serve the built SPA from the same origin. Development keeps
  // the Vite dev server and proxy in charge of the client.
  if (serveClient) {
    if (!clientDist) {
      logger.warn('Client build not found; production SPA serving is disabled.');
    } else {
      app.use(express.static(clientDist, { index: false, setHeaders: setStaticHeaders }));
      app.get('*', (req: Request, res: Response, next: NextFunction) => {
        if (req.path === '/api' || req.path.startsWith('/api/')) return next();
        // MCP endpoints are machine APIs, not SPA routes: an unknown
        // /mcp* sub-path must get the JSON 404, not the HTML shell.
        if (/^\/mcp(-market|-officer)?(\/|$)/.test(req.path)) return next();
        if (req.path.startsWith('/assets/') || path.extname(req.path)) return next();
        res.sendFile(
          path.join(clientDist, 'index.html'),
          { cacheControl: false, headers: { 'Cache-Control': 'no-cache' } },
          (error) => {
            if (error) next(error);
          },
        );
      });
    }
  }

  // 404 Not Found Handler
  app.use((req: Request, res: Response) => {
    res.status(404).json({
      success: false,
      error: {
        code: 'NOT_FOUND',
        // req.path, not originalUrl: never echo the query string back
        // (it can carry tokens/emails the caller pasted into a URL).
        message: `Endpoint ${req.method} ${req.path} not found`,
        requestId: req.id,
      },
    });
  });

  // Centralized Error Handling
  app.use(errorHandler);

  return app;
}

export const app = createApp();
