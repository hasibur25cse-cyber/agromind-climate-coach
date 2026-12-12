import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { app } from '../src/app.js';
import { env } from '../src/config/env.js';
import { User } from '../src/models/User.js';
import {
  ExternalMcpService,
  isExternalMcpEnabled,
  type ExternalMcpClientLike,
} from '../src/agents/externalMcp.js';

/**
 * External MCP consumption (Round 3 track C): env gating, read-only
 * allowlist, path scoping and graceful absence, using a fake MCP client
 * (the real stdio spawn is exercised by `npm run mcp:external-smoke`).
 */

function fakeClient(): ExternalMcpClientLike & {
  calls: Array<{ name: string; arguments?: Record<string, unknown> }>;
} {
  const calls: Array<{ name: string; arguments?: Record<string, unknown> }> = [];
  return {
    calls,
    async listTools() {
      return {
        tools: [
          { name: 'list_directory', description: 'List a directory' },
          { name: 'read_text_file', description: 'Read a file' },
          { name: 'write_file', description: 'Write a file (must be filtered out)' },
          { name: 'edit_file', description: 'Edit a file (must be filtered out)' },
          { name: 'move_file', description: 'Move a file (must be filtered out)' },
        ],
      };
    },
    async callTool(params) {
      calls.push(params);
      return {
        content: [{ type: 'text', text: `result of ${params.name}` }],
      };
    },
    async close() {},
  };
}

describe('External MCP service', () => {
  it('is disabled unless EXTERNAL_MCP_ENABLED is truthy', () => {
    expect(isExternalMcpEnabled({})).toBe(false);
    expect(isExternalMcpEnabled({ EXTERNAL_MCP_ENABLED: 'false' })).toBe(false);
    expect(isExternalMcpEnabled({ EXTERNAL_MCP_ENABLED: 'true' })).toBe(true);
    expect(isExternalMcpEnabled({ EXTERNAL_MCP_ENABLED: '1' })).toBe(true);
  });

  it('reports enabled:false and never spawns when disabled', async () => {
    const factory = vi.fn(async () => fakeClient());
    const service = new ExternalMcpService({ enabled: false, clientFactory: factory });
    const status = await service.status();
    expect(status.enabled).toBe(false);
    expect(status.available).toBe(false);
    expect(status.transport).toBe('stdio');
    expect(factory).not.toHaveBeenCalled();
    await expect(service.callTool('list_directory', {})).rejects.toThrow(/not enabled/);
  });

  it('exposes only read-only tools from the external server', async () => {
    const service = new ExternalMcpService({
      enabled: true,
      docsDir: '/tmp/agromind-docs',
      clientFactory: async () => fakeClient(),
    });
    const status = await service.status();
    expect(status.available).toBe(true);
    expect(status.tools.map((tool) => tool.name)).toEqual(['list_directory', 'read_text_file']);
  });

  it('rejects write tools even if the server offers them', async () => {
    const service = new ExternalMcpService({
      enabled: true,
      docsDir: '/tmp/agromind-docs',
      clientFactory: async () => fakeClient(),
    });
    await expect(service.callTool('write_file', { path: '/tmp/agromind-docs/x.md' })).rejects.toThrow(
      /allowlist/,
    );
  });

  it('rejects paths outside the scoped docs directory', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agromind-mcp-docs-'));
    const service = new ExternalMcpService({
      enabled: true,
      docsDir: dir,
      clientFactory: async () => fakeClient(),
    });
    await expect(service.readDoc('../secret.txt')).rejects.toThrow(/outside/);
    await expect(service.callTool('read_text_file', { path: '/etc/passwd' })).rejects.toThrow(
      /outside/,
    );
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('reads a doc through the external client', async () => {
    const client = fakeClient();
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agromind-mcp-docs-'));
    fs.writeFileSync(path.join(dir, 'AGENT_FRAMEWORKS.md'), '# docs');
    const service = new ExternalMcpService({
      enabled: true,
      docsDir: dir,
      clientFactory: async () => client,
    });
    const text = await service.readDoc('AGENT_FRAMEWORKS.md');
    expect(text).toBe('result of read_text_file');
    expect(client.calls.at(-1)?.arguments?.path).toBe(path.join(dir, 'AGENT_FRAMEWORKS.md'));
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('degrades honestly when the external server cannot start', async () => {
    const service = new ExternalMcpService({
      enabled: true,
      docsDir: '/tmp/agromind-docs',
      clientFactory: async () => {
        throw new Error('spawn failed');
      },
    });
    const status = await service.status();
    expect(status.enabled).toBe(true);
    expect(status.available).toBe(false);
    expect(status.error).toContain('spawn failed');
    expect(status.tools).toEqual([]);
  });
});

describe('External MCP routes', () => {
  const user = {
    id: '65f1a2b3c4d5e6f7a8b9c0d9',
    role: 'farmer',
    email: 'farmer@agromind.local',
    district: 'Dhaka',
  };
  const token = jwt.sign(
    { userId: user.id, role: user.role, email: user.email },
    env.JWT_SECRET,
  );

  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(User, 'findById').mockResolvedValue(user as never);
    delete process.env.EXTERNAL_MCP_ENABLED;
  });

  afterEach(() => {
    delete process.env.EXTERNAL_MCP_ENABLED;
  });

  it('status requires authentication', async () => {
    const res = await request(app).get('/api/agents/external-mcp/status');
    expect(res.status).toBe(401);
  });

  it('status honestly reports disabled with zero env', async () => {
    const res = await request(app)
      .get('/api/agents/external-mcp/status')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.data.enabled).toBe(false);
    expect(res.body.data.available).toBe(false);
    expect(res.body.data.server).toBe('@modelcontextprotocol/server-filesystem');
    expect(res.body.data.transport).toBe('stdio');
  });

  it('read-doc is officer/admin only', async () => {
    const res = await request(app)
      .post('/api/agents/external-mcp/read-doc')
      .set('Authorization', `Bearer ${token}`)
      .send({ relativePath: 'AGENT_FRAMEWORKS.md' });
    expect(res.status).toBe(403);
  });
});
