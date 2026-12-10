import type { FarmCropEntry, FertilizerDoseResponse, RiskItem, RiskSnapshot } from '@/api/types';

export type SeasonKey = 'kharif1' | 'kharif2' | 'rabi';

/**
 * Season for a date, using the same month rule as the crop-history archive
 * and the crop-recommendation service: Mar–Jun = Kharif 1, Jul–Oct =
 * Kharif 2, Nov–Feb = Rabi.
 */
export function seasonKeyForDate(date: Date): SeasonKey {
  const month = date.getMonth() + 1; // 1-12
  if (month >= 3 && month <= 6) return 'kharif1';
  if (month >= 7 && month <= 10) return 'kharif2';
  return 'rabi';
}

export interface CareScheduleItem {
  cropName: string;
  taskType: string;
  date: string;
  daysUntil: number;
  note?: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Upcoming care tasks from My Crops data, soonest first. Overdue tasks come first (negative daysUntil). */
export function buildCareSchedule(crops: FarmCropEntry[], now: Date = new Date()): CareScheduleItem[] {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const items: CareScheduleItem[] = [];
  for (const crop of crops) {
    const task = crop.nextTask;
    if (!task?.date) continue;
    const date = new Date(task.date);
    if (Number.isNaN(date.getTime())) continue;
    const day = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    items.push({
      cropName: crop.name,
      taskType: task.type,
      date: task.date,
      daysUntil: Math.round((day.getTime() - today.getTime()) / DAY_MS),
      note: task.note,
    });
  }
  return items.sort((a, b) => a.daysUntil - b.daysUntil);
}

/**
 * Direct-answer composition for the fertilizer quick action (Phase C):
 * the dose is stated IN the chat — "N 120–140, P 20–30" style nutrient
 * ranges in kg/ha from the verified dose table — never just a pointer to
 * the Fertilizer tab. Returns null when the dose row has no nutrients.
 */
export function doseNutrientSummary(dose: FertilizerDoseResponse): string | null {
  const nutrients = dose.nutrientTargets?.nutrients;
  if (!dose.available || !nutrients) return null;
  const parts = Object.entries(nutrients)
    .filter(([, range]) => Boolean(range))
    .map(([symbol, range]) => `${symbol} ${range!.min === range!.max ? range!.min : `${range!.min}–${range!.max}`}`);
  return parts.length > 0 ? parts.join(', ') : null;
}

/** Product equivalents (e.g. Urea 261–304 kg/ha) for one dose response. */
export function doseProductSummary(
  dose: FertilizerDoseResponse,
  language: 'bn' | 'en',
): string | null {
  if (!dose.available || !dose.productEquivalents || dose.productEquivalents.length === 0) return null;
  const parts = dose.productEquivalents.map((item) => {
    const name = language === 'bn' ? item.productNameBn : item.productName;
    const amount =
      item.minKgPerHa === item.maxKgPerHa
        ? `${item.minKgPerHa}`
        : `${item.minKgPerHa}–${item.maxKgPerHa}`;
    return `${name} ${amount}`;
  });
  return parts.join(', ');
}

export interface RiskSummaryItem {
  riskType: string;
  level: string;
  explanation: string;
}

/** Risks worth acting on, highest level first. 'low' risks are left out so the farmer sees only what matters. */
export function summarizeRisks(snapshot: RiskSnapshot | null | undefined): RiskSummaryItem[] {
  if (!snapshot) return [];
  const order: Record<string, number> = { high: 0, moderate: 1, low: 2, unknown: 3 };
  return snapshot.risks
    .filter((risk: RiskItem) => risk.level !== 'low' && risk.level !== 'unknown')
    .sort((a, b) => (order[a.level] ?? 9) - (order[b.level] ?? 9))
    .map((risk) => ({
      riskType: risk.riskType,
      level: risk.level,
      explanation: risk.explanation,
    }));
}
