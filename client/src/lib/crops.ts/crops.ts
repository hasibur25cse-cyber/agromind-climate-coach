import type { Farm, FarmCropEntry } from '@/api/types';
import { daysUntil } from '@/lib/utils';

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
  days: number; // 0 = due today, negative = overdue
}

/** Crop care tasks due today or overdue, most overdue first (package H). */
export function todayActivities(farms: Farm[]): TodayActivity[] {
  const activities: TodayActivity[] = [];
  for (const ref of collectCrops(farms)) {
    const date = ref.display.entry.nextTask?.date;
    if (!date) continue;
    const days = daysUntil(date);
    if (days === null || days > 0) continue;
    activities.push({ ...ref, days });
  }
  return activities.sort((a, b) => a.days - b.days);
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
