import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { CheckCircle2, Circle, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import type { Farm } from '@/api/types';

export const assistantVisitedKey = (userId: string) => `agromind:assistant-visited:${userId}`;
const dismissedKey = (userId: string) => `agromind:onboarding-dismissed:${userId}`;

function readFlag(key: string): boolean {
  try {
    return window.localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}

/**
 * Getting-started checklist, rendered BELOW the dashboard top-four.
 * Steps derive from real data (farms, crop entries, advice records);
 * assistant visit + dismissal are per-user localStorage flags. Hides
 * itself when every step is done or the farmer dismisses it.
 */
export function OnboardingChecklist({
  userId,
  farms,
  hasAdvice,
}: {
  userId?: string;
  farms: Farm[];
  hasAdvice: boolean;
}) {
  const { t } = useTranslation();
  const [dismissed, setDismissed] = useState(() => (userId ? readFlag(dismissedKey(userId)) : false));

  if (!userId || dismissed) return null;

  const hasFarm = farms.length > 0;
  const hasCrop = farms.some((farm) => (farm.crops ?? []).length > 0);
  const adviceDone = hasAdvice || readFlag(assistantVisitedKey(userId));
  const steps = [
    { done: hasFarm, label: t('extras.onboardingFarm'), to: '/app/farms/new' },
    {
      done: hasCrop,
      label: t('extras.onboardingCrop'),
      to: hasFarm ? `/app/farms/${farms[0].id}` : '/app/farms/new',
    },
    { done: adviceDone, label: t('extras.onboardingAdvice'), to: '/app/assistant' },
  ];
  if (steps.every((step) => step.done)) return null;

  const dismiss = () => {
    try {
      window.localStorage.setItem(dismissedKey(userId), '1');
    } catch {
      /* storage unavailable: hide for this session only */
    }
    setDismissed(true);
  };

  return (
    <Card className="mt-6 border-primary/25">
      <CardHeader className="flex-row items-start justify-between gap-3 pb-2">
        <div>
          <CardTitle className="text-base">{t('extras.onboardingTitle')}</CardTitle>
          <CardDescription>{t('extras.onboardingSubtitle')}</CardDescription>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="shrink-0 text-muted-foreground"
          onClick={dismiss}
          aria-label={t('extras.onboardingDismiss')}
        >
          <X className="h-4 w-4" aria-hidden="true" />
          <span className="hidden sm:inline">{t('extras.onboardingDismiss')}</span>
        </Button>
      </CardHeader>
      <CardContent>
        <ol className="space-y-2">
          {steps.map((step) => (
            <li key={step.label}>
              {step.done ? (
                <span className="flex items-center gap-2.5 text-sm text-muted-foreground">
                  <CheckCircle2 className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
                  <span className="line-through">{step.label}</span>
                  <span className="text-xs font-semibold text-primary">{t('extras.onboardingDone')}</span>
                </span>
              ) : (
                <Link
                  to={step.to}
                  className="flex min-h-11 items-center gap-2.5 rounded-lg px-1 text-sm font-semibold hover:bg-muted"
                >
                  <Circle className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
                  {step.label}
                </Link>
              )}
            </li>
          ))}
        </ol>
      </CardContent>
    </Card>
  );
}
