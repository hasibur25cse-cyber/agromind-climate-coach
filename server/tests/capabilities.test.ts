import { describe, it, expect } from 'vitest';
import { buildCapabilities, buildOpenApi, CAPABILITIES } from '../src/services/capabilities.js';
describe('capabilities registry', () => {
  it('lists implemented tech and explicitly does not claim Graph RAG/fine-tuning', () => {
    const c = buildCapabilities();
    expect(c.count).toBe(CAPABILITIES.length);
    expect(c.capabilities.map(x=>x.id)).toContain('mcp-server');
    expect(c.notClaimed).toContain('Graph RAG');
    expect(JSON.stringify(c.capabilities)).not.toMatch(/Graph RAG implemented/i);
  });
  it('registers the audience MCP servers that are actually mounted', () => {
    const ids = buildCapabilities().capabilities.map((x) => x.id);
    expect(ids).toContain('mcp-extra-servers');
    const extra = CAPABILITIES.find((x) => x.id === 'mcp-extra-servers');
    expect(extra?.visibleAt).toContain('/mcp-market');
    expect(extra?.visibleAt).toContain('/mcp-officer');
  });
  it('openapi describes core endpoints with their real methods and paths', () => {
    const o = buildOpenApi() as any;
    expect(o.openapi).toBe('3.1.0');
    expect(o.paths['/api/system/capabilities'].get).toBeTruthy();
    // POST-only endpoints must not be described as GET (live GET is 405/404).
    expect(o.paths['/mcp'].post).toBeTruthy();
    expect(o.paths['/mcp'].get).toBeUndefined();
    expect(o.paths['/mcp-market'].post).toBeTruthy();
    expect(o.paths['/mcp-officer'].post).toBeTruthy();
    expect(o.paths['/api/embeddings'].post).toBeTruthy();
    expect(o.paths['/api/embeddings'].get).toBeUndefined();
    expect(o.paths['/api/system/graphql'].post).toBeTruthy();
    expect(o.paths['/api/system/ai-diagnostics'].get).toBeTruthy();
    expect(o.paths['/api/system/metrics'].get).toBeTruthy();
    // The snapshot lives at /api/market/crops; GET /api/market is a 404.
    expect(o.paths['/api/market/crops'].get).toBeTruthy();
    expect(o.paths['/api/market']).toBeUndefined();
  });
});
