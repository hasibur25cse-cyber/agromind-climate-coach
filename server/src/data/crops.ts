export interface CropCatalogEntry {
  key: string;
  nameEn: string;
  nameBn: string;
  aliases: string[];
  kcInitial?: number;
  kcMid?: number;
  kcEnd?: number;
  kcEndRange?: [number, number];
  rotationAvailable: boolean;
  fertilizerDoseAvailable: boolean;
  rotationWaterDemand?: number;
}

const FAO_56 = {
  name: 'FAO-56 Table 12',
  url: 'https://www.fao.org/3/x0490e/x0490e0b.htm',
  retrievedAt: '2026-11-10T00:00:00.000Z',
};

export const CROP_CATALOG: CropCatalogEntry[] = [
  {
    key: 'rice',
    nameEn: 'Rice',
    nameBn: 'ধান',
    aliases: ['rice', 'paddy', 'boro', 'aman', 'aus', 'ধান'],
    kcInitial: 1.05,
    kcMid: 1.2,
    kcEnd: 0.9,
    kcEndRange: [0.6, 0.9],
    rotationAvailable: true,
    fertilizerDoseAvailable: true,
    rotationWaterDemand: 1,
  },
  {
    key: 'wheat',
    nameEn: 'Wheat',
    nameBn: 'গম',
    aliases: ['wheat', 'gom', 'গম'],
    kcInitial: 0.3,
    kcMid: 1.15,
    kcEnd: 0.4,
    kcEndRange: [0.25, 0.4],
    rotationAvailable: true,
    fertilizerDoseAvailable: true,
    rotationWaterDemand: 0.55,
  },
  {
    key: 'maize',
    nameEn: 'Maize',
    nameBn: 'ভুট্টা',
    aliases: ['maize', 'corn', 'bhutta', 'ভুট্টা'],
    kcInitial: 0.3,
    kcMid: 1.2,
    kcEnd: 0.6,
    kcEndRange: [0.35, 0.6],
    rotationAvailable: true,
    fertilizerDoseAvailable: true,
    rotationWaterDemand: 0.65,
  },
  {
    key: 'lentil',
    nameEn: 'Lentil',
    nameBn: 'মসুর',
    aliases: ['lentil', 'masur', 'মসুর'],
    kcInitial: 0.4,
    kcMid: 1.1,
    kcEnd: 0.3,
    rotationAvailable: true,
    fertilizerDoseAvailable: true,
    rotationWaterDemand: 0.35,
  },
  {
    key: 'mungbean',
    nameEn: 'Mungbean',
    nameBn: 'মুগ',
    aliases: ['mungbean', 'mung', 'moong', 'মুগ'],
    kcInitial: 0.4,
    kcMid: 1.05,
    kcEnd: 0.6,
    kcEndRange: [0.35, 0.6],
    rotationAvailable: true,
    fertilizerDoseAvailable: true,
    rotationWaterDemand: 0.3,
  },
  {
    key: 'potato',
    nameEn: 'Potato',
    nameBn: 'আলু',
    aliases: ['potato', 'alu', 'আলু'],
    kcInitial: 0.5,
    kcMid: 1.15,
    kcEnd: 0.75,
    rotationAvailable: true,
    fertilizerDoseAvailable: true,
    rotationWaterDemand: 0.6,
  },
  {
    key: 'mustard',
    nameEn: 'Mustard',
    nameBn: 'সরিষা',
    aliases: ['mustard', 'sarisha', 'সরিষা'],
    rotationAvailable: false,
    fertilizerDoseAvailable: true,
    rotationWaterDemand: 0.45,
  },
  {
    key: 'groundnut',
    nameEn: 'Groundnut',
    nameBn: 'চিনাবাদাম',
    aliases: ['groundnut', 'peanut', 'chinabadam', 'চিনাবাদাম'],
    kcInitial: 0.4,
    kcMid: 1.15,
    kcEnd: 0.6,
    rotationAvailable: true,
    fertilizerDoseAvailable: true,
    rotationWaterDemand: 0.4,
  },
  {
    key: 'soybean',
    nameEn: 'Soybean',
    nameBn: 'সয়াবিন',
    aliases: ['soybean', 'soya', 'সয়াবিন'],
    kcInitial: 0.4,
    kcMid: 1.15,
    kcEnd: 0.5,
    rotationAvailable: true,
    fertilizerDoseAvailable: true,
    rotationWaterDemand: 0.4,
  },
  {
    key: 'sunflower',
    nameEn: 'Sunflower',
    nameBn: 'সূর্যমুখী',
    aliases: ['sunflower', 'suryamukhi', 'সূর্যমুখী'],
    kcInitial: 0.35,
    kcMid: 1.15,
    kcEnd: 0.35,
    rotationAvailable: true,
    fertilizerDoseAvailable: true,
    rotationWaterDemand: 0.45,
  },
  {
    key: 'tomato',
    nameEn: 'Tomato',
    nameBn: 'টমেটো',
    aliases: ['tomato', 'টমেটো'],
    kcInitial: 0.6,
    kcMid: 1.15,
    kcEnd: 0.9,
    kcEndRange: [0.7, 0.9],
    rotationAvailable: true,
    fertilizerDoseAvailable: false,
    rotationWaterDemand: 0.6,
  },
  {
    key: 'onion',
    nameEn: 'Onion',
    nameBn: 'পেঁয়াজ',
    aliases: ['onion', 'peyaj', 'পেঁয়াজ'],
    kcInitial: 0.7,
    kcMid: 1.05,
    kcEnd: 0.75,
    rotationAvailable: true,
    fertilizerDoseAvailable: false,
    rotationWaterDemand: 0.5,
  },
  {
    key: 'cabbage',
    nameEn: 'Cabbage',
    nameBn: 'বাঁধাকপি',
    aliases: ['cabbage', 'badhakopi', 'বাঁধাকপি'],
    kcInitial: 0.7,
    kcMid: 1.05,
    kcEnd: 0.95,
    rotationAvailable: true,
    fertilizerDoseAvailable: false,
    rotationWaterDemand: 0.55,
  },
  {
    key: 'betel',
    nameEn: 'Betel leaf',
    nameBn: 'পান',
    aliases: ['betel', 'pan', 'পান'],
    rotationAvailable: false,
    fertilizerDoseAvailable: false,
  },
];

const CROP_BY_KEY = new Map(CROP_CATALOG.map((crop) => [crop.key, crop]));

export function getCropCatalogEntry(key: string): CropCatalogEntry | undefined {
  return CROP_BY_KEY.get(key);
}

export function inferCropKeyFromText(cropName: string): string | null {
  const normalized = cropName.trim().toLowerCase();
  if (!normalized) return null;
  for (const entry of CROP_CATALOG) {
    if (entry.aliases.some((alias) => normalized.includes(alias.toLowerCase()))) {
      return entry.key;
    }
  }
  return null;
}

export function listVerifiedCrops(): CropCatalogEntry[] {
  return CROP_CATALOG.filter((crop) => crop.rotationAvailable || crop.fertilizerDoseAvailable);
}

export const CROP_CATALOG_SOURCE = FAO_56;
