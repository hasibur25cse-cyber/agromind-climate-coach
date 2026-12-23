import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { YieldEstimator } from '@/pages/app/YieldEstimator';
import { estimateYield, landToAcres } from '@/lib/yieldEstimate';
import { changeAppLanguage } from '@/i18n';
import type { CropYieldInfo } from '@/api/types';

const mockState = vi.hoisted(() => ({ current: null as unknown }));

vi.mock('@/api/hooks', () => ({
  useCropYield: () => mockState.current,
}));

const potatoInfo: CropYieldInfo = {
  cropKey: 'potato',
  available: true,
  sourceYear: '2024-25',
  bandPercent: 20,
  methodNote: 'test',
  variants: [{ variantKey: null, nameEn: 'Potato', nameBn: 'আলু', kgPerAcre: 9470 }],
  formNote: null,
  incomePrice: {
    low: 22,
    high: 30,
    currency: 'BDT',
    unit: 'kg',
    priceDate: '2026-11-25',
    marketLevel: 'retail',
    source: 'DAM',
  },
};

describe('yield estimate arithmetic', () => {
  it('converts শতাংশ/বিঘা/একর to acres', () => {
    expect(landToAcres(100, 'decimal')).toBe(1);
    expect(landToAcres(33, 'decimal')).toBeCloseTo(0.33);
    expect(landToAcres(1, 'bigha')).toBeCloseTo(0.33);
    expect(landToAcres(2.5, 'acre')).toBe(2.5);
    expect(landToAcres(0, 'acre')).toBe(0);
    expect(landToAcres(Number.NaN, 'acre')).toBe(0);
  });

  it('applies the ±20% band and maund/tonne conversion', () => {
    const est = estimateYield({ kgPerAcre: 9470, bandPercent: 20, amount: 100, unit: 'decimal' });
    expect(est).not.toBeNull();
    expect(est!.kgLow).toBeCloseTo(9470 * 0.8);
    expect(est!.kgHigh).toBeCloseTo(9470 * 1.2);
    expect(est!.maundLow).toBeCloseTo((9470 * 0.8) / 37.3242);
    expect(est!.tonHigh).toBeCloseTo((9470 * 1.2) / 1000);
    expect(est!.incomeLow).toBeNull();
  });

  it('computes income only with a board price, and rejects empty land', () => {
    const est = estimateYield({
      kgPerAcre: 9470,
      bandPercent: 20,
      amount: 1,
      unit: 'acre',
      pricePerKg: { low: 22, high: 30 },
    });
    expect(est!.incomeLow).toBeCloseTo(9470 * 0.8 * 22);
    expect(est!.incomeHigh).toBeCloseTo(9470 * 1.2 * 30);
    expect(estimateYield({ kgPerAcre: 9470, bandPercent: 20, amount: 0, unit: 'acre' })).toBeNull();
  });
});

describe('YieldEstimator', () => {
  beforeEach(async () => {
    await changeAppLanguage('bn');
  });

  it('shows range, income with price date, source and disclaimer', () => {
    mockState.current = { data: potatoInfo };
    render(<YieldEstimator cropKey="potato" />);
    expect(screen.getByText(/ফলনের আনুমানিক হিসাব/)).toBeTruthy();
    expect(screen.getByText(/আনুমানিক ফলন:/)).toBeTruthy();
    expect(screen.getByText(/সম্ভাব্য আয়/)).toBeTruthy();
    expect(screen.getByText(/২৫ নভেম্বর, ২০২৬/)).toBeTruthy();
    expect(screen.getByText(/এটি আনুমানিক হিসাব — বাস্তব পূর্বাভাস নয়/)).toBeTruthy();
  });

  it('hides for crops without a verified yield figure', () => {
    mockState.current = {
      data: { ...potatoInfo, cropKey: 'paddy', available: false, variants: [], incomePrice: null },
    };
    const { container } = render(<YieldEstimator cropKey="paddy" />);
    expect(container.firstChild).toBeNull();
  });
});
