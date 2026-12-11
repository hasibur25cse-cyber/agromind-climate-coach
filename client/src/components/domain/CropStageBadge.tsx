import { Flower2, Sprout, Sun, Tractor, Wheat, type LucideIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import { accentToneClasses, type AccentTone } from '@/components/common/AccentTile';

/** Crop-stage indicator in the earthy accent language (plan-2 design). */
const STAGE_STYLE: Record<string, { icon: LucideIcon; tone: AccentTone }> = {
  sowing: { icon: Sprout, tone: 'leaf' },
  vegetative: { icon: Sun, tone: 'teal' },
  flowering: { icon: Flower2, tone: 'mustard' },
  ripening: { icon: Wheat, tone: 'brown' },
  harvest: { icon: Tractor, tone: 'terracotta' },
};

export function CropStageBadge({ stage, className }: { stage?: string | null; className?: string }) {
  const { t } = useTranslation();
  if (!stage || !STAGE_STYLE[stage]) {
    return <span className={className}>{t('common.notAvailable')}</span>;
  }
  const { icon: Icon, tone } = STAGE_STYLE[stage];
  return (
    <span
      className={cn(
        'inline-flex min-h-8 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ring-1',
        accentToneClasses(tone),
        className,
      )}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      {t(`cropStage.${stage}`)}
    </span>
  );
}
