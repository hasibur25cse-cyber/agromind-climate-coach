import { useState } from 'react';
import { Bug } from 'lucide-react';
import { cn } from '@/lib/utils';
import { cropImagePath } from './CropImage';

/**
 * Item photos beside names (plan-2 design track — same idea as the existing
 * fertilizer-sack and crop photos). Real documentary photos, licences in
 * `@/lib/photoCredits`. Entries without a verified photo fall back to the
 * crop's own field photo, then to a plain icon tile. Never a placeholder
 * image pretending to be the pest.
 */

/** Pest/disease English name (server pestRisks.ts) -> photo slug. */
const PEST_IMAGE_SLUGS: Record<string, string> = {
  'stem borer': 'rice-stem-borer',
  'brown planthopper': 'brown-planthopper',
  'leaf folder': 'rice-leaf-folder',
  blast: 'rice-blast',
  'bacterial leaf blight': 'bacterial-leaf-blight',
  'sheath blight': 'sheath-blight',
  aphid: 'aphid',
  'late blight': 'potato-late-blight',
  'fruit borer': 'fruit-borer',
  'shoot and fruit borer': 'fruit-borer',
  'pod borer': 'fruit-borer',
  thrips: 'thrips',
  'diamondback moth': 'diamondback-moth',
};

export function pestImagePath(pestNameEn?: string | null, cropKey?: string | null): string | null {
  const slug = pestNameEn ? PEST_IMAGE_SLUGS[pestNameEn.trim().toLowerCase()] : undefined;
  if (slug) return `/images/pests/${slug}.jpg`;
  return cropImagePath(cropKey);
}

export function hasPestPhoto(pestNameEn?: string | null): boolean {
  return Boolean(pestNameEn && PEST_IMAGE_SLUGS[pestNameEn.trim().toLowerCase()]);
}

export function PestImage({
  pestNameEn,
  cropKey,
  alt,
  className,
}: {
  pestNameEn?: string | null;
  cropKey?: string | null;
  alt: string;
  className?: string;
}) {
  const src = pestImagePath(pestNameEn, cropKey);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  if (!src || failedSrc === src) {
    return (
      <span
        className={cn(
          'icon-tile shrink-0 bg-[hsl(16_72%_90%)] text-[hsl(14_65%_34%)] ring-1 ring-[hsl(16_60%_62%)]/40 dark:bg-[hsl(14_40%_19%)] dark:text-[hsl(18_80%_74%)]',
          className,
        )}
        aria-hidden="true"
      >
        <Bug className="h-1/2 w-1/2" aria-hidden="true" />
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

export type WeatherRiskKey = 'heat' | 'heavy_rain' | 'drought' | 'cold_wave';

const RISK_IMAGE_SLUGS: Record<WeatherRiskKey, string> = {
  heat: 'heat',
  heavy_rain: 'heavy-rain',
  drought: 'drought',
  cold_wave: 'cold-wave',
};

export function riskImagePath(type: string): string | null {
  const slug = RISK_IMAGE_SLUGS[type as WeatherRiskKey];
  return slug ? `/images/risks/${slug}.jpg` : null;
}

export function RiskPhoto({
  type,
  alt,
  className,
}: {
  type: string;
  alt: string;
  className?: string;
}) {
  const src = riskImagePath(type);
  const [failed, setFailed] = useState(false);
  if (!src || failed) return null;
  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      onError={() => setFailed(true)}
      className={cn('w-full object-cover', className)}
    />
  );
}

export type SeasonKey = 'kharif1' | 'kharif2' | 'rabi';

export function seasonImagePath(season: SeasonKey): string {
  return `/images/seasons/${season}.jpg`;
}
