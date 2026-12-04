import { act, cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AdviceTab } from '@/pages/app/tabs/AdviceTab';
import { RiskCards } from '@/components/domain/RiskCards';
import { ApiError } from '@/lib/api';
import { changeAppLanguage } from '@/i18n';
import { ToastProvider } from '@/providers/ToastProvider';
import type { Farm, RiskSnapshot } from '@/api/types';

const mockFarm: Farm = {
  id: 'farm-123',
  owner: 'user-1',
  name: 'সোনার বাংলা ধানক্ষেত',
  location: { type: 'Point', coordinates: [90.4125, 23.8103] },
  district: 'Dhaka',
  upazila: 'Savar',
  crop: {
    name: 'rice',
    variety: 'BRRI dhan28',
    plantingDate: null,
    stage: null, // intentionally unset stage
  },
  sizeInDecimal: null,
  soilType: null,
  waterSource: null,
  notes: null,
  assignedOfficer: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const mockUseAdvice = vi.fn();
const mockUseGenerateAdvice = vi.fn();
const mockUseAdviceFeedback = vi.fn();

vi.mock('@/api/hooks', () => ({
  useAdvice: (...args: unknown[]) => mockUseAdvice(...args),
  useGenerateAdvice: (...args: unknown[]) => mockUseGenerateAdvice(...args),
  useAdviceFeedback: (...args: unknown[]) => mockUseAdviceFeedback(...args),
  useAskAdvisor: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useMe: () => ({
    data: { id: 'user-1', role: 'farmer' },
    isPending: false,
    error: null,
  }),
  useOfficerNotes: () => ({ data: [], isPending: false, error: null, refetch: vi.fn() }),
  useAddOfficerNote: () => ({ mutateAsync: vi.fn(), isPending: false, error: null }),
  useFarmerNotes: () => ({ data: [], isPending: false, error: null, refetch: vi.fn() }),
  useAddFarmerNote: () => ({ mutateAsync: vi.fn(), isPending: false, error: null }),
  useUpdateFarmerNote: () => ({ mutateAsync: vi.fn(), isPending: false, error: null }),
  useDeleteFarmerNote: () => ({ mutate: vi.fn(), isPending: false, error: null }),
}));

function renderAdviceTab(farm: Farm = mockFarm) {
  return render(
    <MemoryRouter>
      <ToastProvider>
        <AdviceTab farm={farm} />
      </ToastProvider>
    </MemoryRouter>,
  );
}

describe('Honest Empty & Unavailable States in UI (Rule 1 & Rule 3)', () => {
  beforeEach(async () => {
    await act(async () => {
      await changeAppLanguage('bn');
    });
    mockUseAdvice.mockReturnValue({
      data: [],
      isPending: false,
      error: null,
      refetch: vi.fn(),
    });
    mockUseGenerateAdvice.mockReturnValue({
      mutateAsync: vi.fn(),
      isPending: false,
      error: null,
    });
    mockUseAdviceFeedback.mockReturnValue({
      mutateAsync: vi.fn(),
      isPending: false,
      error: null,
    });
  });

  it('renders honest NO_ACTIVE_RISK empty state without fabricated advice', async () => {
    // When advice generation returns 409 NO_ACTIVE_RISK
    const noActiveRiskError = new ApiError(
      'No moderate or high risk is currently active for this farm.',
      409,
      'NO_ACTIVE_RISK',
    );

    mockUseGenerateAdvice.mockReturnValue({
      mutateAsync: vi.fn(),
      isPending: false,
      error: noActiveRiskError,
    });

    renderAdviceTab();

    // Verify Bangla honest explanation is displayed
    expect(
      screen.getByText('এই খামারে এখন কোনো মধ্যম বা উচ্চ জলবায়ু ঝুঁকি নেই, তাই পরামর্শ তৈরি করা হয়নি।'),
    ).toBeInTheDocument();

    // Verify no fabricated action items or fake recommendations are shown
    expect(screen.queryByText(/actionNumber/i)).not.toBeInTheDocument();
    expect(screen.getByText('এখনো কোনো পরামর্শ নেই')).toBeInTheDocument();

    // Verify English translation when language switched
    await act(async () => {
      await changeAppLanguage('en');
    });
    cleanup();
    renderAdviceTab();
    expect(
      screen.getByText('No moderate or high climate risk is active for this farm, so no advice was generated.'),
    ).toBeInTheDocument();
  });

  it('renders honest NO_VERIFIED_KNOWLEDGE error without inventing advice', async () => {
    // When advice generation returns 409 NO_VERIFIED_KNOWLEDGE
    const noKnowledgeError = new ApiError(
      'No verified agronomic knowledge chunk matched the farm risk context.',
      409,
      'NO_VERIFIED_KNOWLEDGE',
    );

    mockUseGenerateAdvice.mockReturnValue({
      mutateAsync: vi.fn(),
      isPending: false,
      error: noKnowledgeError,
    });

    renderAdviceTab();

    // Honest refusal message: no guessing, no fabricated agronomy
    expect(
      screen.getByText('এই ফসল, ঝুঁকি ও পর্যায়ের জন্য যাচাইকৃত সূত্র এখনো নেই। অনুমান করে পরামর্শ দেওয়া হয় না।'),
    ).toBeInTheDocument();

    // Switch to English and verify honesty
    await act(async () => {
      await changeAppLanguage('en');
    });
    cleanup();
    renderAdviceTab();
    expect(
      screen.getByText('Verified sources are not yet available for this crop, risk and stage. We do not guess.'),
    ).toBeInTheDocument();
  });

  it('renders honest unknown state for cold_wave when crop stage is not set (cold_wave-no-stage)', async () => {
    await act(async () => {
      await changeAppLanguage('bn');
    });

    // Risk snapshot where cold_wave has no stage defined
    const snapshotWithColdWaveNoStage: RiskSnapshot = {
      farmId: 'farm-123',
      computedAt: '2026-10-23T12:00:00.000Z',
      missingRiskTypes: [],
      risks: [
        {
          riskType: 'cold_wave',
          level: 'unknown',
          score: null, // Honest null, not fabricated
          explanation: 'ফসল বৃদ্ধির পর্যায় (crop.stage) নির্ধারিত নেই; শৈত্যপ্রবাহের সুনির্দিষ্ট প্রভাব নির্ণয় করা যায়নি।',
          inputs: {
            reason: 'ফসল বৃদ্ধির পর্যায় (crop.stage) অনুপস্থিত',
            tmin: 9.5,
            dataCompletenessPct: 100,
          },
          ruleVersion: '1.0.0',
          confidence: 'moderate',
          dataSources: [
            {
              name: 'NASA POWER',
              type: 'weather',
              retrievedAt: '2026-10-23T12:00:00.000Z',
              url: 'https://power.larc.nasa.gov/api',
            },
          ],
        },
      ],
    };

    render(
      <ToastProvider>
        <RiskCards snapshot={snapshotWithColdWaveNoStage} />
      </ToastProvider>,
    );

    // Verify Risk title and Unknown level badge are rendered
    expect(screen.getByText('ঠান্ডা প্রবাহ')).toBeInTheDocument();
    expect(screen.getAllByText('তথ্য নেই').length).toBeGreaterThanOrEqual(1);

    // Score is null/not fabricated, displaying —
    expect(screen.getAllByText('—').length).toBeGreaterThanOrEqual(1);

    // Verify honest explanation is rendered in UI
    expect(
      screen.getByText('ফসল বৃদ্ধির পর্যায় (crop.stage) নির্ধারিত নেই; শৈত্যপ্রবাহের সুনির্দিষ্ট প্রভাব নির্ণয় করা যায়নি।'),
    ).toBeInTheDocument();

    // Verify provenance is attributed to NASA POWER
    expect(screen.getByText('NASA POWER')).toBeInTheDocument();
  });
});
