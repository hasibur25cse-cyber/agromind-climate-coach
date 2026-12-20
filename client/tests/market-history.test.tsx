import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import MarketPage from '@/pages/app/market';
import { ToastProvider } from '@/providers/ToastProvider';
import { changeAppLanguage } from '@/i18n';
import type { MarketCropDetail, MarketCropSummary } from '@/api/types';

const fixtures = vi.hoisted(() => {
  const riceSummary: MarketCropSummary = {
    key: 'rice',
    nameEn: 'Rice (milled)',
    nameBn: 'চাল',
    imageSlug: null,
    catalogKey: 'rice',
    latestPrice: {
      item: 'Rice, medium (Paijam / BRRI dhan 28-29)',
      itemBn: 'চাল (পাজাম, ব্রি ধান ২৮/২৯ - মাঝারি)',
      low: 55,
      high: 60,
      currency: 'BDT',
      unit: 'kg',
      market: 'Dhaka',
      marketLevel: 'retail',
      priceDate: '2026-11-25',
      source: 'DAM (Department of Agricultural Marketing), daily Dhaka price board',
      sourceUrl: 'http://dam.gov.bd',
    },
    retailPrice: {
      item: 'Rice, medium (Paijam / BRRI dhan 28-29)',
      itemBn: 'চাল (পাজাম, ব্রি ধান ২৮/২৯ - মাঝারি)',
      low: 55,
      high: 60,
      currency: 'BDT',
      unit: 'kg',
      market: 'Dhaka',
      marketLevel: 'retail',
      priceDate: '2026-11-25',
      source: 'DAM (Department of Agricultural Marketing), daily Dhaka price board',
      sourceUrl: 'http://dam.gov.bd',
    },
    wholesalePrice: {
      item: 'Rice, medium (Paijam / BRRI dhan 28-29)',
      itemBn: 'চাল (পাজাম, ব্রি ধান ২৮/২৯ - মাঝারি)',
      low: 48,
      high: 54,
      currency: 'BDT',
      unit: 'kg',
      market: 'Dhaka',
      marketLevel: 'wholesale',
      priceDate: '2026-11-25',
      source: 'DAM (Department of Agricultural Marketing), daily Dhaka price board',
      sourceUrl: 'http://dam.gov.bd',
    },
    priceFormNote: null,
    demandNow: { level: 'moderate', note: { en: 'Steady demand.', bn: 'চাহিদা স্থির।' } },
    hasEstimate: false,
  };

  const paddySummary: MarketCropSummary = {
    key: 'paddy',
    nameEn: 'Paddy',
    nameBn: 'ধান',
    imageSlug: null,
    catalogKey: 'rice',
    latestPrice: null,
    retailPrice: null,
    wholesalePrice: null,
    priceFormNote: { en: 'No board price for paddy grain.', bn: 'ধানের বোর্ড-দাম নেই।' },
    demandNow: { level: 'moderate', note: { en: 'Steady demand.', bn: 'চাহিদা স্থির।' } },
    hasEstimate: false,
  };

  function detailBase(summary: MarketCropSummary): MarketCropDetail {
    return {
      key: summary.key,
      nameEn: summary.nameEn,
      nameBn: summary.nameBn,
      imageSlug: null,
      catalogKey: summary.catalogKey,
      priceFormNote: summary.priceFormNote,
      latestPrice: summary.latestPrice,
      retailPrice: summary.retailPrice,
      wholesalePrice: summary.wholesalePrice,
      priceHistory: [],
      priceEntries: [],
      relatedEntries: [],
      excludedEntriesNote: null,
      estimate: null,
      seasonality: {
        direction: { en: 'Seasonal pattern.', bn: 'মৌসুমি ধরন।' },
        verifiedSeries: null,
        basis: 'BBS Yearbook of Agricultural Statistics.',
        generalPattern: { en: 'Harvest dip.', bn: 'ফসলের সময় দাম কমে।' },
      },
      availabilityNote: { en: 'Available.', bn: 'পাওয়া যায়।' },
      demandNow: summary.demandNow,
      regionalDemand: { en: 'Regional.', bn: 'আঞ্চলিক।' },
      nationalDemand: { en: 'National.', bn: 'জাতীয়।' },
      exportInfo: {
        group: null,
        groupValueUSD: null,
        groupNote: null,
        fiscalYear: 'FY2024-25',
        totalAgriculturalUSD: 988_620_000,
        topDestinations: [],
        source: 'EPB',
        generalNote: { en: 'General export note.', bn: 'সাধারণ রপ্তানি নোট।' },
      },
      importInfo: {
        level: 'low',
        note: { en: 'Mostly self-sufficient.', bn: 'মোটামুটি স্বয়ংসম্পূর্ণ।' },
        source: 'Bangladesh Bank / BBS trade pattern.',
      },
      costAnchor: { available: false, anchors: [], indicativeMargin: null },
      dataNotes: [],
    };
  }

  const riceDetail: MarketCropDetail = {
    ...detailBase(riceSummary),
    priceHistory: [
      {
        item: 'Rice, medium (Paijam / BRRI dhan 28-29)',
        itemBn: 'চাল (পাজাম, ব্রি ধান ২৮/২৯ - মাঝারি)',
        low: 55,
        high: 60,
        currency: 'BDT',
        unit: 'kg',
        market: 'Dhaka',
        marketLevel: 'retail',
        source: 'DAM (Department of Agricultural Marketing), daily Dhaka price board',
        sourceUrl: 'http://dam.gov.bd',
        priceDate: '2026-11-25',
        retrievedAt: '2026-12-10',
      },
    ],
  };

  const paddyDetail: MarketCropDetail = detailBase(paddySummary);

  return { riceSummary, paddySummary, riceDetail, paddyDetail };
});

vi.mock('@/api/hooks', () => ({
  useMarketCrops: () => ({
    data: { crops: [fixtures.riceSummary, fixtures.paddySummary], retrievedAt: '2026-12-10' },
    isLoading: false,
    isError: false,
  }),
  useMarketCrop: (key: string | null) => ({
    data: key === 'rice' ? fixtures.riceDetail : key === 'paddy' ? fixtures.paddyDetail : undefined,
    isLoading: false,
    isError: false,
  }),
  useMarketWatchlist: () => ({ data: { cropKeys: [] }, isLoading: false, isError: false }),
  useToggleWatch: () => ({ mutateAsync: async () => ({ cropKeys: [] }), isPending: false }),
}));

describe('Market price history (improvement track B)', () => {
  beforeEach(async () => {
    await changeAppLanguage('en');
  });

  it('shows the history card with the honest single-point note for a priced crop', async () => {
    const user = userEvent.setup();
    render(<ToastProvider><MarketPage /></ToastProvider>);
    await user.click(screen.getByRole('button', { name: /^Rice \(milled\) —/ }));
    expect(await screen.findByText('Price history')).toBeTruthy();
    expect(screen.getByText(/Only one published point so far/)).toBeTruthy();
    expect(screen.getByText(/Each point is a published DAM\/TCB board price/)).toBeTruthy();
  });

  it('shows retail and wholesale labelled on the card; missing = price unavailable (Issue 17)', async () => {
    const user = userEvent.setup();
    render(<ToastProvider><MarketPage /></ToastProvider>);
    // Rice card: both levels labelled with their DAM board ranges.
    expect(screen.getAllByText('Retail').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Wholesale').length).toBeGreaterThan(0);
    expect(screen.getByText(/৳55–60/)).toBeTruthy();
    expect(screen.getByText(/৳48–54/)).toBeTruthy();
    // Paddy has no board price: honest unavailable, never a number.
    expect(screen.getAllByText('Price not available').length).toBeGreaterThanOrEqual(2);
    await user.click(screen.getByRole('button', { name: /^Paddy/ }));
    expect(await screen.findByRole('button', { name: /All crops/ })).toBeTruthy();
    expect(screen.getAllByText('Price not available').length).toBeGreaterThanOrEqual(2);
  });

  it('hides the history card for a crop with no published board price', async () => {
    const user = userEvent.setup();
    render(<ToastProvider><MarketPage /></ToastProvider>);
    await user.click(screen.getByRole('button', { name: /^Paddy/ }));
    // Detail view is open (back button present) but there is no history card.
    expect(await screen.findByRole('button', { name: /All crops/ })).toBeTruthy();
    expect(screen.queryByText('Price history')).toBeNull();
  });
});
