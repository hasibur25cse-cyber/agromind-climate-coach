import { useState } from 'react';
import { Package } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * Fertilizer product id -> sack photo slug in `public/images/fertilizers/`.
 *
 * Product ids come from `FERTILIZER_PRODUCTS` in
 * `server/src/data/fertilizerRules.ts`; slugs are the asset file names
 * generated for Round 2 point 5 (sack photo beside each product name).
 * Products with no photo (e.g. `ammonium_nitrate`, which is not selectable
 * in the app) fall back to a Package icon tile.
 */
const FERTILIZER_IMAGE_SLUGS: Record<string, string> = {
  urea: 'urea',
  dap: 'dap',
  tsp: 'tsp',
  ssp: 'ssp',
  mop: 'mop',
  sop: 'sop',
  gypsum: 'gypsum',
  lime: 'lime',
  zinc_sulfate: 'zinc-sulphate',
  map: 'map',
  ammonium_sulphate: 'ammonium-sulphate',
  magnesium_sulphate: 'magnesium-sulphate',
  boric_acid: 'boric-acid',
  zinc_oxide: 'zinc-oxide',
  manganese_sulphate: 'manganese-sulphate',
};

export function fertilizerImagePath(productId?: string | null): string | null {
  if (!productId) return null;
  const slug = FERTILIZER_IMAGE_SLUGS[productId];
  return slug ? `/images/fertilizers/${slug}.jpg` : null;
}

export function FertilizerImage({
  productId,
  alt,
  className,
}: {
  productId?: string | null;
  alt: string;
  className?: string;
}) {
  const src = fertilizerImagePath(productId);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  if (!src || failedSrc === src) {
    return (
      <span
        className={cn('icon-tile bg-primary-soft text-primary ring-1 ring-primary/15', className)}
        aria-hidden="true"
      >
        <Package className="h-1/2 w-1/2" aria-hidden="true" />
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
