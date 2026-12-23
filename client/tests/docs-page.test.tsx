import { act, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import DocsPage from '@/pages/docs';
import { ApiError } from '@/lib/api';
import { changeAppLanguage } from '@/i18n';
import type { AiStatus } from '@/api/types';

const mockUseAiStatus = vi.fn();
const mockUseCapabilities = vi.fn();

vi.mock('@/api/hooks', () => ({
  useAiStatus: (...args: unknown[]) => mockUseAiStatus(...args),
  useCapabilities: (...args: unknown[]) => mockUseCapabilities(...args),
}));

const liveStatus: AiStatus = {
  llmProvider: 'gemini',
  llmModel: 'gemini-3.8-flash',
  llmConfigured: true,
  advisorEngine: 'langgraph',
  mcp: {
    enabled: true,
    httpPath: '/mcp',
    transports: ['streamable-http', 'stdio'],
    tools: [
      'crop_recommendations',
      'market_prices',
      'weather_forecast',
      'pest_risks',
      'yield_estimate',
    ],
  },
  agents: [
    {
      id: 'langgraph',
      label: 'LangGraph',
      available: true,
      active: true,
      source: 'advisor-engine',
      envVar: 'LANGGRAPH_ENABLED',
    },
    {
      id: 'mastra',
      label: 'Mastra',
      available: false,
      active: false,
      source: 'none',
      envVar: 'MASTRA_ENABLED',
    },
    {
      id: 'google-adk',
      label: 'Google ADK',
      available: false,
      active: false,
      source: 'none',
      envVar: 'GOOGLE_ADK_ENABLED',
    },
  ],
  ragMode: 'keyword',
  tokenOptimization: { geminiContextCache: false, cheapModelRouting: false, cheapModel: 'gemini-3.5-flash-lite', historyWindowTurns: 6 },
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

function renderDocs() {
  return render(
    <MemoryRouter initialEntries={['/docs']}>
      <DocsPage />
    </MemoryRouter>,
  );
}

describe('DocsPage (/docs)', () => {
  beforeEach(async () => {
    mockUseCapabilities.mockReturnValue(
      queryState({
        data: {
          generatedAt: '2026-12-14T00:00:00.000Z',
          count: 2,
          capabilities: [
            { id: 'a', name: 'A', category: 'API', visibleAt: '/docs', honestNote: '' },
            { id: 'b', name: 'B', category: 'RAG', visibleAt: '/docs', honestNote: '' },
          ],
          notClaimed: ['Graph RAG'],
        },
      }),
    );
    await act(async () => {
      await changeAppLanguage('bn');
    });
  });

  it('renders pitch, canvas, proposed pricing and the live status in Bangla', () => {
    mockUseAiStatus.mockReturnValue(queryState({ data: liveStatus }));

    const { container } = renderDocs();

    // Pitch with honest starting point (no paying customers claimed).
    expect(screen.getByRole('heading', { name: 'AgroMind, সহজ ভাষায়' })).toBeInTheDocument();
    expect(screen.getByText(/এখনো কোনো টাকা-দেওয়া গ্রাহক নেই/)).toBeInTheDocument();
    expect(screen.getByText('প্রায় ২ কোটি')).toBeInTheDocument();

    // All eight anchored sections exist.
    for (const id of ['pitch', 'tour', 'tech', 'live', 'canvas', 'pricing', 'market', 'roadmap']) {
      expect(container.querySelector(`#${id}`), `missing #${id}`).not.toBeNull();
    }

    // Business Model Canvas: all nine blocks.
    for (const title of [
      'গ্রাহক শ্রেণি',
      'মূল্য প্রস্তাব',
      'চ্যানেল',
      'গ্রাহক সম্পর্ক',
      'আয়ের ধারা',
      'মূল সম্পদ',
      'মূল কাজ',
      'মূল অংশীদার',
      'খরচের কাঠামো',
    ]) {
      expect(screen.getByText(title)).toBeInTheDocument();
    }

    // Pricing: farmer free, paid tiers labelled proposed in Bangla numerals.
    expect(screen.getByText('৳০')).toBeInTheDocument();
    expect(screen.getByText('৳১,৫০০')).toBeInTheDocument();
    expect(screen.getByText('৳৫,০০০')).toBeInTheDocument();
    expect(screen.getAllByText('প্রস্তাবিত').length).toBeGreaterThanOrEqual(2);

    // Live dashboard reflects the (mocked) real endpoint payload.
    expect(screen.getByText(/gemini · gemini-3\.8-flash/)).toBeInTheDocument();
    expect(screen.getByText('crop_recommendations')).toBeInTheDocument();
    expect(screen.getByText('yield_estimate')).toBeInTheDocument();
  });

  it('shows honest loading and error states for the live panel', () => {
    mockUseAiStatus.mockReturnValue(queryState({ isPending: true }));
    const { container, rerender } = renderDocs();
    expect(container.querySelectorAll('.animate-pulse').length).toBeGreaterThan(0);

    const refetch = vi.fn();
    mockUseAiStatus.mockReturnValue(
      queryState({ error: new ApiError('Status unavailable', 500, 'SERVER_ERROR'), refetch }),
    );
    rerender(
      <MemoryRouter initialEntries={['/docs']}>
        <DocsPage />
      </MemoryRouter>,
    );
    expect(screen.getByRole('button', { name: /আবার চেষ্টা|Try again/i })).toBeInTheDocument();
    // The rest of the page still renders while the live panel errors.
    expect(
      screen.getByRole('heading', { name: 'Business Model Canvas' }),
    ).toBeInTheDocument();
  });

  it('renders in English with proposed labels', async () => {
    await act(async () => {
      await changeAppLanguage('en');
    });
    mockUseAiStatus.mockReturnValue(queryState({ data: liveStatus }));

    renderDocs();

    expect(
      screen.getByRole('heading', { name: 'AgroMind, explained plainly' }),
    ).toBeInTheDocument();
    expect(screen.getAllByText(/no paying customers yet/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('৳1,500')).toBeInTheDocument();
    expect(screen.getAllByText('Proposed').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('Customer segments')).toBeInTheDocument();
    expect(screen.getByText('Cost structure')).toBeInTheDocument();
  });
});
