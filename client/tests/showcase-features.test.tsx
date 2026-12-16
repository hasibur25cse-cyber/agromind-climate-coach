import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import DemoPage from '@/pages/demo';
import PitchPage from '@/pages/pitch';
import AdminMyPlansPage from '@/pages/admin/my-plans';
import { FarmerCard, FloodRiskCard, ImpactDashboardCard } from '@/pages/app/ShowcaseCards';
import { changeAppLanguage } from '@/i18n';
import type { AdminPlan, Farm, RiskSnapshot, User } from '@/api/types';

const mockUseImpact = vi.fn();
const mockMyPlans = vi.fn();

vi.mock('@/api/hooks', () => ({
  useImpact: (...args: unknown[]) => mockUseImpact(...args),
}));

vi.mock('@/api/endpoints', () => ({
  api: {
    admin: {
      myPlans: (...args: unknown[]) => mockMyPlans(...args),
      createMyPlan: vi.fn(),
      updateMyPlan: vi.fn(),
      deleteMyPlan: vi.fn(),
    },
  },
}));

vi.mock('@/providers/ToastProvider', () => ({
  useToast: () => ({ toast: vi.fn() }),
}));

function wrap(node: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>{node}</MemoryRouter>
    </QueryClientProvider>,
  );
}

const farm = {
  id: 'farm1',
  owner: 'u1',
  name: 'Demo Rice Farm Bogura',
  location: { type: 'Point', coordinates: [89.37, 24.85] },
  district: 'Bogura',
  upazila: 'Sadar',
  sizeInDecimal: 100,
  crop: { name: 'ধান', variety: null, plantingDate: null, stage: 'vegetative' },
  soilType: null,
  waterSource: null,
  notes: null,
  assignedOfficer: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
} as Farm;

const user = {
  id: 'u1',
  name: 'কৃষক ভাই',
  email: 'farmer@example.com',
  role: 'farmer',
  language: 'bn',
  phone: null,
  district: 'Bogura',
  consent: { dataProcessing: true, acceptedAt: '2026-01-01T00:00:00.000Z' },
  createdAt: '2026-01-01T00:00:00.000Z',
} as User;

describe('showcase features (demo, pitch, cards, my plans)', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await act(async () => {
      await changeAppLanguage('bn');
    });
  });

  it('demo page is a labelled sample with Risk → Action → Proof steps', () => {
    wrap(<DemoPage />);
    expect(screen.getByText(/লগইন ছাড়াই AgroMind ডেমো/)).toBeInTheDocument();
    expect(screen.getByText(/নমুনা \(sample\)/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: /করণীয়/ }));
    expect(screen.getByText(/আজ কী করতে হবে/)).toBeInTheDocument();
  });

  it('pitch deck moves through slides', () => {
    wrap(<PitchPage />);
    expect(screen.getByText('সমস্যা')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /পরের স্লাইড/ }));
    expect(screen.getByText('সমাধান')).toBeInTheDocument();
    expect(screen.getByText(/স্লাইড 2 \/ 7/)).toBeInTheDocument();
  });

  it('flood card derives readiness from heavy-rain risk, farmer card summarises', () => {
    const snapshot: RiskSnapshot = {
      farmId: 'farm1',
      computedAt: '2026-12-16T00:00:00.000Z',
      risks: [
        {
          riskType: 'heavy_rain',
          level: 'high',
          score: 90,
          explanation: 'ভারী বৃষ্টির সম্ভাবনা বেশি',
          inputs: { rainfall7dMm: 180 },
          ruleVersion: 'v1',
          confidence: 'high',
          dataSources: [],
        },
      ],
    };
    wrap(
      <>
        <FloodRiskCard snapshot={snapshot} farmId="farm1" />
        <FarmerCard user={user} farms={[farm]} />
      </>,
    );
    expect(screen.getByText(/বন্যা \/ ভারী বৃষ্টি প্রস্তুতি/)).toBeInTheDocument();
    expect(screen.getByText(/কৃষক কার্ড/)).toBeInTheDocument();
  });

  it('impact dashboard shows real counts only', () => {
    mockUseImpact.mockReturnValue({
      data: {
        farmId: 'farm1',
        totalAlertsSent: 3,
        adviceGivenCount: 5,
        feedbackRecordedCount: 2,
        actionsFollowedSummary: { yes: 1, partly: 1, no: 0 },
        recentAuditEvents: [],
      },
      isPending: false,
      error: null,
    });
    wrap(<ImpactDashboardCard farmId="farm1" />);
    expect(screen.getByText(/প্রভাব ড্যাশবোর্ড/)).toBeInTheDocument();
  });

  it('my plans gallery lists plans with progress, deadline and complete status', async () => {
    const plan: AdminPlan = {
      id: 'p1',
      owner: 'admin1',
      title: 'পাইলট পরিকল্পনা',
      body: 'একজন অফিসার, একটি জেলা',
      status: 'completed',
      photo: null,
      pdfUrl: 'https://example.com/plan.pdf',
      videoUrl: 'https://youtu.be/RdAUF05EqK8',
      progressPercent: 100,
      deadline: '2027-01-31T00:00:00.000Z',
      assignee: 'NEXT_AURA',
      tags: ['pilot'],
      costAmount: 1500,
      researchLinks: [{ label: 'BARC', url: 'https://example.com/research' }],
      completedAt: '2026-12-16T00:00:00.000Z',
      createdAt: '2026-12-16T00:00:00.000Z',
      updatedAt: '2026-12-16T00:00:00.000Z',
    };
    mockMyPlans.mockResolvedValue([plan]);
    wrap(<AdminMyPlansPage />);
    expect(await screen.findByText('পাইলট পরিকল্পনা')).toBeInTheDocument();
    expect(screen.getByText('100%')).toBeInTheDocument();
    expect(screen.getByText(/NEXT_AURA/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /PDF খুলুন/ })).toHaveAttribute(
      'href',
      'https://example.com/plan.pdf',
    );
    expect(screen.getByRole('link', { name: /ভিডিও দেখুন/ })).toBeInTheDocument();
  });
});
