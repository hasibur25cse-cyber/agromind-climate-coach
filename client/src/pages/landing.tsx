import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ArrowRight,
  Ban,
  BadgeCheck,
  BookOpenCheck,
  Check,
  ChevronRight,
  ClipboardList,
  CloudRain,
  Droplets,
  ExternalLink,
  Globe2,
  Handshake,
  Languages,
  Link2,
  MapPinned,
  MessagesSquare,
  Radar,
  Satellite,
  Users,
  ShieldCheck,
  Sprout,
  Store,
  Wheat,
} from 'lucide-react';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { SectionHeading } from '@/components/common/States';
import { RecommendCard } from '@/components/landing/RecommendCard';
import { usePageTitle } from '@/hooks/usePageTitle';
import { cn } from '@/lib/utils';
import type { LucideIcon } from 'lucide-react';

function Reveal({
  children,
  delay = 0,
  className,
  immediate = false,
}: {
  children: React.ReactNode;
  delay?: number;
  className?: string;
  immediate?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(immediate);

  useEffect(() => {
    if (immediate) return;
    const element = ref.current;
    if (!element) return;
    if (typeof IntersectionObserver === 'undefined') {
      setShown(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setShown(true);
          observer.disconnect();
        }
      },
      { rootMargin: '-70px 0px' },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [immediate]);

  return (
    <div
      ref={ref}
      className={cn(
        'transition-[opacity,transform] duration-700 ease-out',
        shown ? 'translate-y-0 opacity-100' : 'translate-y-4 opacity-0',
        className,
      )}
      style={{ transitionDelay: shown && delay ? `${delay * 1000}ms` : undefined }}
    >
      {children}
    </div>
  );
}

function TopoLines({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 600 400"
      className={cn('pointer-events-none absolute text-primary/[0.07]', className)}
      aria-hidden="true"
      focusable="false"
    >
      <g fill="none" stroke="currentColor" strokeWidth="1.2">
        {Array.from({ length: 11 }).map((_, index) => (
          <path
            key={index}
            d={`M-30 ${40 + index * 31}c80-24 128 6 196 0s112-30 190-10 110 6 190-14 58-10 58-10`}
          />
        ))}
      </g>
    </svg>
  );
}

const keyFeatures: { icon: LucideIcon; titleKey: string; bodyKey: string; tone: string }[] = [
  {
    icon: CloudRain,
    titleKey: 'landing.keyFeatures.weatherTitle',
    bodyKey: 'landing.keyFeatures.weatherBody',
    tone: 'bg-tab-rotation-soft text-tab-rotation ring-tab-rotation/20',
  },
  {
    icon: Store,
    titleKey: 'landing.keyFeatures.marketTitle',
    bodyKey: 'landing.keyFeatures.marketBody',
    tone: 'bg-tab-fertilizer-soft text-tab-fertilizer ring-tab-fertilizer/20',
  },
  {
    icon: MessagesSquare,
    titleKey: 'landing.keyFeatures.assistantTitle',
    bodyKey: 'landing.keyFeatures.assistantBody',
    tone: 'bg-tab-backtest-soft text-tab-backtest ring-tab-backtest/20',
  },
  {
    icon: Users,
    titleKey: 'landing.keyFeatures.communityTitle',
    bodyKey: 'landing.keyFeatures.communityBody',
    tone: 'bg-clay-soft text-clay ring-clay/20',
  },
];

const sources: { icon: LucideIcon; nameKey: string; bodyKey: string; limitKey: string; href: string }[] = [
  {
    icon: Satellite,
    nameKey: 'landing.sources.nasaName',
    bodyKey: 'landing.sources.nasaBody',
    limitKey: 'landing.sources.nasaLimit',
    href: 'https://power.larc.nasa.gov/',
  },
  {
    icon: Globe2,
    nameKey: 'landing.sources.sentinelName',
    bodyKey: 'landing.sources.sentinelBody',
    limitKey: 'landing.sources.sentinelLimit',
    href: 'https://sentinel.esa.int/web/sentinel/missions/sentinel-2',
  },
  {
    icon: Droplets,
    nameKey: 'landing.sources.waporName',
    bodyKey: 'landing.sources.waporBody',
    limitKey: 'landing.sources.waporLimit',
    href: 'https://www.fao.org/wapor',
  },
  {
    icon: Wheat,
    nameKey: 'landing.sources.cgiarName',
    bodyKey: 'landing.sources.cgiarBody',
    limitKey: 'landing.sources.cgiarLimit',
    href: 'https://www.cgiar.org/',
  },
  {
    icon: MapPinned,
    nameKey: 'landing.sources.agromonitoringName',
    bodyKey: 'landing.sources.agromonitoringBody',
    limitKey: 'landing.sources.agromonitoringLimit',
    href: 'https://agromonitoring.com/',
  },
];

export default function LandingPage() {
  const { t } = useTranslation();
  usePageTitle();
  const faqs = t('landing.faq.items', { returnObjects: true }) as { q: string; a: string }[];
  return (
    <>
      {/* Hero: real paddy-field photograph (Wikimedia Commons, CC BY-SA 4.0 —
          credit in the footer) under a plain dark-green scrim for legibility. */}
      <section className="relative isolate overflow-hidden bg-primary">
        <img
          src="/images/landing/hero-paddy-field.jpg"
          alt={t('landing.hero.photoAlt')}
          className="absolute inset-0 -z-10 h-full w-full object-cover"
          fetchPriority="high"
        />
        <div className="absolute inset-0 -z-10 bg-[hsl(158_38%_7%/0.58)]" aria-hidden="true" />
        <div className="container relative pb-32 pt-14 sm:pb-36 sm:pt-20 lg:pt-24">
          <Reveal immediate>
            <div className="max-w-2xl">
              <Badge
                variant="outline"
                className="gap-2 border-white/30 bg-black/25 py-1.5 ps-2.5 pe-3.5 text-xs text-white"
              >
                <span className="grid h-5 w-5 place-items-center rounded-full bg-accent text-accent-foreground">
                  <Sprout className="h-3 w-3" aria-hidden="true" />
                </span>
                {t('landing.hero.eyebrow')}
              </Badge>
              <h1 className="display-title mt-6 text-4xl font-bold leading-[1.15] text-white sm:text-5xl">
                {t('landing.hero.title')}
              </h1>
              <p className="mt-5 max-w-xl text-base leading-8 text-white/90 sm:text-lg">
                {t('landing.hero.subtitle')}
              </p>
              <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                <Button asChild size="lg" className="bg-accent text-accent-foreground hover:bg-accent/90">
                  <Link to="/register">
                    {t('landing.hero.primaryCta')}
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </Button>
                <Button
                  asChild
                  size="lg"
                  variant="outline"
                  className="border-white/50 bg-transparent text-white hover:bg-white/10 hover:text-white"
                >
                  <a href="#how-it-works">{t('landing.hero.secondaryCta')}</a>
                </Button>
              </div>
              <p className="mt-5 flex max-w-lg items-start gap-2 text-xs leading-6 text-white/85">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                {t('landing.hero.trustLine')}
              </p>
              <div className="mt-7 flex flex-wrap gap-2">
                {[
                  { icon: Satellite, key: 'landing.hero.badgeOne' },
                  { icon: BookOpenCheck, key: 'landing.hero.badgeTwo' },
                  { icon: Languages, key: 'landing.hero.badgeThree' },
                ].map((item) => {
                  const Icon = item.icon;
                  return (
                    <span
                      key={item.key}
                      className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-black/25 px-3 py-1.5 text-2xs font-semibold text-white"
                    >
                      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                      {t(item.key)}
                    </span>
                  );
                })}
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      {/* Floating recommendation tool overlapping the hero. */}
      <section className="container relative z-10 -mt-24 sm:-mt-28" aria-label={t('landing.recommend.title')}>
        <Reveal immediate delay={0.1} className="mx-auto max-w-4xl">
          <RecommendCard />
        </Reveal>
      </section>

      <section id="features" className="cv-auto scroll-mt-24 py-12 sm:py-16">
        <div className="container">
          <Reveal>
            <SectionHeading
              eyebrow={t('landing.keyFeatures.eyebrow')}
              title={t('landing.keyFeatures.title')}
              align="center"
            />
          </Reveal>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {keyFeatures.map((feature, index) => {
              const Icon = feature.icon;
              return (
                <Reveal key={feature.titleKey} delay={index * 0.05}>
                  <Card className="premium-card-hover h-full p-6 text-center sm:text-start">
                    <span
                      className={cn(
                        'mx-auto grid h-14 w-14 place-items-center rounded-full ring-1 sm:mx-0',
                        feature.tone,
                      )}
                    >
                      <Icon className="h-6 w-6" aria-hidden="true" />
                    </span>
                    <h3 className="mt-4 text-base">{t(feature.titleKey)}</h3>
                    <p className="mt-2 text-sm leading-7 text-muted-foreground">{t(feature.bodyKey)}</p>
                  </Card>
                </Reveal>
              );
            })}
          </div>
        </div>
      </section>

      <section id="how-it-works" className="cv-auto scroll-mt-24 py-12 sm:py-16">
        <div className="container">
          <Reveal>
            <SectionHeading
              eyebrow={t('landing.steps.eyebrow')}
              title={t('landing.steps.title')}
              description={t('landing.steps.subtitle')}
              align="center"
            />
          </Reveal>
          <div className="relative mt-9 grid gap-6 md:grid-cols-3 md:gap-8">
            <div className="absolute inset-x-[16%] top-7 hidden h-px bg-gradient-to-r from-warning/30 via-primary/30 to-accent/30 md:block" aria-hidden="true" />
            {[
              { icon: Radar, title: 'landing.steps.oneTitle', body: 'landing.steps.oneBody', tone: 'bg-warning-soft text-warning ring-warning/20' },
              { icon: ClipboardList, title: 'landing.steps.twoTitle', body: 'landing.steps.twoBody', tone: 'bg-primary-soft text-primary ring-primary/20' },
              { icon: BadgeCheck, title: 'landing.steps.threeTitle', body: 'landing.steps.threeBody', tone: 'bg-accent-soft text-accent ring-accent/20' },
            ].map((item, index) => {
              const Icon = item.icon;
              return (
                <Reveal key={item.title} delay={index * 0.08} className="relative">
                  <div className="flex h-full flex-col items-center text-center">
                    <span className={cn('icon-tile relative z-10 h-14 w-14 rounded-2xl border-[5px] border-background ring-1', item.tone)}>
                      <Icon className="h-6 w-6" aria-hidden="true" />
                      <span className="absolute -end-2 -top-2 grid h-6 w-6 place-items-center rounded-full border-2 border-background bg-foreground text-[0.65rem] font-bold text-background">
                        {index + 1}
                      </span>
                    </span>
                    <h3 className="mt-4 text-lg">{t(item.title)}</h3>
                    <p className="mt-2 max-w-xs text-sm leading-7 text-muted-foreground">{t(item.body)}</p>
                  </div>
                </Reveal>
              );
            })}
          </div>
        </div>
      </section>

      <section id="about" className="cv-auto scroll-mt-24 border-y border-border bg-primary-soft/40 py-12 sm:py-16">
        <div className="container">
          <div className="grid items-center gap-10 lg:grid-cols-2">
            <Reveal>
              <img
                src="/images/landing/about-seedlings.jpg"
                alt={t('landing.about.photoAlt')}
                loading="lazy"
                className="aspect-[4/3] w-full rounded-3xl border border-border object-cover shadow-premium"
              />
            </Reveal>
            <Reveal delay={0.08}>
              <div>
                <p className="mb-2 text-xs font-bold uppercase tracking-[0.18em] text-accent">
                  {t('landing.about.eyebrow')}
                </p>
                <h2 className="text-3xl sm:text-4xl">{t('landing.about.title')}</h2>
                <p className="mt-4 max-w-xl leading-8 text-muted-foreground">{t('landing.about.body')}</p>
                <p className="mt-3 max-w-xl font-medium leading-8 text-primary">{t('landing.about.whyLine')}</p>
                <ul className="mt-6 space-y-3">
                  {[
                    t('landing.about.pointOne'),
                    t('landing.about.pointTwo'),
                    t('landing.about.pointThree'),
                    t('landing.about.pointFour'),
                  ].map((point) => (
                    <li key={point} className="flex items-start gap-2.5 text-sm">
                      <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-primary-soft text-primary">
                        <Check className="h-3 w-3" aria-hidden="true" />
                      </span>
                      {point}
                    </li>
                  ))}
                </ul>
                <div className="mt-7 flex flex-wrap gap-3">
                  <Button asChild size="lg">
                    <Link to="/register">
                      {t('landing.about.cta')}
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Link>
                  </Button>
                  <Button asChild size="lg" variant="outline">
                    <Link to="/about-ai">{t('landing.cta.secondary')}</Link>
                  </Button>
                </div>
              </div>
            </Reveal>
          </div>
        </div>
      </section>
      {/* Trust: data sources + honest limitations in one compact section. */}
      <section id="sources" className="cv-auto scroll-mt-24 border-b border-border py-12 sm:py-16">
        <div className="container">
          <Reveal>
            <SectionHeading
              eyebrow={t('landing.trust.eyebrow')}
              title={t('landing.trust.title')}
              description={t('landing.trust.subtitle')}
              align="center"
            />
          </Reveal>
          <div className="mt-9 grid items-start gap-5 lg:grid-cols-2">
            <Reveal>
              <Card className="p-5 sm:p-6">
                <ul className="divide-y divide-border">
                  {sources.map((source) => {
                    const Icon = source.icon;
                    return (
                      <li key={source.nameKey} className="flex gap-3.5 py-4 first:pt-0 last:pb-0">
                        <span className="icon-tile h-10 w-10 shrink-0 bg-accent-soft text-accent ring-1 ring-accent/15">
                          <Icon className="h-5 w-5" aria-hidden="true" />
                        </span>
                        <div className="min-w-0">
                          <h3 className="flex flex-wrap items-center gap-2 text-base">
                            {t(source.nameKey)}
                            <a
                              href={source.href}
                              target="_blank"
                              rel="noreferrer noopener"
                              className="inline-flex items-center gap-1 rounded-full border border-accent/20 bg-accent-soft/60 px-2 py-0.5 text-2xs font-semibold text-accent transition hover:bg-accent-soft"
                              aria-label={`${t(source.nameKey)} — ${t('common.opensInNewTab')}`}
                            >
                              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                            </a>
                          </h3>
                          <p className="mt-1 text-sm leading-6 text-muted-foreground">{t(source.bodyKey)}</p>
                          <p className="mt-1 text-xs leading-6 text-muted-foreground">
                            <span className="font-bold text-warning">{t('landing.sources.limitLabel')}:</span>{' '}
                            {t(source.limitKey)}
                          </p>
                        </div>
                      </li>
                    );
                  })}
                </ul>
                <p className="mt-5 border-t border-border pt-4 text-xs leading-6 text-muted-foreground">
                  {t('landing.sources.disclaimer')}
                </p>
              </Card>
            </Reveal>
            <Reveal delay={0.08}>
              <div id="honesty" className="scroll-mt-24 rounded-3xl border border-primary/25 bg-primary p-5 text-primary-foreground shadow-premium sm:p-6">
                <p className="mb-2 text-xs font-bold uppercase tracking-[0.18em] text-primary-foreground/70">
                  {t('landing.honesty.eyebrow')}
                </p>
                <h3 className="text-2xl text-primary-foreground">{t('landing.honesty.title')}</h3>
                <p className="mt-2 text-sm leading-7 text-primary-foreground/75">{t('landing.honesty.subtitle')}</p>
                <div className="mt-5 space-y-3">
                  {[
                    { icon: Link2, title: 'landing.honesty.oneTitle', body: 'landing.honesty.oneBody' },
                    { icon: BadgeCheck, title: 'landing.honesty.twoTitle', body: 'landing.honesty.twoBody' },
                    { icon: Ban, title: 'landing.honesty.threeTitle', body: 'landing.honesty.threeBody' },
                    { icon: Handshake, title: 'landing.honesty.fourTitle', body: 'landing.honesty.fourBody' },
                  ].map((item) => {
                    const Icon = item.icon;
                    return (
                      <div key={item.title} className="flex gap-3 rounded-2xl border border-primary-foreground/15 bg-primary-foreground/[0.06] p-4">
                        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-primary-foreground/15 bg-primary-foreground/10">
                          <Icon className="h-[1.1rem] w-[1.1rem]" aria-hidden="true" />
                        </span>
                        <div>
                          <h4 className="text-sm font-semibold text-primary-foreground">{t(item.title)}</h4>
                          <p className="mt-1 text-sm leading-6 text-primary-foreground/75">{t(item.body)}</p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </Reveal>
          </div>
        </div>
      </section>

      {/* Officers: one compact strip instead of a full section. */}
      <section id="for-officers" className="cv-auto scroll-mt-24 py-10 sm:py-12">
        <div className="container">
          <Reveal>
            <div className="flex flex-col gap-5 rounded-3xl bg-banner px-6 py-6 text-banner-foreground shadow-sm sm:flex-row sm:items-center sm:justify-between sm:px-8">
              <div className="min-w-0">
                <p className="mb-1 text-xs font-bold uppercase tracking-[0.18em] text-banner-soft">
                  {t('landing.officers.eyebrow')}
                </p>
                <h2 className="text-2xl sm:text-3xl">{t('landing.officers.title')}</h2>
                <p className="mt-1.5 max-w-xl text-sm leading-7 text-banner-foreground/85">
                  {t('landing.officers.stripBody')}
                </p>
              </div>
              <Button asChild size="lg" className="shrink-0">
                <Link to="/register">
                  {t('landing.officers.cta')}
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </Button>
            </div>
          </Reveal>
        </div>
      </section>


      {/* Business teaser (Round 3 G): compact strip to the public /docs page.
          Proposed prices are labelled proposed; no traction is claimed. */}
      <section id="business" className="cv-auto scroll-mt-24 pb-10 sm:pb-12">
        <div className="container">
          <Reveal>
            <div className="rounded-3xl border border-primary/25 bg-card px-6 py-6 shadow-sm sm:px-8">
              <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
                <div className="min-w-0 max-w-xl">
                  <p className="mb-1 text-xs font-bold uppercase tracking-[0.18em] text-primary">
                    {t('r3g.teaserEyebrow')}
                  </p>
                  <h2 className="text-2xl sm:text-3xl">{t('r3g.teaserTitle')}</h2>
                  <p className="mt-1.5 text-sm leading-7 text-muted-foreground">
                    {t('r3g.teaserBody')}
                  </p>
                  <p className="mt-2 text-xs text-muted-foreground">{t('r3g.teaserNote')}</p>
                </div>
                <div className="shrink-0">
                  <ul className="flex flex-wrap gap-2 lg:justify-end">
                    {[t('r3g.teaserFarmer'), t('r3g.teaserOfficer'), t('r3g.teaserApi')].map(
                      (label) => (
                        <li
                          key={label}
                          className="rounded-full border border-primary/25 bg-primary-soft/40 px-3 py-1.5 text-xs font-semibold text-primary"
                        >
                          {label}
                        </li>
                      ),
                    )}
                  </ul>
                  <Button asChild size="lg" className="mt-4 w-full lg:w-auto">
                    <Link to="/docs">
                      {t('r3g.teaserCta')}
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Link>
                  </Button>
                </div>
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      {/* Pilot + proposed pricing: honest — no paying customers yet,
          prices are proposals from docs/BUSINESS_MODEL_CANVAS.md. */}
      <section id="pilot" className="cv-auto scroll-mt-24 pb-12 sm:pb-16">
        <div className="container">
          <Reveal>
            <SectionHeading
              eyebrow={t('landing.pilot.title')}
              title={t('landing.pilot.title')}
              description={t('landing.pilot.subtitle')}
            />
          </Reveal>
          <Reveal delay={0.05}>
            <p className="mx-auto mt-4 max-w-3xl rounded-2xl border border-warning/40 bg-warning-soft/50 px-4 py-3 text-center text-sm leading-6">
              {t('landing.pilot.honestNote')}
            </p>
          </Reveal>
          <div className="mt-8 grid gap-4 md:grid-cols-3">
            {(
              [
                ['farmerTitle', 'farmerPrice', 'farmerBody'],
                ['officerTitle', 'officerPrice', 'officerBody'],
                ['apiTitle', 'apiPrice', 'apiBody'],
              ] as const
            ).map(([titleKey, priceKey, bodyKey], index) => (
              <Reveal key={titleKey} delay={index * 0.06}>
                <div className="h-full rounded-3xl border border-border bg-card px-6 py-6 shadow-sm">
                  <h3 className="text-lg font-bold">{t(`landing.pilot.${titleKey}`)}</h3>
                  <p className="mt-2 text-xl font-extrabold text-primary">
                    {t(`landing.pilot.${priceKey}`)}
                  </p>
                  <p className="mt-2 text-sm leading-7 text-muted-foreground">
                    {t(`landing.pilot.${bodyKey}`)}
                  </p>
                </div>
              </Reveal>
            ))}
          </div>
          <Reveal delay={0.1}>
            <div className="mt-8 text-center">
              <p className="mx-auto max-w-2xl text-sm leading-7 text-muted-foreground">
                {t('landing.pilot.contactBody')}
              </p>
              <Button asChild size="lg" className="mt-4">
                <Link to="/app/help">
                  {t('landing.pilot.contact')}
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </Button>
            </div>
          </Reveal>
        </div>
      </section>

      <section id="faq" className="cv-auto scroll-mt-24 border-y border-border bg-sand/70 py-12 sm:py-16">
        <div className="container">
          <div className="grid gap-10 lg:grid-cols-[0.8fr_1.2fr]">
            <Reveal>
              <SectionHeading eyebrow={t('landing.nav.faq')} title={t('landing.faq.title')} description={t('landing.faq.subtitle')} />
            </Reveal>
            <Reveal delay={0.08}>
              <Accordion type="single" collapsible className="rounded-2xl border border-border/80 bg-card px-5 shadow-premium">
                {faqs.map((item, index) => (
                  <AccordionItem key={index} value={`item-${index}`} className="last:border-b-0">
                    <AccordionTrigger>{item.q}</AccordionTrigger>
                    <AccordionContent>{item.a}</AccordionContent>
                  </AccordionItem>
                ))}
              </Accordion>
            </Reveal>
          </div>
        </div>
      </section>

      <section className="cv-auto py-12 sm:py-16">
        <div className="container">
          <Reveal>
            <div className="relative overflow-hidden rounded-3xl border border-primary/30 bg-gradient-to-br from-primary via-primary to-[hsl(160_48%_15%)] px-6 py-10 text-center text-primary-foreground shadow-premium sm:px-12 sm:py-12">
              <div className="absolute inset-0 bg-[radial-gradient(ellipse_50%_60%_at_80%_0%,hsl(var(--accent)/0.3),transparent_60%),radial-gradient(ellipse_40%_50%_at_10%_100%,hsl(38_92%_55%/0.16),transparent_65%)]" aria-hidden="true" />
              <TopoLines className="-left-24 -top-10 h-80 w-[560px] text-primary-foreground/10" />
              <div className="relative mx-auto max-w-2xl">
                <p className="text-xs font-bold uppercase tracking-[0.18em] text-primary-foreground/70">
                  {t('landing.cta.eyebrow')}
                </p>
                <h2 className="mt-3 text-3xl text-primary-foreground sm:text-4xl">{t('landing.cta.title')}</h2>
                <p className="mt-4 text-base leading-8 text-primary-foreground/75">{t('landing.cta.body')}</p>
                <div className="mt-7 flex flex-col justify-center gap-3 sm:flex-row">
                  <Button asChild size="lg" className="bg-primary-foreground text-primary shadow-lift hover:bg-primary-foreground/90">
                    <Link to="/register">
                      {t('landing.cta.primary')}
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Link>
                  </Button>
                  <Button asChild size="lg" variant="outline" className="border-primary-foreground/30 bg-transparent text-primary-foreground hover:bg-primary-foreground/10 hover:text-primary-foreground">
                    <Link to="/about-ai">
                      {t('landing.cta.secondary')}
                      <ChevronRight className="h-4 w-4" aria-hidden="true" />
                    </Link>
                  </Button>
                </div>
              </div>
            </div>
          </Reveal>
        </div>
      </section>
    </>
  );
}

