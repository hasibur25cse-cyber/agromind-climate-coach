import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, ArrowRight, Printer, Sprout } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { usePageTitle } from '@/hooks/usePageTitle';
import { cn } from '@/lib/utils';

/**
 * Public pitch deck (2026-12-16): the same honest story as /docs in
 * slide form — problem, solution, how it works, AI approach, impact
 * counting, business model (proposed, no paying customers yet) and
 * next step. Printable via the browser.
 */
const SLIDES = [
  { titleKey: 'showcase.pitch.problemTitle', bodyKey: 'showcase.pitch.problemBody' },
  { titleKey: 'showcase.pitch.solutionTitle', bodyKey: 'showcase.pitch.solutionBody' },
  { titleKey: 'showcase.pitch.demoTitle', bodyKey: 'showcase.pitch.demoBody' },
  { titleKey: 'showcase.pitch.aiTitle', bodyKey: 'showcase.pitch.aiBody' },
  { titleKey: 'showcase.pitch.impactTitle', bodyKey: 'showcase.pitch.impactBody' },
  { titleKey: 'showcase.pitch.businessTitle', bodyKey: 'showcase.pitch.businessBody' },
  { titleKey: 'showcase.pitch.nextTitle', bodyKey: 'showcase.pitch.nextBody' },
] as const;

export default function PitchPage() {
  const { t } = useTranslation();
  usePageTitle(t('showcase.pitch.title'));
  const [index, setIndex] = useState(0);
  const slide = SLIDES[index];

  return (
    <div className="container py-10 sm:py-14">
      <div className="max-w-3xl">
        <Badge variant="outline" className="border-primary/25 bg-card/80 text-primary">
          <Sprout className="h-3.5 w-3.5" aria-hidden="true" />
          {t('showcase.navPitch')}
        </Badge>
        <h1 className="mt-4 text-3xl sm:text-4xl">{t('showcase.pitch.title')}</h1>
        <p className="mt-3 leading-8 text-muted-foreground">{t('showcase.pitch.subtitle')}</p>
      </div>

      <Card className="mt-8 max-w-3xl p-6 sm:p-10">
        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
          {t('showcase.pitch.slideOf', { current: index + 1, total: SLIDES.length })}
        </p>
        <h2 className="mt-3 text-2xl sm:text-3xl">{t(slide.titleKey)}</h2>
        <p className="mt-4 text-base leading-8 text-muted-foreground sm:text-lg">
          {t(slide.bodyKey)}
        </p>
        <div className="mt-8 flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={index === 0}
            onClick={() => setIndex(index - 1)}
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            {t('showcase.pitch.prev')}
          </Button>
          <Button
            size="sm"
            disabled={index === SLIDES.length - 1}
            onClick={() => setIndex(index + 1)}
          >
            {t('showcase.pitch.next')}
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Button>
          <Button variant="ghost" size="sm" onClick={() => window.print()}>
            <Printer className="h-4 w-4" aria-hidden="true" />
            {t('showcase.pitch.print')}
          </Button>
        </div>
        <div className="mt-6 flex gap-1.5" aria-hidden="true">
          {SLIDES.map((item, dotIndex) => (
            <span
              key={item.titleKey}
              className={cn(
                'h-1.5 flex-1 rounded-full',
                dotIndex <= index ? 'bg-primary' : 'bg-muted',
              )}
            />
          ))}
        </div>
      </Card>

      <div className="mt-6 flex flex-wrap gap-3">
        <Button asChild variant="outline">
          <Link to="/demo">{t('showcase.navDemo')}</Link>
        </Button>
        <Button asChild variant="ghost">
          <Link to="/docs">{t('showcase.demo.ctaDocs')}</Link>
        </Button>
      </div>
    </div>
  );
}
