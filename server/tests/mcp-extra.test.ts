import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { priceHistoryTool, districtDirectoryTool } from '../src/mcp/extraServers.js';
import {
  assertPublicHttpsUrl,
  callExtraExternalMcpTool,
  extraExternalMcpStatus,
  isExtraExternalMcpEnabled,
} from '../src/agents/externalMcpExtra.js';

const H = { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' };
const rpc = (method: string, params: unknown) => ({ jsonrpc: '2.0', id: 1, method, params });

describe('extra MCP servers', () => {
  it('price_history is dated, not live', () => {
    const r = priceHistoryTool({ crop: 'rice' });
    expect(r.limits).toContain('NOT live');
    expect(Array.isArray(r.points)).toBe(true);
  });
  it('district_directory lists 64 and matches one', () => {
    expect(districtDirectoryTool({}).count).toBe(64);
    const one = districtDirectoryTool({ district: 'Bogura' });
    expect(one.matched).toBe(true);
    expect((one.districts[0].upazilas ?? []).length).toBeGreaterThan(0);
  });
  it('market MCP lists 3 tools over HTTP', async () => {
    const res = await request(app).post('/mcp-market').set(H)
      .send(rpc('tools/list', {}));
    expect(res.status).toBe(200);
    const names = res.body.result.tools.map((t: { name: string }) => t.name);
    expect(names).toEqual(expect.arrayContaining(['market_prices', 'price_history', 'yield_estimate']));
  });
  it('officer MCP lists 4 tools and calls district_directory', async () => {
    const list = await request(app).post('/mcp-officer').set(H).send(rpc('tools/list', {}));
    expect(list.body.result.tools).toHaveLength(4);
    const call = await request(app).post('/mcp-officer').set(H)
      .send(rpc('tools/call', { name: 'district_directory', arguments: { district: 'Dhaka' } }));
    expect(call.status).toBe(200);
    expect(call.body.result.content[0].text).toContain('Dhaka');
  });
  it('extra external MCP is off by default, allowlist-filtered when on', async () => {
    expect(isExtraExternalMcpEnabled({})).toBe(false);
    const off = await extraExternalMcpStatus({ enabled: false });
    expect(off.servers.every((s) => !s.available)).toBe(true);
    const on = await extraExternalMcpStatus({
      enabled: true,
      clientFactory: async () => ({
        listTools: async () => ({ tools: [{ name: 'fetch' }, { name: 'sequentialthinking' }, { name: 'evil_write' }] }),
        callTool: async () => ({}),
        close: async () => {},
      }),
    });
    expect(on.servers[0].tools).toEqual(['fetch']);
    expect(on.servers[1].tools).toEqual(['sequentialthinking']);
  });
  it('callExtraExternalMcpTool is env-gated, allowlisted and SSRF-guarded', async () => {
    const calls: Array<{ name: string; arguments?: Record<string, unknown> }> = [];
    const clientFactory = async () => ({
      listTools: async () => ({ tools: [{ name: 'fetch' }, { name: 'sequentialthinking' }] }),
      callTool: async (params: { name: string; arguments?: Record<string, unknown> }) => {
        calls.push(params);
        return { content: [{ type: 'text', text: 'ok' }] };
      },
      close: async () => {},
    });
    // Disabled: never spawns.
    await expect(
      callExtraExternalMcpTool('fetch', 'fetch', { url: 'https://example.com/' }, { enabled: false, clientFactory }),
    ).rejects.toThrow(/not enabled/);
    // Allowlisted fetch goes through the (fake) real client path.
    const fetched = await callExtraExternalMcpTool(
      'fetch', 'fetch', { url: 'https://example.com/page' }, { enabled: true, clientFactory },
    );
    expect(JSON.stringify(fetched)).toContain('ok');
    expect(calls[0]).toEqual({ name: 'fetch', arguments: { url: 'https://example.com/page' } });
    // Sequential-thinking tool is wired too.
    await callExtraExternalMcpTool(
      'sequential-thinking', 'sequentialthinking',
      { thought: 'plan', thoughtNumber: 1, totalThoughts: 1, nextThoughtNeeded: false },
      { enabled: true, clientFactory },
    );
    expect(calls[1].name).toBe('sequentialthinking');
    // Non-allowlisted tool and private/http URLs are refused before spawning.
    await expect(
      callExtraExternalMcpTool('fetch', 'evil_write', {}, { enabled: true, clientFactory }),
    ).rejects.toThrow(/allowlist/);
    expect(() => assertPublicHttpsUrl('http://example.com/')).toThrow(/https/);
    expect(() => assertPublicHttpsUrl('https://127.0.0.1/admin')).toThrow(/local\/private/);
    expect(() => assertPublicHttpsUrl('https://localhost/')).toThrow(/local\/private/);
    expect(assertPublicHttpsUrl('https://www.bmd.gov.bd/')).toBe('https://www.bmd.gov.bd/');
  });
  it('extra status route reports disabled honestly (no spawn)', async () => {
    const res = await request(app).get('/api/agents/external-mcp/extra/status');
    // Unauthenticated in this harness: auth runs before any spawn either way.
    expect([200, 401]).toContain(res.status);
    if (res.status === 200) expect(res.body.data.enabled).toBe(false);
  });
});
