import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../src/app.js';

let clientDir: string;
let app: ReturnType<typeof createApp>;

beforeAll(() => {
  clientDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agromind-spa-'));
  fs.mkdirSync(path.join(clientDir, 'assets'), { recursive: true });
  fs.writeFileSync(
    path.join(clientDir, 'index.html'),
    '<!doctype html><html><body><div id="root">spa-shell</div></body></html>',
  );
  fs.writeFileSync(path.join(clientDir, 'assets', 'app.js'), 'console.log("asset");');
  fs.writeFileSync(path.join(clientDir, 'sw.js'), 'self.addEventListener("install", () => {});');
  app = createApp({ serveClient: true, clientDistPath: clientDir });
});

afterAll(() => {
  fs.rmSync(clientDir, { recursive: true, force: true });
});

describe('production SPA serving', () => {
  it('serves the SPA shell for a non-API client route', async () => {
    const res = await request(app).get('/about-ai');

    expect(res.status).toBe(200);
    expect(res.text).toContain('spa-shell');
    expect(res.headers['cache-control']).toBe('no-cache');
  });

  it('serves the SPA shell for a nested authenticated route', async () => {
    const res = await request(app).get('/app/farms/example?tab=advice');

    expect(res.status).toBe(200);
    expect(res.text).toContain('spa-shell');
  });

  it('serves built assets with immutable caching', async () => {
    const res = await request(app).get('/assets/app.js');

    expect(res.status).toBe(200);
    expect(res.text).toContain('asset');
    expect(res.headers['cache-control']).toContain('immutable');
  });

  it('serves the service worker without long-lived caching', async () => {
    const res = await request(app).get('/sw.js');

    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-cache');
  });

  it('does not affect API routes', async () => {
    const res = await request(app).get('/api/geo/districts');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });

  it('returns the JSON 404 for unknown API routes instead of the SPA shell', async () => {
    const res = await request(app).get('/api/does-not-exist');

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
    expect(res.text).not.toContain('spa-shell');
  });

  it('returns the JSON 404 for unknown MCP sub-paths instead of the SPA shell', async () => {
    for (const p of ['/mcp/foo', '/mcp-market/foo', '/mcp-officer/foo']) {
      const res = await request(app).get(p);
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('NOT_FOUND');
      expect(res.text).not.toContain('spa-shell');
    }
  });

  it('does not return the SPA shell for a missing asset', async () => {
    const res = await request(app).get('/assets/missing.js');

    expect(res.status).toBe(404);
    expect(res.text).not.toContain('spa-shell');
  });
});
