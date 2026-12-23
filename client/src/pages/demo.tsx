import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  CloudRainWind,
  IdCard,
  PlayCircle,
  ShieldCheck,
  Sprout,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Alert } from '@/components/ui/alert';
import { usePageTitle } from '@/hooks/usePageTitle';
import { cn } from '@/lib/utils';

/**
 * Public demo mode (2026-12-16): judges and new users can walk through
 * Risk → Action → Proof without an account. Everything shown is a
 * clearly labelled sample — no real farm, weather or price data is
 * presented, and no account data is touched.
 */
export default function DemoPage() {
  const { t } = useTranslation();
  usePageTitle(t('showcase.demo.title'));
  const [step, setStep] = useState(0);

  const steps = [
    { titleKey: 'showcase.demo.step1Title', bodyKey: 'showcase.demo.step1Body', icon: CloudRainWind },
    { titleKey: 'showcase.demo.step2Title', bodyKey: 'showcase.demo.step2Body', icon: CheckCircle2 },
    { titleKey: 'showcase.demo.step3Title', bodyKey: 'showcase.demo.step3Body', icon: ShieldCheck },
  ];
  const features = [
    { titleKey: 'showcase.demo.floodTitle', bodyKey: 'showcase.demo.floodBody', icon: CloudRainWind },
    { titleKey: 'showcase.demo.farmerTitle', bodyKey: 'showcase.demo.farmerBody', icon: IdCard },
    { titleKey: 'showcase.demo.impactTitle', bodyKey: 'showcase.demo.impactBody', icon: BarChart3 },
  ];
  const ActiveIcon = steps[step].icon;

  return (
    <div className="container py-10 sm:py-14">
      <div className="max-w-3xl">
        <Badge variant="outline" className="border-primary/25 bg-card/80 text-primary">
          <PlayCircle className="h-3.5 w-3.5" aria-hidden="true" />
          {t('showcase.demo.noLogin')}
        </Badge>
        <h1 className="mt-4 text-3xl sm:text-4xl">{t('showcase.demo.title')}</h1>
        <p className="mt-3 leading-8 text-muted-foreground">{t('showcase.demo.subtitle')}</p>
      </div>

      <Alert variant="info" className="mt-6 max-w-3xl">
        {t('showcase.demo.sampleNote')}
      </Alert>

      <div className="mt-8 grid gap-3 sm:grid-cols-3" role="tablist" aria-label={t('showcase.demo.title')}>
        {steps.map((item, index) => (
          <button
            key={item.titleKey}
            type="button"
            role="tab"
            id={`demo-tab-${index}`}
            aria-selected={step === index}
            aria-controls="demo-step-panel"
            onClick={() => setStep(index)}
            className={cn(
              'rounded-2xl border p-4 text-start transition hover:shadow-md',
              step === index
                ? 'border-primary/40 bg-primary-soft/40'
                : 'border-border/80 bg-card',
            )}
          >
            <item.icon className="h-5 w-5 text-primary" aria-hidden="true" />
            <span className="mt-2 block font-semibold">{t(item.titleKey)}</span>
          </button>
        ))}
      </div>

      <Card className="mt-4 max-w-3xl p-6" role="tabpanel" id="demo-step-panel" aria-labelledby={`demo-tab-${step}`}>
        <ActiveIcon className="h-8 w-8 text-primary" aria-hidden="true" />
        <h2 className="mt-3 text-xl">{t(steps[step].titleKey)}</h2>
        <p className="mt-2 leading-8 text-muted-foreground">{t(steps[step].bodyKey)}</p>
        {step < steps.length - 1 ? (
          <Button className="mt-4" size="sm" onClick={() => setStep(step + 1)}>
            {t('common.next')}
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Button>
        ) : null}
      </Card>

      <div className="mt-8 grid gap-4 md:grid-cols-3">
        {features.map((feature) => (
          <Card key={feature.titleKey} className="p-5">
            <feature.icon className="h-6 w-6 text-primary" aria-hidden="true" />
            <h2 className="mt-3 text-base">{t(feature.titleKey)}</h2>
            <p className="mt-2 text-sm leading-7 text-muted-foreground">{t(feature.bodyKey)}</p>
          </Card>
        ))}
      </div>

      <div className="mt-8 flex flex-wrap gap-3">
        <Button asChild>
          <Link to="/register">
            <Sprout className="h-4 w-4" aria-hidden="true" />
            {t('showcase.demo.ctaRegister')}
          </Link>
        </Button>
        <Button asChild variant="outline">
          <Link to="/pitch">{t('showcase.demo.ctaPitch')}</Link>
        </Button>
        <Button asChild variant="ghost">
          <Link to="/docs">{t('showcase.demo.ctaDocs')}</Link>
        </Button>
      </div>
    </div>
  );
}
