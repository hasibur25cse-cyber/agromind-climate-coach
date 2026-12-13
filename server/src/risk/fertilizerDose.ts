import type {
  FertilizerSoilLevel,
  IFertilizerDoseProductEquivalent,
  IFertilizerDoseResponse,
  IFertilizerNutrientRange,
} from '@agromind/shared';
import {
  FERTILIZER_DOSE_DISCLAIMER,
  FERTILIZER_DOSE_RULE_VERSION,
  FERTILIZER_DOSE_TABLES,
  resolveFertilizerDoseTable,
} from '../data/fertilizerDoseTables.js';
import { FERTILIZER_RULE_VERSION, FERTILIZER_SOURCES } from '../data/fertilizerRules.js';

const PRODUCT_FRACTIONS = {
  urea: 0.46,
  tsp: 0.2,
  mop: 0.5,
} as const;

function round(value: number, digits = 1): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function productEquivalent(
  nutrient: 'N' | 'P' | 'K',
  range: IFertilizerNutrientRange | undefined,
  product:
    | { productId: 'urea'; productName: string; productNameBn: string }
    | { productId: 'tsp'; productName: string; productNameBn: string }
    | { productId: 'mop'; productName: string; productNameBn: string },
): IFertilizerDoseProductEquivalent {
  const fraction = PRODUCT_FRACTIONS[product.productId];
  return {
    ...product,
    nutrient,
    fraction,
    minKgPerHa: range ? round(range.min / fraction) : 0,
    maxKgPerHa: range ? round(range.max / fraction) : 0,
  };
}

export function evaluateFertilizerDose(options: {
  cropName: string;
  soilLevel?: FertilizerSoilLevel;
  season?: string;
}): IFertilizerDoseResponse {
  const table = resolveFertilizerDoseTable({
    cropName: options.cropName,
    season: options.season,
  });

  if (!table) {
    return {
      available: false,
      reason: 'CROP_DOSE_NOT_AVAILABLE',
      disclaimer: FERTILIZER_DOSE_DISCLAIMER,
      ruleVersion: FERTILIZER_DOSE_RULE_VERSION,
    };
  }

  if (!options.soilLevel) {
    return {
      available: false,
      reason: 'SOIL_LEVEL_REQUIRED',
      cropKey: table.cropKey,
      cropNameEn: table.cropNameEn,
      cropNameBn: table.cropNameBn,
      season: table.season,
      disclaimer: FERTILIZER_DOSE_DISCLAIMER,
      ruleVersion: FERTILIZER_DOSE_RULE_VERSION,
    };
  }

  const target = table.soilLevels.find((row) => row.soilLevel === options.soilLevel);
  if (!target) {
    return {
      available: false,
      reason: 'CROP_DOSE_NOT_AVAILABLE',
      cropKey: table.cropKey,
      disclaimer: FERTILIZER_DOSE_DISCLAIMER,
      ruleVersion: FERTILIZER_DOSE_RULE_VERSION,
    };
  }

  const productEquivalents: IFertilizerDoseProductEquivalent[] = [
    productEquivalent('N', target.nutrients.N, {
      productId: 'urea',
      productName: 'Urea',
      productNameBn: 'ইউরিয়া',
    }),
    productEquivalent('P', target.nutrients.P, {
      productId: 'tsp',
      productName: 'TSP (triple superphosphate)',
      productNameBn: 'টিএসপি',
    }),
    productEquivalent('K', target.nutrients.K, {
      productId: 'mop',
      productName: 'MOP (muriate of potash)',
      productNameBn: 'এমওপি (পটাশ)',
    }),
  ];

  return {
    available: true,
    cropKey: table.cropKey,
    cropNameEn: table.cropNameEn,
    cropNameBn: table.cropNameBn,
    season: table.season,
    soilLevel: target.soilLevel,
    yieldGoalEn: table.yieldGoalEn,
    yieldGoalBn: table.yieldGoalBn,
    nutrientTargets: target,
    productEquivalents,
    stages: table.stages,
    warnings: table.warnings ?? [],
    source: FERTILIZER_SOURCES[table.sourceId],
    disclaimer: FERTILIZER_DOSE_DISCLAIMER,
    ruleVersion: FERTILIZER_DOSE_RULE_VERSION,
  };
}

export function fertilizerDoseCropKeys(): string[] {
  return [...new Set(Object.values(FERTILIZER_DOSE_TABLES).map((table) => table.cropKey))];
}

export const FERTILIZER_COMPATIBILITY_RULE_VERSION = FERTILIZER_RULE_VERSION;
