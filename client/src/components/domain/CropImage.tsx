import { useState } from 'react';
import { Sprout } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * Crop catalog key -> field photo slug in `public/images/crops/`
 * (Round 2 points 6/7: crop photos beside crop names).
 * Keys come from `server/src/data/crops.ts` (`CROP_CATALOG`); `jute`,
 * `brinjal` and `chilli` photos exist for the market list even though they
 * are not rotation catalog crops.
 */
const CROP_IMAGE_SLUGS: Record<string, string> = {
  rice: 'rice',
  wheat: 'wheat',
  maize: 'maize',
  lentil: 'lentil',
  mungbean: 'mungbean',
  potato: 'potato',
  mustard: 'mustard',
  groundnut: 'groundnut',
  soybean: 'soybean',
  sunflower: 'sunflower',
  tomato: 'tomato',
  onion: 'onion',
  cabbage: 'cabbage',
  betel: 'betel-leaf',
  jute: 'jute',
  brinjal: 'brinjal',
  chilli: 'red-chilli',
  red_chilli: 'red-chilli',
};

/**
 * Free-text crop name -> catalog key. Farm crop entries store a name, not a
 * key, so My Crops surfaces resolve the photo through this table. It mirrors
 * `nameEn` / `nameBn` / `aliases` in `server/src/data/crops.ts`.
 */
const CROP_NAME_TO_KEY: Record<string, string> = {
  rice: 'rice',
  paddy: 'rice',
  boro: 'rice',
  aman: 'rice',
  aus: 'rice',
  ধান: 'rice',
  wheat: 'wheat',
  gom: 'wheat',
  গম: 'wheat',
  maize: 'maize',
  corn: 'maize',
  bhutta: 'maize',
  ভুট্টা: 'maize',
  lentil: 'lentil',
  masur: 'lentil',
  মসুর: 'lentil',
  mungbean: 'mungbean',
  mung: 'mungbean',
  moong: 'mungbean',
  মুগ: 'mungbean',
  potato: 'potato',
  alu: 'potato',
  আলু: 'potato',
  mustard: 'mustard',
  sarisha: 'mustard',
  সরিষা: 'mustard',
  groundnut: 'groundnut',
  peanut: 'groundnut',
  chinabadam: 'groundnut',
  চিনাবাদাম: 'groundnut',
  soybean: 'soybean',
  soya: 'soybean',
  সয়াবিন: 'soybean',
  sunflower: 'sunflower',
  suryamukhi: 'sunflower',
  সূর্যমুখী: 'sunflower',
  tomato: 'tomato',
  টমেটো: 'tomato',
  onion: 'onion',
  peyaj: 'onion',
  পেঁয়াজ: 'onion',
  cabbage: 'cabbage',
  badhakopi: 'cabbage',
  বাঁধাকপি: 'cabbage',
  betel: 'betel',
  'betel leaf': 'betel',
  pan: 'betel',
  পান: 'betel',
  jute: 'jute',
  পাট: 'jute',
  brinjal: 'brinjal',
  eggplant: 'brinjal',
  বেগুন: 'brinjal',
  chilli: 'chilli',
  chili: 'chilli',
  'red chilli': 'chilli',
  মরিচ: 'chilli',
};

export function resolveCropKey(cropKey?: string | null, cropName?: string | null): string | null {
  if (cropKey && CROP_IMAGE_SLUGS[cropKey]) return cropKey;
  if (cropName) {
    const normalized = cropName.trim().toLowerCase().replace(/\s+/g, ' ');
    if (CROP_IMAGE_SLUGS[normalized]) return normalized;
    const byName = CROP_NAME_TO_KEY[normalized];
    if (byName) return byName;
  }
  return null;
}

export function cropImagePath(cropKey?: string | null, cropName?: string | null): string | null {
  const key = resolveCropKey(cropKey, cropName);
  if (!key) return null;
  const slug = CROP_IMAGE_SLUGS[key];
  return slug ? `/images/crops/${slug}.jpg` : null;
}

export function CropImage({
  cropKey,
  cropName,
  alt,
  className,
}: {
  cropKey?: string | null;
  cropName?: string | null;
  alt: string;
  className?: string;
}) {
  const src = cropImagePath(cropKey, cropName);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  if (!src || failedSrc === src) {
    return (
      <span
        className={cn('icon-tile bg-primary-soft text-primary ring-1 ring-primary/15', className)}
        aria-hidden="true"
      >
        <Sprout className="h-1/2 w-1/2" aria-hidden="true" />
      </span>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      onError={() => setFailedSrc(src)}
      className={cn('shrink-0 rounded-xl object-cover', className)}
    />
  );
}
