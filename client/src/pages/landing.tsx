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
  Flame,
  Globe2,
  Handshake,
  Headset,
  History,
  Landmark,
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
  WifiOff,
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

const features: { icon: LucideIcon; titleKey: string; bodyKey: string }[] = [
  { icon: Flame, titleKey: 'landing.features.oneTitle', bodyKey: 'landing.features.oneBody' },
  { icon: Link2, titleKey: 'landing.features.twoTitle', bodyKey: 'landing.features.twoBody' },
  { icon: History, titleKey: 'landing.features.threeTitle', bodyKey: 'landing.features.threeBody' },
  { icon: Headset, titleKey: 'landing.features.fourTitle', bodyKey: 'landing.features.fourBody' },
  { icon: Languages, titleKey: 'landing.features.fiveTitle', bodyKey: 'landing.features.fiveBody' },
  { icon: ShieldCheck, titleKey: 'landing.features.sixTitle', bodyKey: 'landing.features.sixBody' },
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
  const whyTable = t('landing.why.table', { returnObjects: true }) as {
    topic: string;
    google: string;
    chatgpt: string;
    agromind: string;
  }[];
  const whyCards = t('landing.why.cards', { returnObjects: true }) as { title: string; body: string }[];
  const whyCardStyles = [
    { icon: ClipboardList, classes: 'bg-tab-risk-soft text-tab-risk ring-tab-risk/15' },
    { icon: Sprout, classes: 'bg-tab-advice-soft text-tab-advice ring-tab-advice/15' },
    { icon: Languages, classes: 'bg-tab-backtest-soft text-tab-backtest ring-tab-backtest/15' },
    { icon: Landmark, classes: 'bg-tab-impact-soft text-tab-impact ring-tab-impact/15' },
    { icon: WifiOff, classes: 'bg-tab-rotation-soft text-tab-rotation ring-tab-rotation/15' },
    { icon: BadgeCheck, classes: 'bg-tab-fertilizer-soft text-tab-fertilizer ring-tab-fertilizer/15' },
    ];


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

      <section id="features" className="cv-auto scroll-mt-24 py-14 sm:py-20">
        <div className="container">
          <Reveal>
            <SectionHeading
              eyebrow={t('landing.keyFeatures.eyebrow')}
              title={t('landing.keyFeatures.title')}
              align="center"
            />
          </Reveal>
          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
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

      <section id="about" className="cv-auto scroll-mt-24 border-y border-border bg-primary-soft/40 py-14 sm:py-20">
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
                <ul className="mt-6 space-y-3">
                  {[
                    t('landing.about.pointOne'),
                    t('landing.about.pointTwo'),
                    t('landing.about.pointThree'),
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
      <section className="cv-auto border-y border-border bg-sand py-14 sm:py-20">
        <div className="container">
          <Reveal>
            <SectionHeading
              eyebrow={t('landing.problem.eyebrow')}
              title={t('landing.problem.title')}
              description={t('landing.problem.body')}
            />
          </Reveal>
          <div className="mt-9 grid gap-4 md:grid-cols-3">
            {[
              { icon: CloudRain, title: 'landing.problem.pointOneTitle', body: 'landing.problem.pointOneBody' },
              { icon: ClipboardList, title: 'landing.problem.pointTwoTitle', body: 'landing.problem.pointTwoBody' },
              { icon: History, title: 'landing.problem.pointThreeTitle', body: 'landing.problem.pointThreeBody' },
            ].map((item, index) => {
              const Icon = item.icon;
              return (
                <Reveal key={item.title} delay={index * 0.06}>
                  <Card className="premium-card-hover group relative h-full overflow-hidden p-6">
                    <span className="absolute end-5 top-5 text-4xl font-bold tabular-nums leading-none text-warning/10" aria-hidden="true">
                      0{index + 1}
                    </span>
                    <span className="icon-tile h-11 w-11 bg-warning-soft text-warning ring-1 ring-warning/15">
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <h3 className="mt-4 text-lg">{t(item.title)}</h3>
                    <p className="mt-2 text-sm leading-7 text-muted-foreground">{t(item.body)}</p>
                  </Card>
                </Reveal>
              );
            })}
          </div>
        </div>
      </section>

      <section id="how-it-works" className="cv-auto scroll-mt-24 py-16 sm:py-24">
        <div className="container">
          <Reveal>
            <SectionHeading
              eyebrow={t('landing.steps.eyebrow')}
              title={t('landing.steps.title')}
              description={t('landing.steps.subtitle')}
              align="center"
            />
          </Reveal>
          <div className="relative mt-12 grid gap-6 md:grid-cols-3 md:gap-8">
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
                    <span className={cn('icon-tile relative z-10 h-16 w-16 rounded-2xl border-[5px] border-background ring-1', item.tone)}>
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

      <section className="cv-auto border-y border-border bg-primary-soft/60 py-16 sm:py-24">
        <div className="container">
          <Reveal>
            <SectionHeading
              eyebrow={t('landing.features.eyebrow')}
              title={t('landing.features.title')}
              description={t('landing.features.subtitle')}
            />
          </Reveal>
          <div className="mt-9 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {features.map((feature, index) => {
              const Icon = feature.icon;
              return (
                <Reveal key={feature.titleKey} delay={index * 0.04}>
                  <Card className="premium-card-hover group h-full p-6">
                    <span className="icon-tile h-11 w-11 bg-primary-soft text-primary ring-1 ring-primary/15 transition-colors duration-300 group-hover:bg-primary group-hover:text-primary-foreground">
                      <Icon className="h-5 w-5" aria-hidden="true" />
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

      <section id="sources" className="cv-auto scroll-mt-24 py-16 sm:py-24">
        <div className="container">
          <Reveal>
            <SectionHeading
              eyebrow={t('landing.sources.eyebrow')}
              title={t('landing.sources.title')}
              description={t('landing.sources.subtitle')}
            />
          </Reveal>
          <div className="mt-9 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {sources.map((source, index) => {
              const Icon = source.icon;
              return (
                <Reveal key={source.nameKey} delay={index * 0.04}>
                  <Card className="premium-card-hover flex h-full flex-col p-6">
                    <div className="flex items-center justify-between gap-3">
                      <span className="icon-tile h-10 w-10 bg-accent-soft text-accent ring-1 ring-accent/15">
                        <Icon className="h-5 w-5" aria-hidden="true" />
                      </span>
                      <span className="inline-flex items-center gap-2">
                        <span className="text-2xs font-bold tabular-nums text-muted-foreground/60">
                          {String(index + 1).padStart(2, '0')}
                        </span>
                        <a
                          href={source.href}
                          target="_blank"
                          rel="noreferrer noopener"
                          className="inline-flex items-center gap-1 rounded-full border border-accent/20 bg-accent-soft/60 px-2 py-1 text-2xs font-semibold text-accent transition hover:bg-accent-soft"
                          aria-label={`${t(source.nameKey)} — ${t('common.opensInNewTab')}`}
                        >
                          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                        </a>
                      </span>
                    </div>
                    <h3 className="mt-4 text-base">{t(source.nameKey)}</h3>
                    <p className="mt-2 flex-1 text-sm leading-7 text-muted-foreground">{t(source.bodyKey)}</p>
                    <div className="mt-4 rounded-xl border border-warning/15 border-s-[3px] border-s-warning/70 bg-gradient-to-br from-warning-soft/70 to-card/50 p-3">
                      <p className="text-2xs font-bold uppercase tracking-[0.12em] text-warning">{t('landing.sources.limitLabel')}</p>
                      <p className="mt-1 text-xs leading-6 text-muted-foreground">{t(source.limitKey)}</p>
                    </div>
                  </Card>
                </Reveal>
              );
            })}
          </div>
          <p className="mt-6 max-w-3xl text-xs leading-6 text-muted-foreground">{t('landing.sources.disclaimer')}</p>
        </div>
      </section>

      <section id="honesty" className="cv-auto relative isolate scroll-mt-24 overflow-hidden border-y border-primary/40 bg-primary py-16 text-primary-foreground sm:py-24">
        <div className="absolute inset-0 -z-10 bg-[radial-gradient(ellipse_60%_60%_at_18%_0%,hsl(var(--primary-foreground)/0.12),transparent_65%),radial-gradient(ellipse_50%_50%_at_90%_100%,hsl(var(--accent)/0.28),transparent_70%)]" aria-hidden="true" />
        <TopoLines className="-left-32 bottom-0 h-[420px] w-[620px] text-primary-foreground/[0.06]" />
        <div className="container relative">
          <div className="grid gap-12 lg:grid-cols-[0.85fr_1.15fr] lg:items-start">
            <Reveal>
              <div>
                <p className="mb-2 text-xs font-bold uppercase tracking-[0.18em] text-primary-foreground/70">
                  {t('landing.honesty.eyebrow')}
                </p>
                <h2 className="text-3xl text-primary-foreground sm:text-4xl">{t('landing.honesty.title')}</h2>
                <p className="mt-4 max-w-md text-base leading-8 text-primary-foreground/75">
                  {t('landing.honesty.subtitle')}
                </p>
                <div className="mt-8 rounded-2xl border border-primary-foreground/15 bg-primary-foreground/[0.07] p-5 shadow-[0_20px_50px_-30px_rgba(0,0,0,0.6)] backdrop-blur-sm">
                  <div className="flex items-center gap-2 text-xs font-semibold text-primary-foreground/80">
                    <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                    {t('landing.hero.badgeTwo')}
                  </div>
                  <div className="mt-4 space-y-2.5">
                    {[
                      { icon: Link2, text: t('landing.honesty.oneTitle') },
                      { icon: BadgeCheck, text: t('landing.honesty.twoTitle') },
                      { icon: Ban, text: t('landing.honesty.threeTitle') },
                      { icon: Handshake, text: t('landing.honesty.fourTitle') },
                    ].map((row) => {
                      const Icon = row.icon;
                      return (
                        <div key={row.text} className="flex items-center gap-2.5 rounded-lg bg-primary-foreground/[0.06] px-3 py-2 text-xs text-primary-foreground/85">
                          <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          {row.text}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </Reveal>
            <div className="grid gap-4 sm:grid-cols-2">
              {[
                { icon: Link2, title: 'landing.honesty.oneTitle', body: 'landing.honesty.oneBody' },
                { icon: BadgeCheck, title: 'landing.honesty.twoTitle', body: 'landing.honesty.twoBody' },
                { icon: Ban, title: 'landing.honesty.threeTitle', body: 'landing.honesty.threeBody' },
                { icon: Handshake, title: 'landing.honesty.fourTitle', body: 'landing.honesty.fourBody' },
              ].map((item, index) => {
                const Icon = item.icon;
                return (
                  <Reveal key={item.title} delay={index * 0.05}>
                    <div className="group h-full rounded-2xl border border-primary-foreground/15 bg-primary-foreground/[0.06] p-5 transition-colors duration-300 hover:border-primary-foreground/25 hover:bg-primary-foreground/[0.09]">
                      <span className="grid h-9 w-9 place-items-center rounded-xl border border-primary-foreground/15 bg-primary-foreground/10 text-primary-foreground/90">
                        <Icon className="h-[1.1rem] w-[1.1rem]" aria-hidden="true" />
                      </span>
                      <h3 className="mt-3 text-base text-primary-foreground">{t(item.title)}</h3>
                      <p className="mt-1.5 text-sm leading-7 text-primary-foreground/75">{t(item.body)}</p>
                    </div>
                  </Reveal>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      <section id="for-officers" className="cv-auto scroll-mt-24 bg-primary-soft/40 py-16 sm:py-24">
        <div className="container">
          <div className="grid items-center gap-12 lg:grid-cols-2">
            <Reveal>
              <div>
                <p className="mb-2 text-xs font-bold uppercase tracking-[0.18em] text-accent">
                  {t('landing.officers.eyebrow')}
                </p>
                <h2 className="text-3xl sm:text-4xl">{t('landing.officers.title')}</h2>
                <p className="mt-4 max-w-xl leading-8 text-muted-foreground">{t('landing.officers.body')}</p>
                <ul className="mt-6 space-y-3">
                  {[
                    t('landing.officers.pointOne'),
                    t('landing.officers.pointTwo'),
                    t('landing.officers.pointThree'),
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
                  <Button asChild>
                    <Link to="/register">
                      {t('landing.officers.cta')}
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Link>
                  </Button>
                  <Button asChild variant="outline">
                    <Link to="/about-ai">{t('landing.cta.secondary')}</Link>
                  </Button>
                </div>
                <div className="mt-8 rounded-xl border border-border bg-muted/40 p-4">
                  <div className="flex items-start gap-3">
                    <Handshake className="mt-0.5 h-5 w-5 shrink-0 text-accent" aria-hidden="true" />
                    <div>
                      <h3 className="text-sm font-semibold">{t('landing.officers.partnerTitle')}</h3>
                      <p className="mt-1 text-xs leading-6 text-muted-foreground">{t('landing.officers.partnerBody')}</p>
                    </div>
                  </div>
                </div>
              </div>
            </Reveal>
            <Reveal delay={0.1}>
              <Card className="relative overflow-hidden p-5 shadow-premium sm:p-6">
                <div className="mb-3 flex items-center justify-between">
                  <p className="text-sm font-semibold">{t('landing.officers.title')}</p>
                  <Badge variant="outline" className="bg-card/70 text-muted-foreground">
                    {t('common.sample')}
                  </Badge>
                </div>
                <div className="relative overflow-hidden rounded-2xl border border-border/80 bg-gradient-to-br from-sand/80 to-card shadow-inner">
                  <svg viewBox="0 0 500 330" className="h-auto w-full" aria-hidden="true">
                    <g fill="none" stroke="hsl(var(--primary) / 0.18)" strokeWidth="1.2">
                      <path d="M40 60c70-26 110 18 180 4s120-38 190-8" />
                      <path d="M20 120c90-30 150 22 220 4s130-30 240-2" />
                      <path d="M30 180c80-24 140 20 210 6s140-24 230 8" />
                      <path d="M45 240c70-30 135 10 205 2s135-18 220 14" />
                      <path d="M60 300c70-18 120 4 190 0s140-16 200 6" />
                    </g>
                    <g fill="none" stroke="hsl(var(--border))" strokeWidth="1">
                      <path d="M160 0v330M320 0v330M0 110h500M0 220h500" strokeDasharray="4 8" />
                    </g>
                    <g fill="hsl(var(--primary) / 0.22)">
                      <path d="M70 92c42-34 94-18 88 20-6 36-70 44-92 18-12-14-8-26 4-38Z" />
                      <path d="M300 60c36-22 90-10 96 22 6 34-52 54-82 38-26-14-34-44-14-60Z" />
                      <path d="M180 205c44-26 104-8 108 26s-62 56-100 36c-30-16-34-46-8-62Z" />
                    </g>
                    <g>
                      <circle cx="140" cy="112" r="7" fill="hsl(var(--risk-low))" stroke="hsl(var(--card))" strokeWidth="2" />
                      <circle cx="340" cy="105" r="7" fill="hsl(var(--risk-moderate))" stroke="hsl(var(--card))" strokeWidth="2" />
                      <circle cx="225" cy="244" r="7" fill="hsl(var(--risk-high))" stroke="hsl(var(--card))" strokeWidth="2" />
                      <circle cx="405" cy="228" r="7" fill="hsl(var(--risk-unknown))" stroke="hsl(var(--card))" strokeWidth="2" />
                    </g>
                    <g transform="translate(310 148)">
                      <rect width="150" height="76" rx="10" fill="hsl(var(--card))" stroke="hsl(var(--border))" />
                      <rect x="12" y="14" width="62" height="6" rx="3" fill="hsl(var(--muted-foreground) / 0.4)" />
                      <rect x="12" y="28" width="106" height="4" rx="2" fill="hsl(var(--muted-foreground) / 0.18)" />
                      <rect x="12" y="38" width="86" height="4" rx="2" fill="hsl(var(--muted-foreground) / 0.18)" />
                      <rect x="12" y="56" width="44" height="10" rx="5" fill="hsl(var(--primary) / 0.16)" />
                      <rect x="64" y="56" width="34" height="10" rx="5" fill="hsl(var(--warning) / 0.2)" />
                      <rect x="106" y="56" width="24" height="10" rx="5" fill="hsl(var(--risk-high) / 0.16)" />
                    </g>
                  </svg>
                  <div className="absolute inset-x-0 bottom-0 flex flex-wrap items-center gap-3 border-t border-border bg-card/85 px-4 py-2.5 text-2xs text-muted-foreground backdrop-blur">
                    <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-risk-low" />{t('riskLevel.low')}</span>
                    <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-risk-moderate" />{t('riskLevel.moderate')}</span>
                    <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-risk-high" />{t('riskLevel.high')}</span>
                    <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-risk-unknown" />{t('riskLevel.unknown')}</span>
                  </div>
                </div>
                <p className="mt-3 text-2xs leading-5 text-muted-foreground">{t('common.demoLabel')} â€” {t('landing.preview.note')}</p>
              </Card>
            </Reveal>
          </div>
        </div>
      </section>
      <section id="why" className="cv-auto scroll-mt-24 py-16 sm:py-24">
        <div className="container">
          <Reveal>
            <SectionHeading eyebrow={t('landing.why.eyebrow')} title={t('landing.why.title')} description={t('landing.why.intro')} />
          </Reveal>
          <div className="mt-9 overflow-x-auto">
            <table className="w-full min-w-[680px] border-collapse text-sm">
              <thead>
                <tr>
                  <th scope="col" className="border-b border-border px-4 py-3 text-left">{t('landing.why.colTopic')}</th>
                  <th scope="col" className="border-b border-border px-4 py-3 text-left">{t('landing.why.colGoogle')}</th>
                  <th scope="col" className="border-b border-border px-4 py-3 text-left">{t('landing.why.colChatgpt')}</th>
                  <th scope="col" className="border-b border-border bg-primary-soft px-4 py-3 text-left font-semibold">{t('landing.why.colAgromind')}</th>
                </tr>
              </thead>
              <tbody>
                {whyTable.map((row) => (
      <tr key={row.topic} className="border-b border-border">
        <td className="px-4 py-3 align-top">{row.topic}</td>
        <td className="px-4 py-3 align-top">{row.google}</td>
        <td className="px-4 py-3 align-top">{row.chatgpt}</td>
        <td className="bg-primary-soft px-4 py-3 align-top font-semibold">{row.agromind}</td>
      </tr>
  ))}
              </tbody>
            </table>
          </div>
          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {whyCards.map((card, index) => {
      const style = whyCardStyles[index]!;
      const Icon = style.icon;
      return (
        <Reveal key={card.title} delay={index * 0.04}>
          <Card className="premium-card-hover group h-full p-6">
            <span className={cn('icon-tile h-11 w-11 ring-1', style.classes)}>
              <Icon className="h-5 w-5" aria-hidden="true" />
            </span>
            <h3 className="mt-4 text-base">{card.title}</h3>
            <p className="mt-2 text-sm leading-7 text-muted-foreground">{card.body}</p>
          </Card>
        </Reveal>
        );})}
          </div>
        </div>
      </section>

      <section id="faq" className="cv-auto scroll-mt-24 border-y border-border bg-sand/70 py-16 sm:py-24">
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

      <section className="cv-auto py-16 sm:py-24">
        <div className="container">
          <Reveal>
            <div className="relative overflow-hidden rounded-3xl border border-primary/30 bg-gradient-to-br from-primary via-primary to-[hsl(160_48%_15%)] px-6 py-12 text-center text-primary-foreground shadow-premium sm:px-12 sm:py-16">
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

