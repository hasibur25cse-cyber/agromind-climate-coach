/**
 * Yield-estimator arithmetic (plan 2, track ৩).
 *
 * Land units as used by Bangladeshi farmers: 1 acre = 100 শতাংশ
 * (decimal), 1 বিঘা = 33 শতাংশ. 1 মণ (maund) = 37.3242 kg.
 * The range is the verified BBS national average ± bandPercent —
 * an indicative band, never a forecast.
 */

export type LandUnit = 'decimal' | 'bigha' | 'acre';

export const DECIMAL_PER_ACRE = 100;
export const DECIMAL_PER_BIGHA = 33;
export const KG_PER_MAUND = 37.3242;

export function landToAcres(amount: number, unit: LandUnit): number {
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  if (unit === 'acre') return amount;
  if (unit === 'bigha') return (amount * DECIMAL_PER_BIGHA) / DECIMAL_PER_ACRE;
  return amount / DECIMAL_PER_ACRE;
}

export interface YieldEstimate {
  acres: number;
  kgLow: number;
  kgHigh: number;
  maundLow: number;
  maundHigh: number;
  tonLow: number;
  tonHigh: number;
  /** Expected income range in BDT, only when a dated board price exists. */
  incomeLow: number | null;
  incomeHigh: number | null;
}

export function estimateYield(input: {
  kgPerAcre: number;
  bandPercent: number;
  amount: number;
  unit: LandUnit;
  pricePerKg?: { low: number; high: number } | null;
}): YieldEstimate | null {
  const acres = landToAcres(input.amount, input.unit);
  if (acres <= 0 || !(input.kgPerAcre > 0)) return null;
  const band = Math.max(0, input.bandPercent) / 100;
  const kgMid = input.kgPerAcre * acres;
  const kgLow = kgMid * (1 - band);
  const kgHigh = kgMid * (1 + band);
  const price = input.pricePerKg ?? null;
  return {
    acres,
    kgLow,
    kgHigh,
    maundLow: kgLow / KG_PER_MAUND,
    maundHigh: kgHigh / KG_PER_MAUND,
    tonLow: kgLow / 1000,
    tonHigh: kgHigh / 1000,
    incomeLow: price ? kgLow * price.low : null,
    incomeHigh: price ? kgHigh * price.high : null,
  };
}
