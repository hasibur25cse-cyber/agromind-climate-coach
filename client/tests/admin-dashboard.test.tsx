import { act, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import AdminDashboardPage from '@/pages/admin/dashboard';
import { ApiError } from '@/lib/api';
import { changeAppLanguage } from '@/i18n';
import type { AdminAuditEntry, AdminStats, AdminSystemHealth } from '@/api/types';

const mockUseAdminStats = vi.fn();
const mockUseAdminSystemHealth = vi.fn();
const mockUseAdminAuditLog = vi.fn();
const mockUseAiStatus = vi.fn();

vi.mock('@/api/hooks', () => ({
  useAdminStats: (...args: unknown[]) => mockUseAdminStats(...args),
  useAdminSystemHealth: (...args: unknown[]) => mockUseAdminSystemHealth(...args),
  useAdminAuditLog: (...args: unknown[]) => mockUseAdminAuditLog(...args),
  useAiStatus: (...args: unknown[]) => mockUseAiStatus(...args),
  queryKeys: {
    adminStats: ['admin', 'stats'],
    adminHealth: ['admin', 'health'],
    aiStatus: ['system', 'ai-status'],
    adminAuditLog: (page: number, action?: string) => ['admin', 'audit-log', page, action ?? ''],
  },
}));

const stats: AdminStats = {
  generatedAt: '2026-01-02T10:00:00.000Z',
  users: { total: 13, farmers: 10, officers: 2, admins: 1, pendingOfficers: 1, newLast7Days: 3 },
  farms: { total: 4, districtsCovered: 3, withRiskData: 4, withoutRiskData: 0 },
  risks: {
    latestByLevel: { high: 2, moderate: 1, low: 1, unknown: 0 },
    farmsWithActiveAlerts: 2,
  },
  advice: { total: 7, last7Days: 5, escalated: 2 },
  feedback: { total: 6, followed: { yes: 3, partly: 2, no: 1 }, positiveRatePercent: 83 },
  knowledge: {
    sources: 10,
    verifiedSources: 8,
    chunks: 30,
    verifiedChunks: 25,
    chunkVerificationPercent: 83,
  },
  backtests: { total: 3 },
  support: { open: 2, inProgress: 1, total: 3 },
  weatherCache: { entries: 5, staleEntries: 1, newestFetchedAt: '2026-01-02T09:00:00.000Z' },
};

const health: AdminSystemHealth = {
  status: 'degraded',
  generatedAt: '2026-01-02T10:00:00.000Z',
  database: { status: 'connected', ready: true },
  uptimeSeconds: 3_725,
  version: '1.0.0',
  llm: { configured: false, provider: 'none', model: 'none' },
  knowledge: { sources: 10, verifiedSources: 8, chunks: 30, verifiedChunks: 25 },
  weatherCache: { entries: 5, staleEntries: 1, newestFetchedAt: '2026-01-02T09:00:00.000Z' },
};

const auditEntries: AdminAuditEntry[] = [
  {
    id: 'log-1',
    actor: 'admin-1',
    actorName: 'Admin',
    actorRole: 'admin',
    action: 'officer_approve',
    entity: 'user',
    entityId: 'target-123456',
    at: '2026-01-02T09:30:00.000Z',
  },
];

function renderDashboard() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <AdminDashboardPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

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

describe('Admin dashboard', () => {
  beforeEach(async () => {
    await act(async () => {
      await changeAppLanguage('en');
    });
    mockUseAdminStats.mockReturnValue(queryState());
    mockUseAdminSystemHealth.mockReturnValue(queryState());
    mockUseAdminAuditLog.mockReturnValue(queryState());
    mockUseAiStatus.mockReturnValue(queryState({ isPending: true }));
  });

  it('renders loading skeletons while queries are pending', () => {
    mockUseAdminStats.mockReturnValue(queryState({ isPending: true }));
    mockUseAdminSystemHealth.mockReturnValue(queryState({ isPending: true }));
    mockUseAdminAuditLog.mockReturnValue(queryState({ isPending: true }));

    const { container } = renderDashboard();

    expect(screen.getByRole('heading', { name: 'Admin dashboard' })).toBeInTheDocument();
    expect(container.querySelectorAll('.animate-pulse').length).toBeGreaterThan(0);
  });

  it('shows stats, health, pending officers and audit activity', () => {
    mockUseAdminStats.mockReturnValue(queryState({ data: stats }));
    mockUseAdminSystemHealth.mockReturnValue(queryState({ data: health }));
    mockUseAdminAuditLog.mockReturnValue(
      queryState({
        data: {
          data: auditEntries,
          pagination: { total: 1, page: 1, limit: 12, totalPages: 1, hasMore: false },
        },
      }),
    );

    renderDashboard();

    expect(screen.getByText('1 officers awaiting approval')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /Users/ }).length).toBeGreaterThan(0);
    expect(screen.getByText(/Farmer 10/)).toBeInTheDocument();
    expect(screen.getByText(/Extension officer 2/)).toBeInTheDocument();
    expect(screen.getAllByText('Degraded').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Officer approved').length).toBeGreaterThan(0);
    expect(screen.getByText(/Actor: Admin · Administrator/)).toBeInTheDocument();
    expect(screen.getByText(/Page 1 \/ 1/)).toBeInTheDocument();
    expect(screen.getByText('Not configured · none')).toBeInTheDocument();
    expect(screen.getByText('1h 2m')).toBeInTheDocument();
  });

  it('surfaces stats errors with a retry action', () => {
    const refetch = vi.fn();
    mockUseAdminStats.mockReturnValue(
      queryState({ error: new ApiError('Stats unavailable', 500, 'SERVER_ERROR'), refetch }),
    );
    mockUseAdminSystemHealth.mockReturnValue(queryState({ isPending: true }));
    mockUseAdminAuditLog.mockReturnValue(queryState({ isPending: true }));

    renderDashboard();

    expect(screen.getByText('The server had a problem. Try again in a moment.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Try again/i })).toBeInTheDocument();
  });
});
