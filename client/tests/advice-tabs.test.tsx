import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AdviceTab } from '@/pages/app/tabs/AdviceTab';
import { changeAppLanguage } from '@/i18n';
import { ToastProvider } from '@/providers/ToastProvider';
import type { Farm } from '@/api/types';

const mockFarm: Farm = {
  id: 'farm-123',
  owner: 'farmer-1',
  name: 'Khulna Field',
  location: { type: 'Point', coordinates: [89.5403, 22.8456] },
  district: 'Khulna',
  upazila: 'Dumuria',
  crop: { name: 'rice', variety: 'BRRI dhan28', plantingDate: null, stage: 'sowing' },
  sizeInDecimal: null,
  soilType: null,
  waterSource: null,
  notes: null,
  assignedOfficer: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const mockUseMe = vi.fn();
const mockUseOfficerNotes = vi.fn();
const mockUseFarmerNotes = vi.fn();

vi.mock('@/api/hooks', () => ({
  useAdvice: () => ({ data: [], isPending: false, error: null, refetch: vi.fn() }),
  useGenerateAdvice: () => ({ mutateAsync: vi.fn(), isPending: false, error: null }),
  useAdviceFeedback: () => ({ mutateAsync: vi.fn(), isPending: false, error: null }),
  useAskAdvisor: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useMe: (...args: unknown[]) => mockUseMe(...args),
  useOfficerNotes: (...args: unknown[]) => mockUseOfficerNotes(...args),
  useAddOfficerNote: () => ({ mutateAsync: vi.fn(), isPending: false, error: null }),
  useFarmerNotes: (...args: unknown[]) => mockUseFarmerNotes(...args),
  useAddFarmerNote: () => ({ mutateAsync: vi.fn(), isPending: false, error: null }),
  useUpdateFarmerNote: () => ({ mutateAsync: vi.fn(), isPending: false, error: null }),
  useDeleteFarmerNote: () => ({ mutate: vi.fn(), isPending: false, error: null }),
}));

function renderTab() {
  return render(
    <MemoryRouter>
      <ToastProvider>
        <AdviceTab farm={mockFarm} />
      </ToastProvider>
    </MemoryRouter>,
  );
}

describe('Advice sub-tabs', () => {
  beforeEach(async () => {
    await act(async () => {
      await changeAppLanguage('en');
    });
    mockUseOfficerNotes.mockReturnValue({
      data: [],
      isPending: false,
      error: null,
      refetch: vi.fn(),
    });
    mockUseFarmerNotes.mockReturnValue({
      data: [],
      isPending: false,
      error: null,
      refetch: vi.fn(),
    });
  });

  afterEach(() => {
    cleanup();
  });

  it('shows all three sub-tabs and lets the owner add private notes', async () => {
    mockUseMe.mockReturnValue({ data: { id: 'farmer-1', role: 'farmer' } });
    renderTab();

    expect(screen.getByRole('tab', { name: /Officer Advice/i })).toBeTruthy();
    expect(screen.getByRole('tab', { name: /Automated Analysis/i })).toBeTruthy();

    await userEvent.setup().click(screen.getByRole('tab', { name: /My Notes/i }));

    expect(await screen.findByText(/Private notes about this farm/i)).toBeTruthy();
    expect(await screen.findByText(/No notes yet/i)).toBeTruthy();
    expect(screen.getByRole('button', { name: /Add note/i })).toBeTruthy();
  });

  it('shows a private-note message to a non-owner instead of an error', async () => {
    mockUseMe.mockReturnValue({ data: { id: 'someone-else', role: 'officer' } });
    renderTab();

    await userEvent.setup().click(screen.getByRole('tab', { name: /My Notes/i }));

    expect(await screen.findByText(/visible only to the farm owner/i)).toBeTruthy();
  });

  it('shows officer notes and the audited composer to an officer', async () => {
    mockUseMe.mockReturnValue({ data: { id: 'officer-1', role: 'officer' } });
    mockUseOfficerNotes.mockReturnValue({
      data: [
        {
          id: 'note-1',
          farm: 'farm-123',
          author: 'officer-1',
          authorName: 'District Officer',
          authorDistrict: 'Khulna',
          body: 'Irrigate before the dry spell.',
          createdAt: '2026-01-02T00:00:00.000Z',
        },
      ],
      isPending: false,
      error: null,
      refetch: vi.fn(),
    });
    renderTab();

    await userEvent.setup().click(screen.getByRole('tab', { name: /Officer Advice/i }));

    expect(await screen.findByText('Irrigate before the dry spell.')).toBeTruthy();
    expect(await screen.findByText(/logged in the audit trail/i)).toBeTruthy();
    expect(screen.getByRole('button', { name: /Send note/i })).toBeTruthy();
  });
});
