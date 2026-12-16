import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import {
  buildAiStatus,
  registerAgentAvailability,
  registerMcpTools,
  resetAiStatusRegistry,
  PLANNED_MCP_TOOLS,
} from '../src/services/aiStatus.js';

const noPackages = () => false;

beforeEach(() => {
  resetAiStatusRegistry();
});

afterEach(() => {
  resetAiStatusRegistry();
});

describe('buildAiStatus (zero-env defaults)', () => {
  it('reports honest degraded modes when nothing is configured', () => {
    const status = buildAiStatus({}, { packageExists: noPackages });

    expect(status.llmProvider).toBe('gemini');
    expect(status.llmModel).toBe('gemini-3.8-flash');
    expect(status.tokenOptimization.cheapModel).toBe('gemini-3.5-flash-lite');
    expect(status.llmConfigured).toBe(false);
    // Default mirrors env.ts dispatch (Track 3): langgraph, not legacy.
    expect(status.advisorEngine).toBe('langgraph');
    expect(status.mcp).toEqual({
      enabled: false,
      httpPath: '/mcp',
      transports: ['streamable-http', 'stdio'],
      tools: [...PLANNED_MCP_TOOLS],
      servers: [
        {
          name: 'agromind-climate-coach',
          httpPath: '/mcp',
          tools: [...PLANNED_MCP_TOOLS],
        },
        {
          name: 'agromind-market-mcp',
          httpPath: '/mcp-market',
          tools: ['market_prices', 'price_history', 'yield_estimate'],
        },
        {
          name: 'agromind-officer-mcp',
          httpPath: '/mcp-officer',
          tools: ['district_directory', 'crop_recommendations', 'pest_risks', 'weather_forecast'],
        },
      ],
    });
    expect(status.agents.map((a) => a.id)).toEqual(['langgraph', 'mastra', 'google-adk']);
    // LangGraph is the default advisor engine, so it reports active even
    // when package detection is stubbed off; the others stay unavailable.
    expect(status.agents.find((a) => a.id === 'langgraph')).toMatchObject({
      available: true,
      active: true,
      source: 'advisor-engine',
    });
    expect(
      status.agents
        .filter((a) => a.id !== 'langgraph')
        .every((a) => !a.available && !a.active && a.source === 'none'),
    ).toBe(true);
    expect(status.ragMode).toBe('keyword');
    expect(status.cacheMode).toBe('memory');
    expect(status.objectStorage).toBe('mongodb-base64');
    expect(status.localLlm).toEqual({
      ollamaConfigured: false,
      benchmarkDoc: 'docs/local-llm-benchmark.md',
    });
    expect(status.version).toBe('1.0.0');
    expect(status.commit).toBeNull();
    expect(Number.isNaN(Date.parse(status.generatedAt))).toBe(false);
  });
});

describe('buildAiStatus (env-mode switching)', () => {
  it('flips every gated mode when its env var is set', () => {
    const status = buildAiStatus(
      {
        LLM_PROVIDER: 'gemini',
        LLM_MODEL: 'gemini-2.0-flash',
        LLM_API_KEY: 'test-key-not-a-real-secret',
        ADVISOR_ENGINE: 'langgraph',
        MCP_ENABLED: 'true',
        DATABASE_URL: 'postgres://localhost:5432/agromind',
        REDIS_URL: 'redis://localhost:6379',
        B2_ENDPOINT: 'https://s3.us-west-004.backblazeb2.com',
        B2_ACCESS_KEY_ID: 'key-id',
        B2_SECRET_ACCESS_KEY: 'secret',
        B2_BUCKET: 'agromind-media',
        B2_PUBLIC_URL: 'https://photos.example.com',
        OLLAMA_BASE_URL: 'http://localhost:11434',
        RENDER_GIT_COMMIT: 'abc1234',
      },
      { packageExists: noPackages },
    );

    expect(status.llmConfigured).toBe(true);
    expect(status.llmModel).toBe('gemini-3.8-flash'); // stale retired env value is skipped
    expect(status.advisorEngine).toBe('langgraph');
    expect(status.mcp.enabled).toBe(true);
    expect(status.ragMode).toBe('vector(pgvector)');
    expect(status.cacheMode).toBe('redis');
    expect(status.objectStorage).toBe('b2');
    expect(status.localLlm.ollamaConfigured).toBe(true);
    expect(status.commit).toBe('abc1234');
    const langgraph = status.agents.find((a) => a.id === 'langgraph');
    expect(langgraph).toMatchObject({ available: true, active: true, source: 'advisor-engine' });
    // Secrets / connection strings are never echoed back.
    const serialized = JSON.stringify(status);
    expect(serialized).not.toContain('test-key-not-a-real-secret');
    expect(serialized).not.toContain('postgres://');
    expect(serialized).not.toContain('redis://');
    expect(serialized).not.toContain('localhost:11434');
  });

  it('treats blank and false-y env values as not configured', () => {
    const status = buildAiStatus(
      {
        DATABASE_URL: '  ',
        REDIS_URL: '',
        MCP_ENABLED: 'false',
        LANGGRAPH_ENABLED: '0',
        ADVISOR_ENGINE: 'not-a-real-engine',
      },
      { packageExists: noPackages },
    );
    expect(status.ragMode).toBe('keyword');
    expect(status.cacheMode).toBe('memory');
    expect(status.mcp.enabled).toBe(false);
    // Unknown engine value falls back to the real default (langgraph).
    expect(status.advisorEngine).toBe('langgraph');
    expect(status.agents.find((a) => a.id === 'langgraph')?.available).toBe(true);
  });

  it('never reports Mastra/ADK as the advisor engine (env.ts rejects those values)', () => {
    for (const engine of ['mastra', 'google-adk']) {
      const status = buildAiStatus({ ADVISOR_ENGINE: engine }, { packageExists: () => true });
      expect(status.advisorEngine).toBe('langgraph');
      expect(status.agents.find((a) => a.id === engine)?.active).toBe(false);
      expect(status.agents.find((a) => a.id === 'langgraph')?.active).toBe(true);
    }
  });

  it('detects agents from env flags and installed packages', () => {
    const status = buildAiStatus(
      { MASTRA_ENABLED: '1' },
      { packageExists: (pkg) => pkg === '@google/adk' },
    );
    expect(status.agents.find((a) => a.id === 'mastra')).toMatchObject({
      available: true,
      active: false,
      source: 'env',
    });
    expect(status.agents.find((a) => a.id === 'google-adk')).toMatchObject({
      available: true,
      source: 'dependency',
    });
    // LangGraph still reports available: it is the default advisor engine.
    expect(status.agents.find((a) => a.id === 'langgraph')).toMatchObject({
      available: true,
      active: true,
      source: 'advisor-engine',
    });
  });

  it('honours registry registrations from other tracks', () => {
    registerMcpTools(['crop_recommendations', 'soil_health'], { enabled: true });
    registerAgentAvailability('mastra', true);

    const status = buildAiStatus({}, { packageExists: noPackages });
    expect(status.mcp.enabled).toBe(true);
    expect(status.mcp.tools).toContain('soil_health');
    expect(status.agents.find((a) => a.id === 'mastra')).toMatchObject({
      available: true,
      source: 'registered',
    });
  });
});

describe('GET /api/system/ai-status', () => {
  const ENV_KEYS = [
    'ADVISOR_ENGINE',
    'MCP_ENABLED',
    'DATABASE_URL',
    'REDIS_URL',
    'OLLAMA_BASE_URL',
    'B2_BUCKET',
    'GEMINI_API_KEY',
  ] as const;
  const saved = new Map<string, string | undefined>();

  beforeEach(() => {
    for (const key of ENV_KEYS) {
      saved.set(key, process.env[key]);
      delete process.env[key];
    }
  });

  afterEach(() => {
    for (const key of ENV_KEYS) {
      const value = saved.get(key);
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  it('is public and returns the full status shape', async () => {
    const res = await request(app).get('/api/system/ai-status');

    expect(res.status).toBe(200);
    expect(res.body.llmProvider).toBeTruthy();
    // env.ts only allows legacy|langgraph; Mastra/ADK are separate agents.
    expect(['legacy', 'langgraph']).toContain(res.body.advisorEngine);
    expect(res.body.mcp.servers.map((s: { httpPath: string }) => s.httpPath)).toEqual([
      '/mcp',
      '/mcp-market',
      '/mcp-officer',
    ]);
    expect(res.body.mcp.httpPath).toBe('/mcp');
    expect(res.body.mcp.transports).toEqual(['streamable-http', 'stdio']);
    expect(res.body.mcp.tools).toEqual(expect.arrayContaining([...PLANNED_MCP_TOOLS]));
    expect(res.body.agents).toHaveLength(3);
    expect(res.body.ragMode).toBe('keyword');
    expect(res.body.cacheMode).toBe('memory');
    expect(res.body.objectStorage).toBe('mongodb-base64');
    expect(res.body.localLlm.benchmarkDoc).toBe('docs/local-llm-benchmark.md');
    expect(res.body.version).toBe('1.0.0');
  });

  it('reflects env changes at request time', async () => {
    process.env.DATABASE_URL = 'postgres://localhost:5432/agromind';
    // Vector mode also needs an embedding key (getStorageModes truth).
    process.env.GEMINI_API_KEY = 'test-embedding-key';
    process.env.REDIS_URL = 'redis://localhost:6379';
    process.env.ADVISOR_ENGINE = 'langgraph';

    const res = await request(app).get('/api/system/ai-status');

    expect(res.status).toBe(200);
    expect(res.body.ragMode).toBe('vector(pgvector)');
    expect(res.body.cacheMode).toBe('redis');
    expect(res.body.advisorEngine).toBe('langgraph');
    expect(JSON.stringify(res.body)).not.toContain('postgres://');
  });
});
