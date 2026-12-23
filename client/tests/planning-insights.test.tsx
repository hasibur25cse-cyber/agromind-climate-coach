import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CropPlanningInsights } from '@/pages/app/CropPlanningInsights';
import { changeAppLanguage } from '@/i18n';

vi.mock('@/api/hooks', () => ({
  useCropYield: () => ({ data: null }),
  useCropMarket: (key: string | null) =>
    key === 'rice'
      ? {
          data: {
            key: 'rice',
            nameEn: 'Rice',
            nameBn: 'ধান',
            imageSlug: null,
            latestPrice: {
              item: 'Rice (medium)',
              itemBn: 'চাল (মাঝারি)',
              low: 1450,
              high: 1550,
              currency: 'BDT',
              unit: 'maund',
              marketLevel: 'wholesale' as const,
              market: 'Dhaka',
              source: 'DAM',
              sourceUrl: 'https://dam.gov.bd',
              priceDate: '2026-12-08',
            },
            demandNow: {
              level: 'high' as const,
              note: { en: 'Strong demand in city markets.', bn: 'শহরের বাজারে চাহিদা বেশি।' },
            },
            estimate: {
              isEstimate: true as const,
              basePrice: null,
              horizons: [
                { monthsAhead: 2, direction: 'up', low: 1500, high: 1650, unit: 'maund' },
                { monthsAhead: 3, direction: 'up', low: 1550, high: 1750, unit: 'maund' },
              ],
              confidence: 'low' as const,
              methodNote: 'Based on last season price pattern.',
            },
            exportInfo: {
              group: 'Rice',
              groupValueUSD: 1200000,
              topDestinations: [{ country: 'UAE', valueUSD: 500000 }],
              generalNote: {
                en: 'Bangladesh mainly exports aromatic rice in small volumes.',
                bn: 'বাংলাদেশ মূলত অল্প পরিমাণে সুগন্ধি চাল রপ্তানি করে।',
              },
              fiscalYear: 'FY2024-25',
            },
          },
          isPending: false,
          isError: false,
        }
      : { data: undefined, isPending: false, isError: true },
  useCropPestRisks: (key: string | null) => ({
    data: key
      ? {
          crop: key,
          cropName: 'Rice',
          cropNameBn: 'ধান',
          pests: [
            {
              name: 'Stem borer',
              nameBn: 'মাজরা পোকা',
              window: 'Tillering to panicle initiation',
              windowBn: 'কুশি ছাড়া থেকে থোড় আসা পর্যন্ত',
              note: 'Look for dead hearts.',
              noteBn: 'মরা কুশি খেয়াল করুন।',
            },
          ],
          weatherRisks: [
            { type: 'heavy_rain' as const, note: 'Flooding risk.', noteBn: 'প্লাবনের ঝুঁকি।' },
          ],
        }
      : undefined,
    isPending: false,
    isError: false,
  }),
}));

describe('CropPlanningInsights (Round 2, point 9)', () => {
  beforeEach(async () => {
    await changeAppLanguage('en');
  });

  it('shows the market panel with price, demand and a labelled estimate', () => {
    render(<CropPlanningInsights cropKey="rice" />);
    expect(screen.getByText('Market outlook')).toBeTruthy();
    expect(screen.getByText(/1,450/)).toBeTruthy();
    expect(screen.getByText(/Demand now/)).toBeTruthy();
    expect(screen.getByText('Estimate')).toBeTruthy();
    expect(screen.getByText(/Based on last season price pattern/)).toBeTruthy();
  });

  it('hides the market panel silently when the market call fails', () => {
    render(<CropPlanningInsights cropKey="wheat" />);
    expect(screen.queryByText('Market outlook')).toBeNull();
    // The risks button is still available.
    expect(screen.getByRole('button', { name: /View risks/ })).toBeTruthy();
  });

  it('opens pest and weather risks from the View risks button', async () => {
    const user = userEvent.setup();
    render(<CropPlanningInsights cropKey="rice" />);
    await user.click(screen.getByRole('button', { name: /View risks/ }));
    expect(await screen.findByText('Stem borer')).toBeTruthy();
    expect(screen.getByText(/Tillering to panicle initiation/)).toBeTruthy();
    expect(screen.getByText(/Heavy rain/)).toBeTruthy();
    expect(screen.getByText(/agriculture officer/)).toBeTruthy();
  });

  it('renders nothing without a crop', () => {
    const { container } = render(<CropPlanningInsights cropKey={null} />);
    expect(container.firstChild).toBeNull();
  });
});
