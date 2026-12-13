import type { Farm, FarmCropEntry } from '@/api/types';

/** Stable id of a crop entry (server subdocuments serialize as _id or id). */
export function cropEntryId(entry: FarmCropEntry): string | null {
  return entry.id ?? entry._id ?? null;
}

export interface DisplayCrop {
  entry: FarmCropEntry;
  /** Real crop-entry id, or null for the synthesized legacy single-crop view. */
  id: string | null;
  legacy: boolean;
}

/**
 * Crops to show for a farm: the Phase 2 crop entries when present; otherwise
 * a read-only view synthesized from the legacy single `crop` field so farms
 * created before Phase 2 still appear in My Crops.
 */
export function displayCrops(farm: Farm): DisplayCrop[] {
  if (farm.crops && farm.crops.length > 0) {
    return farm.crops.map((entry) => ({ entry, id: cropEntryId(entry), legacy: false }));
  }
  if (farm.crop?.name) {
    return [
      {
        entry: {
          name: farm.crop.name,
          variety: farm.crop.variety ?? undefined,
          plantingDate: farm.crop.plantingDate ?? undefined,
          stage: farm.crop.stage ?? undefined,
        },
        id: null,
        legacy: true,
      },
    ];
  }
  return [];
}

export interface FarmCropRef {
  farm: Farm;
  display: DisplayCrop;
}

/** Every active crop across all of the farmer's farms (dashboard My Crops). */
export function collectCrops(farms: Farm[]): FarmCropRef[] {
  return farms.flatMap((farm) => displayCrops(farm).map((display) => ({ farm, display })));
}

export interface TodayActivity extends FarmCropRef {
  days: number; // 0 = due today, negative = overdue, positive = upcoming
  /**
   * Where this task came from — always real stored crop data, never an
   * invented schedule:
   * - `planned`: the farmer saved this next task + date on the crop;
   * - `harvest`: the farmer saved an expected harvest date;
   * - `stage-check`: no dated task is due, so a plain "check the crop"
   *   reminder derived from the crop stage the farmer recorded.
   */
  kind: 'planned' | 'harvest' | 'stage-check';
  /** Calendar date of the task (ISO), when it has one. */
  date?: string;
}

function daysUntilFrom(dateLike: string | undefined, now: Date): number | null {
  if (!dateLike) return null;
  const target = new Date(dateLike);
  if (Number.isNaN(target.getTime())) return null;
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  return Math.round((startOfDay(target).getTime() - startOfDay(now).getTime()) / 86_400_000);
}

/**
 * Every dated task that can be derived from stored crop data: the saved
 * next task and the saved expected-harvest date, soonest first. Crops
 * with neither date contribute nothing here (no date is invented).
 */
export function datedCropActivities(farms: Farm[], now: Date = new Date()): TodayActivity[] {
  const activities: TodayActivity[] = [];
  for (const ref of collectCrops(farms)) {
    const entry = ref.display.entry;
    const taskDays = daysUntilFrom(entry.nextTask?.date, now);
    if (entry.nextTask && taskDays !== null) {
      activities.push({ ...ref, days: taskDays, kind: 'planned', date: entry.nextTask.date });
    }
    const harvestDays = daysUntilFrom(entry.expectedHarvestDate, now);
    if (entry.expectedHarvestDate && harvestDays !== null) {
      activities.push({ ...ref, days: harvestDays, kind: 'harvest', date: entry.expectedHarvestDate });
    }
  }
  return activities.sort((a, b) => a.days - b.days);
}

/**
 * "আজকের চাষাবাদ" derivation (fix 2026-12-13 — the section was almost
 * always empty because it only looked at a manually saved next-task date
 * that most crops never have):
 * 1. dated tasks due today or overdue (planned task / expected harvest);
 * 2. otherwise, one stage-check per crop whose stage is recorded — a
 *    plain observation reminder for today, labelled as stage-derived;
 * 3. otherwise nothing (the UI then shows the next upcoming dated task
 *    with an honest explanation, or how to add a task).
 */
export function todayActivities(farms: Farm[], now: Date = new Date()): TodayActivity[] {
  const due = datedCropActivities(farms, now).filter((activity) => activity.days <= 0);
  if (due.length > 0) return due;
  return collectCrops(farms)
    .filter((ref) => Boolean(ref.display.entry.stage))
    .map((ref) => ({ ...ref, days: 0, kind: 'stage-check' as const }));
}

/** The soonest future dated task, for the honest "nothing today" state. */
export function nextUpcomingActivity(farms: Farm[], now: Date = new Date()): TodayActivity | null {
  return datedCropActivities(farms, now).find((activity) => activity.days > 0) ?? null;
}

/** v3 tab tones cycled across My Crops cards. */
export const CROP_CARD_TONES = [
  'border-tab-advice/25 bg-tab-advice-soft/40',
  'border-tab-risk/25 bg-tab-risk-soft/40',
  'border-tab-backtest/25 bg-tab-backtest-soft/40',
  'border-tab-impact/25 bg-tab-impact-soft/40',
  'border-tab-rotation/25 bg-tab-rotation-soft/40',
  'border-tab-fertilizer/25 bg-tab-fertilizer-soft/40',
] as const;

export const CROP_TILE_TONES = [
  'bg-tab-advice-soft text-tab-advice ring-tab-advice/15',
  'bg-tab-risk-soft text-tab-risk ring-tab-risk/15',
  'bg-tab-backtest-soft text-tab-backtest ring-tab-backtest/15',
  'bg-tab-impact-soft text-tab-impact ring-tab-impact/15',
  'bg-tab-rotation-soft text-tab-rotation ring-tab-rotation/15',
  'bg-tab-fertilizer-soft text-tab-fertilizer ring-tab-fertilizer/15',
] as const;
