import type { FarmCropEntry, RiskItem, RiskSnapshot } from '@/api/types';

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
