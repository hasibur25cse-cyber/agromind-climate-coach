import type { SustainabilityPractice } from '@agromind/shared';
import { SUSTAINABILITY_PRACTICES } from '../models/Farm.js';

/**
 * Round-4 Track A farm cards: credit-readiness and carbon/sustainability
 * indicative scores.
 *
 * Both scores are transparent arithmetic over data the app already holds
 * (the farmer's own ledger entries, crop history, risk snapshots, farm
 * profile, self-reported practices and the existing MODIS NDVI summary).
 * Nothing is estimated from outside data, no model is involved, and every
 * component is returned with its points and the raw counts behind it so the
 * farmer (or an officer) can see exactly how the number was reached.
 *
 * The credit score is an estimate of record-keeping readiness only — it is
 * explicitly NOT a loan decision and says nothing about repayment ability.
 * The sustainability score is an indicative self-assessment — it is NOT a
 * carbon measurement and creates no carbon credits.
 */

export interface ScoreComponent {
  key: string;
  points: number;
  maxPoints: number;
  /** Raw counts behind the points, for the plain-language detail line. */
  detail: Record<string, number>;
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function roundPoints(value: number): number {
  return Math.round(value);
}

// ---------------------------------------------------------------------------
// Credit-readiness (ঋণ-প্রস্তুতি)
// ---------------------------------------------------------------------------

export interface CreditInputs {
  ledgerEntries: Array<{ type: string; amountTk: number; date: Date | string }>;
  /** Crops currently recorded on the farm. */
  currentCropCount: number;
  /** Distinct past season+year pairs in the farm's crop history. */
  historySeasonCount: number;
  /** Risk snapshots computed for this farm so far. */
  riskSnapshotCount: number;
  profile: {
    hasSize: boolean;
    hasSoilType: boolean;
    hasWaterSource: boolean;
    hasSoilTest: boolean;
    /** GPS/map pinpoint rather than the district centroid. */
    hasPreciseLocation: boolean;
  };
}

export type CreditBand = 'building' | 'developing' | 'strong';

export interface CreditReadiness {
  score: number;
  maxScore: 100;
  band: CreditBand;
  components: ScoreComponent[];
}

/**
 * Component weights (total 100):
 * - ledgerRecords 30: entries recorded (18, full at 20 entries) + spread
 *   across months (12, full at 6 distinct months). Regular records are the
 *   strongest readiness signal a farmer controls.
 * - incomeRecords 20: income entries (12, full at 6) + recorded net
 *   (8 when total income covers total expense, 4 when income exists but the
 *   recorded net is negative, 0 with no income entries).
 * - farmingHistory 25: past seasons in crop history (15, full at 4
 *   season+year pairs) + current crops recorded (10, full at 3).
 * - riskHistory 15: risk snapshots on record (full at 12).
 * - farmProfile 10: size / soil type / water source / soil test / precise
 *   location, 2 points each.
 */
export function computeCreditReadiness(inputs: CreditInputs): CreditReadiness {
  const entries = inputs.ledgerEntries;
  const months = new Set(
    entries.map((entry) => {
      const date = new Date(entry.date);
      return Number.isNaN(date.getTime())
        ? 'unknown'
        : `${date.getUTCFullYear()}-${date.getUTCMonth()}`;
    }),
  );
  // Entries with an unparseable date do not count as a recorded month.
  months.delete('unknown');

  const incomeEntries = entries.filter((entry) => entry.type === 'income');
  const totalIncome = incomeEntries.reduce((sum, entry) => sum + entry.amountTk, 0);
  const totalExpense = entries
    .filter((entry) => entry.type === 'expense')
    .reduce((sum, entry) => sum + entry.amountTk, 0);
  const net = totalIncome - totalExpense;

  const profileFields = Object.values(inputs.profile).filter(Boolean).length;

  const components: ScoreComponent[] = [
    {
      key: 'ledgerRecords',
      points: roundPoints(
        clamp01(entries.length / 20) * 18 + clamp01(months.size / 6) * 12,
      ),
      maxPoints: 30,
      detail: { entries: entries.length, months: months.size },
    },
    {
      key: 'incomeRecords',
      points: roundPoints(
        clamp01(incomeEntries.length / 6) * 12 +
          (incomeEntries.length === 0 ? 0 : net >= 0 ? 8 : 4),
      ),
      maxPoints: 20,
      detail: { incomeEntries: incomeEntries.length, net },
    },
    {
      key: 'farmingHistory',
      points: roundPoints(
        clamp01(inputs.historySeasonCount / 4) * 15 +
          clamp01(inputs.currentCropCount / 3) * 10,
      ),
      maxPoints: 25,
      detail: { seasons: inputs.historySeasonCount, crops: inputs.currentCropCount },
    },
    {
      key: 'riskHistory',
      points: roundPoints(clamp01(inputs.riskSnapshotCount / 12) * 15),
      maxPoints: 15,
      detail: { snapshots: inputs.riskSnapshotCount },
    },
    {
      key: 'farmProfile',
      points: profileFields * 2,
      maxPoints: 10,
      detail: { fields: profileFields },
    },
  ];

  const score = components.reduce((sum, component) => sum + component.points, 0);
  const band: CreditBand = score >= 70 ? 'strong' : score >= 40 ? 'developing' : 'building';
  return { score, maxScore: 100, band, components };
}

// ---------------------------------------------------------------------------
// Carbon / sustainability (টেকসই চাষ)
// ---------------------------------------------------------------------------

export interface SustainabilityNdvi {
  available: boolean;
  meanNdvi: number | null;
  /** NDVI change per year from the existing MODIS summary (null if <3 points). */
  trend: number | null;
  observations: number;
  sourceName: string;
  retrievedAt: string;
}

export type SustainabilityBand = 'starting' | 'growing' | 'strong';

export interface SustainabilityScore {
  score: number;
  /** 100 when NDVI is available, less when a component has no data. */
  maxScore: number;
  band: SustainabilityBand;
  components: ScoreComponent[];
  practices: SustainabilityPractice[];
  ndvi: SustainabilityNdvi;
}

/**
 * Component weights (total 100 when NDVI data exists):
 * - practices 60: 10 points per self-reported practice (6 practices).
 * - ndviLevel 25: mean NDVI scaled against 0.7 (dense healthy canopy in the
 *   NDVI card's own bands is >0.55; 0.7 is used as the full-points anchor so
 *   ordinary good cover does not max out).
 * - ndviTrend 15: yearly trend mapped linearly, -0.05/yr → 0, 0 → 7.5,
 *   +0.05/yr → 15.
 *
 * When NDVI is unavailable the NDVI components are omitted entirely and
 * maxScore drops accordingly — the score then reflects practices only and
 * the UI says so, instead of treating missing satellite data as zero.
 */
export function computeSustainability(input: {
  practices: SustainabilityPractice[];
  ndvi: SustainabilityNdvi;
}): SustainabilityScore {
  const practices = SUSTAINABILITY_PRACTICES.filter((practice) =>
    input.practices.includes(practice),
  );

  const components: ScoreComponent[] = [
    {
      key: 'practices',
      points: practices.length * 10,
      maxPoints: 60,
      detail: { ticked: practices.length, total: SUSTAINABILITY_PRACTICES.length },
    },
  ];

  if (input.ndvi.available && input.ndvi.meanNdvi !== null) {
    components.push({
      key: 'ndviLevel',
      points: roundPoints(clamp01(input.ndvi.meanNdvi / 0.7) * 25),
      maxPoints: 25,
      detail: {
        meanNdvi: Math.round(input.ndvi.meanNdvi * 100) / 100,
        observations: input.ndvi.observations,
      },
    });
    if (input.ndvi.trend !== null) {
      components.push({
        key: 'ndviTrend',
        points: roundPoints(clamp01((input.ndvi.trend + 0.05) / 0.1) * 15),
        maxPoints: 15,
        detail: { trendPerYear: Math.round(input.ndvi.trend * 1000) / 1000 },
      });
    }
  }

  const score = components.reduce((sum, component) => sum + component.points, 0);
  const maxScore = components.reduce((sum, component) => sum + component.maxPoints, 0);
  const percent = maxScore > 0 ? (score / maxScore) * 100 : 0;
  const band: SustainabilityBand =
    percent >= 70 ? 'strong' : percent >= 40 ? 'growing' : 'starting';

  return { score, maxScore, band, components, practices, ndvi: input.ndvi };
}
