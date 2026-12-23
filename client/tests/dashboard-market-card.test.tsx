import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DashboardMarketCard } from '@/pages/app/DashboardMarketCard';
import { changeAppLanguage } from '@/i18n';
import type { MarketCropSummary } from '@/api/types';

const mockState = vi.hoisted(() => ({ current: null as unknown }));

vi.mock('@/api/hooks', () => ({
  useMarketCrops: () => mockState.current,
}));

function pricedCrop(
  key: string,
  nameEn: string,
  nameBn: string,
  low: number,
  high: number,
  priceDate = '2026-11-25',
): MarketCropSummary {
  return {
    key,
    nameEn,
    nameBn,
    imageSlug: key,
    catalogKey: key,
    latestPrice: {
      item: `${nameEn} (board item)`,
      itemBn: `${nameBn} (বোর্ড আইটেম)`,
      low,
      high,
      currency: 'BDT',
      unit: 'kg',
      market: 'Dhaka',
      marketLevel: 'retail',
      priceDate,
      source: 'DAM',
      sourceUrl: 'https://dam.gov.bd',
    },
    retailPrice: {
      item: `${nameEn} (board item)`,
      itemBn: `${nameBn} (বোর্ড আইটেম)`,
      low,
      high,
      currency: 'BDT',
      unit: 'kg',
      market: 'Dhaka',
      marketLevel: 'retail',
      priceDate,
      source: 'DAM',
      sourceUrl: 'https://dam.gov.bd',
    },
    wholesalePrice: {
      item: `${nameEn} (board item)`,
      itemBn: `${nameBn} (বোর্ড আইটেম)`,
      low: low - 10,
      high: high - 10,
      currency: 'BDT',
      unit: 'kg',
      market: 'Dhaka',
      marketLevel: 'wholesale',
      priceDate,
      source: 'DAM',
      sourceUrl: 'https://dam.gov.bd',
    },
    priceFormNote: null,
    demandNow: { level: 'high', note: { en: 'Strong.', bn: 'বেশি।' } },
    hasEstimate: true,
  };
}

const CROPS: MarketCropSummary[] = [
  // Unpriced crop first — must never appear on the card.
  { ...pricedCrop('tomato', 'Tomato', 'টমেটো', 0, 0), latestPrice: null, retailPrice: null, wholesalePrice: null },
  // Priced but not a headline crop — capped out by the 5 headline rows.
  pricedCrop('mungbean', 'Mungbean', 'মুগ ডাল', 130, 140),
  pricedCrop('rice', 'Rice', 'চাল', 62, 68),
  pricedCrop('potato', 'Potato', 'আলু', 28, 32),
  pricedCrop('onion', 'Onion', 'পেঁয়াজ', 95, 105, '2026-12-06'),
  pricedCrop('lentil', 'Lentil', 'মসুর ডাল', 110, 120),
  pricedCrop('chilli', 'Chilli', 'মরিচ', 180, 200),
];

function renderCard() {
  return render(
    <MemoryRouter>
      <DashboardMarketCard />
    </MemoryRouter>,
  );
}

describe('DashboardMarketCard (সর্বশেষ বাজারদর (তারিখসহ))', () => {
  beforeEach(async () => {
    await changeAppLanguage('en');
    mockState.current = {
      data: { source: 'DAM/TCB snapshot', retrievedAt: '2026-12-10', crops: CROPS },
      isPending: false,
      error: null,
    };
  });

  it('shows headline prices with unit and board date, linking to the market tab', () => {
    renderCard();

    expect(screen.getByText("Latest board prices (dated)")).toBeInTheDocument();
    expect(screen.getByText(/not live/i)).toBeInTheDocument();

    // Headline crops render with price range and the date the price came from.
    expect(screen.getByText('Rice')).toBeInTheDocument();
    expect(screen.getByText(/৳62–68/)).toBeInTheDocument();
    // Wholesale shown alongside retail, both labelled (Issue 17).
    expect(screen.getAllByText('Retail').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Wholesale').length).toBeGreaterThan(0);
    expect(screen.getByText(/৳52–58/)).toBeInTheDocument();
    expect(screen.getAllByText(/25 November 2026/).length).toBeGreaterThan(0);
    expect(screen.getByText('Onion')).toBeInTheDocument();
    expect(screen.getByText(/6 December 2026/)).toBeInTheDocument();

    // Unpriced and non-headline crops stay off the card.
    expect(screen.queryByText('Tomato')).toBeNull();
    expect(screen.queryByText('Mungbean')).toBeNull();

    // Every row and the view-all action lead to the market tab.
    const links = screen.getAllByRole('link');
    expect(links.length).toBe(6);
    for (const link of links) {
      expect(link).toHaveAttribute('href', '/app/market');
    }
    expect(screen.getByText('All crop prices')).toBeInTheDocument();
  });

  it('renders in Bangla when the UI language is Bangla', async () => {
    await changeAppLanguage('bn');
    renderCard();

    expect(screen.getByText('সর্বশেষ বাজারদর (তারিখসহ)')).toBeInTheDocument();
    expect(screen.getByText('চাল')).toBeInTheDocument();
    expect(screen.getByText('সব ফসলের দাম')).toBeInTheDocument();
  });

  it('shows a skeleton while loading', () => {
    mockState.current = { data: undefined, isPending: true, error: null };
    renderCard();

    expect(screen.getByText('Loading market prices…')).toBeInTheDocument();
  });

  it('hides silently when market data fails to load', () => {
    mockState.current = { data: undefined, isPending: false, error: new Error('network down') };
    const { container } = renderCard();

    expect(screen.queryByText("Latest board prices (dated)")).toBeNull();
    expect(container.firstChild).toBeNull();
  });

  it('hides when no crop has a verified price', () => {
    mockState.current = {
      data: {
        source: 'DAM/TCB snapshot',
        retrievedAt: '2026-12-10',
        crops: [{ ...pricedCrop('tomato', 'Tomato', 'টমেটো', 0, 0), latestPrice: null, retailPrice: null, wholesalePrice: null }],
      },
      isPending: false,
      error: null,
    };
    const { container } = renderCard();

    expect(container.firstChild).toBeNull();
  });
});
