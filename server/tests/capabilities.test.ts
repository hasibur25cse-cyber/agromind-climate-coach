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
  it('openapi describes core endpoints', () => {
    const o = buildOpenApi() as any;
    expect(o.openapi).toBe('3.1.0');
    expect(o.paths['/api/system/capabilities']).toBeTruthy();
    expect(o.paths['/mcp']).toBeTruthy();
  });
});
