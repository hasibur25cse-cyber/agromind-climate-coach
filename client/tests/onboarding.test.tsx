import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import NewFarmPage from '@/pages/app/farm-new';
import { ThemeProvider } from '@/providers/ThemeProvider';
import { ToastProvider } from '@/providers/ToastProvider';
import { changeAppLanguage } from '@/i18n';

vi.mock('@/components/domain/MapView', () => ({
  default: () => <div data-testid="map" />,
}));

vi.mock('@/api/hooks', () => ({
  useDistricts: () => ({
    data: {
      source: 'test fixture',
      retrievedAt: '2026-01-01T00:00:00.000Z',
      districts: [
        {
          division: 'Dhaka',
          district: 'Dhaka',
          districtBn: 'ঢাকা',
          coordinates: { latitude: 23.8103, longitude: 90.4125 },
          upazilas: [{ name: 'Savar', nameBn: 'সাভার' }],
        },
      ],
    },
    isPending: false,
    error: null,
  }),
  useCreateFarm: () => ({ mutateAsync: vi.fn(), isPending: false, error: null }),
  // Round 2 B2: planning insights hooks — market unavailable hides the panel.
  useCropMarket: () => ({ data: undefined, isPending: false, isError: true, error: new Error('offline') }),
  useCropPestRisks: () => ({ data: undefined, isPending: false, isError: false, error: null }),
  useCropCatalog: () => ({
    data: [
      { key: 'rice', nameEn: 'Rice', nameBn: 'ধান' },
      { key: 'wheat', nameEn: 'Wheat', nameBn: 'গম' },
    ],
    isPending: false,
    error: null,
  }),
}));

function renderWizard() {
  return render(
    <ThemeProvider>
      <ToastProvider>
        <MemoryRouter>
          <NewFarmPage />
        </MemoryRouter>
      </ToastProvider>
    </ThemeProvider>,
  );
}

describe('farm onboarding wizard', () => {
  beforeEach(async () => {
    await changeAppLanguage('bn');
  });

  it('blocks the first step until farm name and location are provided', async () => {
    const user = userEvent.setup();
    renderWizard();

    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '1');
    await user.click(screen.getByRole('button', { name: 'পরবর্তী' }));

    expect(await screen.findByText('খামারের একটি নাম দিন।')).toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '1');
    expect(screen.getByTestId('map')).toBeInTheDocument();
  });

  it('advances to the crop step after a valid location', async () => {
    const user = userEvent.setup();
    renderWizard();

    await user.type(screen.getByLabelText(/খামারের নাম/), 'পাশের ধানক্ষেত');
    // Searchable district/upazila selects (issue 28): type English, pick Bangla.
    await user.type(screen.getByLabelText(/^জেলা/), 'dha');
    await user.click(await screen.findByRole('option', { name: 'ঢাকা' }));
    await waitFor(() => expect(screen.getByLabelText(/^উপজেলা/)).toBeEnabled());
    await user.type(screen.getByLabelText(/^উপজেলা/), 'sav');
    await user.click(await screen.findByRole('option', { name: 'সাভার' }));
    await user.click(screen.getByRole('button', { name: 'পরবর্তী' }));

    await waitFor(() => expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '2'));
    expect(screen.getByRole('heading', { name: 'কী চাষ করছেন?' })).toBeInTheDocument();
    expect(screen.getByLabelText(/ফসলের নাম/)).toBeInTheDocument();
  });

  it('requires a crop name on the second step', async () => {
    const user = userEvent.setup();
    renderWizard();

    await user.type(screen.getByLabelText(/খামারের নাম/), 'পাশের ধানক্ষেত');
    // Searchable district/upazila selects (issue 28): type English, pick Bangla.
    await user.type(screen.getByLabelText(/^জেলা/), 'dha');
    await user.click(await screen.findByRole('option', { name: 'ঢাকা' }));
    await waitFor(() => expect(screen.getByLabelText(/^উপজেলা/)).toBeEnabled());
    await user.type(screen.getByLabelText(/^উপজেলা/), 'sav');
    await user.click(await screen.findByRole('option', { name: 'সাভার' }));
    await user.click(screen.getByRole('button', { name: 'পরবর্তী' }));
    await waitFor(() => expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '2'));

    await user.click(screen.getByRole('button', { name: 'পরবর্তী' }));
    expect(await screen.findByText('ফসলের নাম দিন।')).toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '2');
  });
});
