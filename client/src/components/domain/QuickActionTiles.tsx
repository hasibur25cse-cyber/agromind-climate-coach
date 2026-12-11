import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { accentToneClasses, type AccentTone } from '@/components/common/AccentTile';

/**
 * Assistant quick actions as earthy accent tiles (plan-2 design track).
 * Component only — the assistant page keeps its own state/handlers and just
 * renders these. 44px minimum touch target.
 */
export interface QuickActionTileItem<K extends string> {
  key: K;
  label: string;
  icon: LucideIcon;
  tone: AccentTone;
}

export function QuickActionTiles<K extends string>({
  actions,
  disabled,
  onSelect,
}: {
  actions: QuickActionTileItem<K>[];
  disabled?: boolean;
  onSelect: (key: K) => void;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {actions.map((action) => {
        const Icon = action.icon;
        return (
          <button
            key={action.key}
            type="button"
            disabled={disabled}
            onClick={() => onSelect(action.key)}
            className={cn(
              'inline-flex min-h-11 items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-semibold ring-1 transition-opacity disabled:cursor-not-allowed disabled:opacity-50',
              accentToneClasses(action.tone),
            )}
          >
            <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
            {action.label}
          </button>
        );
      })}
    </div>
  );
}
