/**
 * Crop Market price history (improvement track B, 2026-12-10).
 *
 * Dated history points for each crop's HEADLINE board item — the same item
 * whose stamped entry is the crop's `latestPrice` in marketData.ts. The
 * market detail page plots these points as the price-history chart.
 *
 * HONESTY RULES (project-critical — do not weaken):
 * - Every point is a real published board price, carrying the same stamps
 *   as a snapshot entry: source, sourceUrl, priceDate (the date printed by
 *   the source), unit, market and market level. Never add a point without
 *   them, and never backfill or interpolate past prices.
 * - The seed below contains exactly ONE point per priced crop, transcribed
 *   from the current snapshot's headline entry (DAM daily Dhaka board,
 *   priceDate 2026-11-25, retrieved 2026-12-10). Crops with no published
 *   board price (paddy, wheat, maize, mustard, jute, tomato) have NO
 *   history — an empty list, never an invented series.
 * - Points are kept in ascending priceDate order, at most one point per
 *   crop per priceDate.
 *
 * HOW IT GROWS (weekly refresh): each APPROVED weekly market-price refresh
 * appends ONE new point per priced crop to the arrays below, in the SAME
 * commit that updates the snapshot in marketData.ts. The appended point is
 * the refresh's new headline entry for that crop, stamps and all. If a
 * refresh finds no newer board for a crop, append nothing for that crop —
 * the chart honestly shows the last published point. The market tests
 * assert that each crop's latest history point matches its current
 * snapshot headline, so a snapshot update without the matching append
 * fails the suite instead of silently drifting.
 */

import type { MarketLevel } from './marketData.js';

export interface MarketPriceHistoryPoint {
  /** Board item name exactly as published by the source. */
  item: string;
  itemBn: string;
  low: number;
  high: number;
  currency: 'BDT';
  unit: string;
  market: string;
  marketLevel: MarketLevel;
  source: string;
  sourceUrl: string;
  /** Date printed by the source (YYYY-MM-DD). */
  priceDate: string;
  retrievedAt: string;
}

export const MARKET_PRICE_HISTORY: Record<string, MarketPriceHistoryPoint[]> = {
  rice: [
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
  lentil: [
    {
      item: 'Lentil, coarse grain (masur)',
      itemBn: 'মসুর ডাল (মোটা)',
      low: 90,
      high: 100,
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
  mungbean: [
    {
      item: 'Mungbean (mug dal, coarse)',
      itemBn: 'মুগ ডাল (মোটা)',
      low: 140,
      high: 145,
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
  potato: [
    {
      item: 'Potato',
      itemBn: 'আলু',
      low: 22,
      high: 30,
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
  onion: [
    {
      item: 'Onion (local)',
      itemBn: 'পেঁয়াজ (দেশি)',
      low: 40,
      high: 55,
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
  brinjal: [
    {
      item: 'Brinjal',
      itemBn: 'বেগুন',
      low: 60,
      high: 100,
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
  chilli: [
    {
      item: 'Green chilli',
      itemBn: 'কাঁচা মরিচ',
      low: 40,
      high: 110,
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

/**
 * History points for a crop, oldest first. Returns an empty array for
 * crops with no published board price (and for unknown keys) — the UI
 * hides the history section entirely in that case.
 */
export function getPriceHistory(cropKey: string): MarketPriceHistoryPoint[] {
  const points = MARKET_PRICE_HISTORY[cropKey] ?? [];
  return [...points].sort((a, b) => a.priceDate.localeCompare(b.priceDate));
}
