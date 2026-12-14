import { act, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AiStatusCard } from '@/components/domain/AiStatusCard';
import { ApiError } from '@/lib/api';
import { changeAppLanguage } from '@/i18n';
import type { AiStatus } from '@/api/types';

const mockUseAiStatus = vi.fn();

vi.mock('@/api/hooks', () => ({
  useAiStatus: (...args: unknown[]) => mockUseAiStatus(...args),
}));

const zeroEnvStatus: AiStatus = {
  llmProvider: 'gemini',
  llmModel: 'gemini-1.5-flash',
  llmConfigured: false,
  advisorEngine: 'legacy',
  mcp: {
    enabled: false,
    httpPath: '/mcp',
    transports: ['streamable-http', 'stdio'],
    tools: ['crop_recommendations', 'market_prices', 'weather_forecast', 'pest_risks', 'yield_estimate'],
  },
  agents: [
    { id: 'langgraph', label: 'LangGraph', available: false, active: false, source: 'none', envVar: 'LANGGRAPH_ENABLED' },
    { id: 'mastra', label: 'Mastra', available: false, active: false, source: 'none', envVar: 'MASTRA_ENABLED' },
    { id: 'google-adk', label: 'Google ADK', available: false, active: false, source: 'none', envVar: 'GOOGLE_ADK_ENABLED' },
  ],
  ragMode: 'keyword',
  tokenOptimization: { geminiContextCache: false, cheapModelRouting: false, cheapModel: 'gemini-2.5-flash-lite', historyWindowTurns: 6 },
  ragUpgrades: { hybridSearch: false, hyde: false, rerank: 'off', semanticDedupThreshold: 0.95, semanticChunking: false },
  cacheMode: 'memory',
  objectStorage: 'mongodb-base64',
  localLlm: { ollamaConfigured: false, benchmarkDoc: 'docs/local-llm-benchmark.md' },
  integrations: {
    externalMcp: { enabled: false, server: '@modelcontextprotocol/server-filesystem', transport: 'stdio' },
    webhooks: { dispatchEnabled: false },
    embeddings: { configured: false, endpoint: '/api/embeddings' },
    sse: { enabled: true, path: '/api/events/stream' },
  },
  version: '1.0.0',
  commit: null,
  generatedAt: '2026-01-02T10:00:00.000Z',
};

function queryState(overrides: Record<string, unknown> = {}) {
  return {
    data: undefined,
    isPending: false,
    isFetching: false,
    error: null,
    refetch: vi.fn(),
    ...overrides,
  };
}

describe('AiStatusCard', () => {
  beforeEach(async () => {
    await act(async () => {
      await changeAppLanguage('bn');
    });
  });

  it('shows honest gated labels in Bangla for the zero-env state', () => {
    mockUseAiStatus.mockReturnValue(queryState({ data: zeroEnvStatus }));

    render(<AiStatusCard />);

    expect(screen.getByText('AI সিস্টেম স্ট্যাটাস')).toBeInTheDocument();
    expect(screen.getByText(/gemini · gemini-1\.5-flash/)).toBeInTheDocument();
    expect(screen.getByText('প্রচলিত (legacy) ইঞ্জিন')).toBeInTheDocument();
    // MCP tools are labelled planned, never live, while disabled.
    expect(screen.getByText(/MCP এখনো চালু নয়/)).toBeInTheDocument();
    expect(screen.getByText('crop_recommendations')).toBeInTheDocument();
    expect(screen.getByText('কীওয়ার্ড মোড — pgvector চালু করতে DATABASE_URL লাগবে')).toBeInTheDocument();
    expect(screen.getByText('মেমোরি ক্যাশ — Redis চালু করতে REDIS_URL লাগবে')).toBeInTheDocument();
    expect(screen.getByText('MongoDB base64 — B2 চালু করতে B2_* সেটিং লাগবে')).toBeInTheDocument();
    expect(screen.getByText('Ollama সেট করা নেই — OLLAMA_BASE_URL লাগবে')).toBeInTheDocument();
    expect(screen.getByText(/LANGGRAPH_ENABLED/)).toBeInTheDocument();
  });

  it('shows enabled modes in English when subsystems are configured', async () => {
    await act(async () => {
      await changeAppLanguage('en');
    });
    mockUseAiStatus.mockReturnValue(
      queryState({
        data: {
          ...zeroEnvStatus,
          llmConfigured: true,
          advisorEngine: 'langgraph',
          mcp: { ...zeroEnvStatus.mcp, enabled: true },
          agents: zeroEnvStatus.agents.map((agent) =>
            agent.id === 'langgraph'
              ? { ...agent, available: true, active: true, source: 'advisor-engine' as const }
              : agent,
          ),
          ragMode: 'vector(pgvector)',
          cacheMode: 'redis',
          objectStorage: 'b2',
          localLlm: { ollamaConfigured: true, benchmarkDoc: 'docs/local-llm-benchmark.md' },
          commit: 'abc1234def',
        } satisfies AiStatus,
      }),
    );

    render(<AiStatusCard />);

    expect(screen.getByText('AI system status')).toBeInTheDocument();
    expect(screen.getByText('Vector mode (pgvector) is on')).toBeInTheDocument();
    expect(screen.getByText('Redis cache is on')).toBeInTheDocument();
    expect(screen.getByText('Backblaze B2 is on')).toBeInTheDocument();
    expect(screen.getByText('Ollama is configured')).toBeInTheDocument();
    expect(screen.getByText('In use now')).toBeInTheDocument();
    expect(screen.queryByText(/planned names/)).not.toBeInTheDocument();
  });

  it('renders loading skeletons and an error state with retry', () => {
    mockUseAiStatus.mockReturnValue(queryState({ isPending: true }));
    const { container, rerender } = render(<AiStatusCard />);
    expect(container.querySelectorAll('.animate-pulse').length).toBeGreaterThan(0);

    const refetch = vi.fn();
    mockUseAiStatus.mockReturnValue(
      queryState({ error: new ApiError('Status unavailable', 500, 'SERVER_ERROR'), refetch }),
    );
    rerender(<AiStatusCard />);
    expect(screen.getByRole('button', { name: /আবার চেষ্টা|Try again/i })).toBeInTheDocument();
  });
});
