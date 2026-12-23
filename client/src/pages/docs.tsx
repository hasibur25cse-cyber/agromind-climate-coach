import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeft,
  ArrowRight,
  BookOpenCheck,
  Briefcase,
  Check,
  CloudRain,
  Cpu,
  Handshake,
  LayoutGrid,
  MapPinned,
  MessagesSquare,
  Network,
  Route,
  Scale,
  ShieldCheck,
  Sprout,
  Store,
  Users,
  Wallet,
  Wheat,
  type LucideIcon,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Alert } from '@/components/ui/alert';
import { usePageTitle } from '@/hooks/usePageTitle';
import { AiStatusCard } from '@/components/domain/AiStatusCard';
import { CapabilitiesChartCard } from '@/components/domain/CapabilitiesChartCard';
import { cn } from '@/lib/utils';

/**
 * Public /docs page (Round 3, track G): pitch, product tour, technical
 * whitepaper summary, the LIVE ai-status dashboard, Business Model Canvas,
 * proposed pricing, market/GTM and roadmap. Honest numbers only — proposed
 * prices are labelled proposed, and no users/revenue/partnerships are
 * claimed. Full documents: docs/BUSINESS_MODEL_CANVAS.md,
 * docs/STARTUP_PLAN.md.
 */

const sections = [
  { id: 'pitch', titleKey: 'docs.pitch.title' },
  { id: 'tour', titleKey: 'docs.tour.title' },
  { id: 'tech', titleKey: 'docs.tech.title' },
  { id: 'live', titleKey: 'docs.live.title' },
  { id: 'canvas', titleKey: 'docs.canvas.title' },
  { id: 'pricing', titleKey: 'docs.pricing.title' },
  { id: 'market', titleKey: 'docs.market.title' },
  { id: 'roadmap', titleKey: 'docs.roadmap.title' },
] as const;

const tourItems: { icon: LucideIcon; titleKey: string; bodyKey: string }[] = [
  { icon: CloudRain, titleKey: 'docs.tour.weatherTitle', bodyKey: 'docs.tour.weatherBody' },
  { icon: Wheat, titleKey: 'docs.tour.cropsTitle', bodyKey: 'docs.tour.cropsBody' },
  { icon: Store, titleKey: 'docs.tour.marketTitle', bodyKey: 'docs.tour.marketBody' },
  { icon: MessagesSquare, titleKey: 'docs.tour.assistantTitle', bodyKey: 'docs.tour.assistantBody' },
  { icon: Users, titleKey: 'docs.tour.communityTitle', bodyKey: 'docs.tour.communityBody' },
  { icon: Network, titleKey: 'docs.tour.mcpTitle', bodyKey: 'docs.tour.mcpBody' },
];

const techItems: { titleKey: string; bodyKey: string }[] = [
  { titleKey: 'docs.tech.archTitle', bodyKey: 'docs.tech.archBody' },
  { titleKey: 'docs.tech.dataTitle', bodyKey: 'docs.tech.dataBody' },
  { titleKey: 'docs.tech.aiTitle', bodyKey: 'docs.tech.aiBody' },
  { titleKey: 'docs.tech.honestyTitle', bodyKey: 'docs.tech.honestyBody' },
  { titleKey: 'docs.tech.dataQualityTitle', bodyKey: 'docs.tech.dataQualityBody' },
];

const canvasBlocks: { icon: LucideIcon; titleKey: string; bodyKey: string; highlight?: boolean }[] = [
  { icon: Users, titleKey: 'docs.canvas.segmentsTitle', bodyKey: 'docs.canvas.segmentsBody' },
  { icon: Sprout, titleKey: 'docs.canvas.valueTitle', bodyKey: 'docs.canvas.valueBody', highlight: true },
  { icon: Route, titleKey: 'docs.canvas.channelsTitle', bodyKey: 'docs.canvas.channelsBody' },
  { icon: Handshake, titleKey: 'docs.canvas.relationshipsTitle', bodyKey: 'docs.canvas.relationshipsBody' },
  { icon: Wallet, titleKey: 'docs.canvas.revenueTitle', bodyKey: 'docs.canvas.revenueBody' },
  { icon: BookOpenCheck, titleKey: 'docs.canvas.resourcesTitle', bodyKey: 'docs.canvas.resourcesBody' },
  { icon: Briefcase, titleKey: 'docs.canvas.activitiesTitle', bodyKey: 'docs.canvas.activitiesBody' },
  { icon: Network, titleKey: 'docs.canvas.partnersTitle', bodyKey: 'docs.canvas.partnersBody' },
  { icon: Scale, titleKey: 'docs.canvas.costsTitle', bodyKey: 'docs.canvas.costsBody' },
];

const pricingTiers = [
  {
    nameKey: 'docs.pricing.farmerName',
    priceKey: 'docs.pricing.farmerPrice',
    periodKey: 'docs.pricing.farmerPeriod',
    bodyKey: 'docs.pricing.farmerBody',
    featureKeys: ['docs.pricing.farmerF1', 'docs.pricing.farmerF2', 'docs.pricing.farmerF3'],
    proposed: false,
    highlight: false,
  },
  {
    nameKey: 'docs.pricing.officerName',
    priceKey: 'docs.pricing.officerPrice',
    periodKey: 'docs.pricing.officerPeriod',
    bodyKey: 'docs.pricing.officerBody',
    featureKeys: ['docs.pricing.officerF1', 'docs.pricing.officerF2', 'docs.pricing.officerF3'],
    proposed: true,
    highlight: true,
  },
  {
    nameKey: 'docs.pricing.apiName',
    priceKey: 'docs.pricing.apiPrice',
    periodKey: 'docs.pricing.apiPeriod',
    bodyKey: 'docs.pricing.apiBody',
    featureKeys: ['docs.pricing.apiF1', 'docs.pricing.apiF2', 'docs.pricing.apiF3'],
    proposed: true,
    highlight: false,
  },
] as const;

const gtmSteps = [
  { titleKey: 'docs.market.gtmOneTitle', bodyKey: 'docs.market.gtmOneBody' },
  { titleKey: 'docs.market.gtmTwoTitle', bodyKey: 'docs.market.gtmTwoBody' },
  { titleKey: 'docs.market.gtmThreeTitle', bodyKey: 'docs.market.gtmThreeBody' },
] as const;

const roadmapQuarters = [
  { titleKey: 'docs.roadmap.q1Title', bodyKey: 'docs.roadmap.q1Body' },
  { titleKey: 'docs.roadmap.q2Title', bodyKey: 'docs.roadmap.q2Body' },
  { titleKey: 'docs.roadmap.q3Title', bodyKey: 'docs.roadmap.q3Body' },
  { titleKey: 'docs.roadmap.q4Title', bodyKey: 'docs.roadmap.q4Body' },
] as const;

function Section({
  id,
  icon: Icon,
  title,
  intro,
  children,
}: {
  id: string;
  icon: LucideIcon;
  title: string;
  intro?: string;
  children: ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-28">
      <div className="flex items-start gap-4">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-primary-soft/70 text-primary ring-1 ring-primary/15">
          <Icon className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-xl sm:text-2xl">{title}</h2>
          {intro ? <p className="mt-2 leading-7 text-muted-foreground">{intro}</p> : null}
          {children}
        </div>
      </div>
    </section>
  );
}

export default function DocsPage() {
  const { t } = useTranslation();
  usePageTitle(t('docs.title'));

  const stats = [
    { value: t('docs.pitch.statFarmers'), note: t('docs.pitch.statFarmersNote') },
    { value: t('docs.pitch.statSmallholder'), note: t('docs.pitch.statSmallholderNote') },
    { value: t('docs.pitch.statDistricts'), note: t('docs.pitch.statDistrictsNote') },
  ];

  return (
    <>
      <section className="relative overflow-hidden border-b border-border bg-sand/40">
        <div className="hero-grid absolute inset-0" aria-hidden="true" />
        <div className="container relative py-12 sm:py-16">
          <Button asChild variant="ghost" size="sm" className="mb-6 -ms-2">
            <Link to="/">
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              {t('docs.backLink')}
            </Link>
          </Button>
          <div className="max-w-3xl">
            <Badge variant="outline" className="border-primary/25 bg-card/80 text-primary">
              <Sprout className="h-3.5 w-3.5" aria-hidden="true" />
              {t('docs.eyebrow')}
            </Badge>
            <h1 className="mt-4 text-3xl sm:text-4xl lg:text-5xl">{t('docs.title')}</h1>
            <p className="mt-4 text-base leading-8 text-muted-foreground sm:text-lg">
              {t('docs.subtitle')}
            </p>
          </div>
        </div>
      </section>

      <div className="container grid gap-10 py-12 lg:grid-cols-[220px_1fr] lg:gap-14 lg:py-16">
        <aside className="hidden lg:block">
          <nav className="sticky top-28 space-y-1" aria-label={t('docs.tocLabel')}>
            {sections.map((section) => (
              <a
                key={section.id}
                href={`#${section.id}`}
                className="block rounded-lg px-3 py-2 text-sm text-muted-foreground transition hover:bg-muted hover:text-foreground"
              >
                {t(section.titleKey)}
              </a>
            ))}
          </nav>
        </aside>

        <article className="min-w-0">
          <div className="space-y-14">
            <Section id="pitch" icon={Sprout} title={t('docs.pitch.title')}>
              <div className="mt-5 grid gap-4 md:grid-cols-2">
                <Card className="p-5">
                  <h3 className="text-base">{t('docs.pitch.problemTitle')}</h3>
                  <p className="mt-2 text-sm leading-7 text-muted-foreground">
                    {t('docs.pitch.problemBody')}
                  </p>
                </Card>
                <Card className="border-primary/30 bg-primary-soft/30 p-5">
                  <h3 className="text-base">{t('docs.pitch.solutionTitle')}</h3>
                  <p className="mt-2 text-sm leading-7 text-muted-foreground">
                    {t('docs.pitch.solutionBody')}
                  </p>
                </Card>
              </div>
              <dl className="mt-4 grid gap-4 sm:grid-cols-3">
                {stats.map((stat) => (
                  <div
                    key={stat.value}
                    className="rounded-xl border border-border bg-card p-4"
                  >
                    <dt className="sr-only">{stat.note}</dt>
                    <dd className="text-2xl font-bold text-primary">{stat.value}</dd>
                    <dd className="mt-1 text-xs leading-5 text-muted-foreground">{stat.note}</dd>
                  </div>
                ))}
              </dl>
              <Alert variant="warning" className="mt-4">
                {t('docs.pitch.honestyNote')}
              </Alert>
            </Section>

            <Section
              id="tour"
              icon={Wheat}
              title={t('docs.tour.title')}
              intro={t('docs.tour.intro')}
            >
              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                {tourItems.map((item) => (
                  <Card key={item.titleKey} className="p-5">
                    <item.icon className="h-5 w-5 text-primary" aria-hidden="true" />
                    <h3 className="mt-3 text-base">{t(item.titleKey)}</h3>
                    <p className="mt-1.5 text-sm leading-7 text-muted-foreground">
                      {t(item.bodyKey)}
                    </p>
                  </Card>
                ))}
              </div>
            </Section>

            <Section
              id="tech"
              icon={Cpu}
              title={t('docs.tech.title')}
              intro={t('docs.tech.intro')}
            >
              <div className="mt-5 space-y-5">
                {techItems.map((item) => (
                  <div key={item.titleKey}>
                    <h3 className="text-base">{t(item.titleKey)}</h3>
                    <p className="mt-1.5 max-w-3xl text-sm leading-7 text-muted-foreground">
                      {t(item.bodyKey)}
                    </p>
                  </div>
                ))}
              </div>
            </Section>

            <Section
              id="live"
              icon={ShieldCheck}
              title={t('docs.live.title')}
              intro={t('docs.live.intro')}
            >
              <AiStatusCard showHeader={false} className="mt-5" />
              <CapabilitiesChartCard className="mt-5" />
              <p className="mt-3 text-xs leading-6 text-muted-foreground">{t('docs.live.note')}</p>
            </Section>

            <Section
              id="canvas"
              icon={LayoutGrid}
              title={t('docs.canvas.title')}
              intro={t('docs.canvas.intro')}
            >
              <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {canvasBlocks.map((block) => (
                  <div
                    key={block.titleKey}
                    className={cn(
                      'rounded-xl border p-4',
                      block.highlight
                        ? 'border-primary/40 bg-primary-soft/40'
                        : 'border-border bg-card',
                    )}
                  >
                    <p className="flex items-center gap-2 text-sm font-semibold">
                      <block.icon className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                      {t(block.titleKey)}
                    </p>
                    <p className="mt-2 text-sm leading-6 text-muted-foreground">
                      {t(block.bodyKey)}
                    </p>
                  </div>
                ))}
              </div>
            </Section>

            <Section
              id="pricing"
              icon={Wallet}
              title={t('docs.pricing.title')}
              intro={t('docs.pricing.intro')}
            >
              <div className="mt-5 grid gap-4 md:grid-cols-3">
                {pricingTiers.map((tier) => (
                  <Card
                    key={tier.nameKey}
                    className={cn(
                      'flex flex-col p-5',
                      tier.highlight && 'border-primary/50 bg-primary-soft/25 shadow-sm',
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-base">{t(tier.nameKey)}</h3>
                      {tier.proposed ? (
                        <Badge variant="warning">{t('docs.pricing.proposedBadge')}</Badge>
                      ) : null}
                    </div>
                    <p className="mt-3 text-3xl font-bold text-primary">{t(tier.priceKey)}</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">{t(tier.periodKey)}</p>
                    <p className="mt-3 text-sm leading-6 text-muted-foreground">
                      {t(tier.bodyKey)}
                    </p>
                    <ul className="mt-4 space-y-2">
                      {tier.featureKeys.map((key) => (
                        <li
                          key={key}
                          className="flex items-start gap-2 text-sm leading-6 text-muted-foreground"
                        >
                          <Check
                            className="mt-1 h-4 w-4 shrink-0 text-primary"
                            aria-hidden="true"
                          />
                          <span>{t(key)}</span>
                        </li>
                      ))}
                    </ul>
                  </Card>
                ))}
              </div>
              <div className="mt-4 grid gap-4 md:grid-cols-2">
                <Card className="p-5">
                  <h3 className="text-base">{t('docs.pricing.advisoryTitle')}</h3>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">
                    {t('docs.pricing.advisoryBody')}
                  </p>
                </Card>
                <Card className="p-5">
                  <h3 className="text-base">{t('docs.pricing.whyBuyTitle')}</h3>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">
                    {t('docs.pricing.whyBuyBody')}
                  </p>
                </Card>
              </div>
              <p className="mt-3 text-xs leading-6 text-muted-foreground">
                {t('docs.pricing.footnote')}
              </p>
            </Section>

            <Section
              id="market"
              icon={MapPinned}
              title={t('docs.market.title')}
              intro={t('docs.market.body')}
            >
              <ol className="mt-5 space-y-4">
                {gtmSteps.map((step) => (
                  <li key={step.titleKey} className="rounded-xl border border-border bg-card p-4">
                    <h3 className="text-base">{t(step.titleKey)}</h3>
                    <p className="mt-1.5 text-sm leading-7 text-muted-foreground">
                      {t(step.bodyKey)}
                    </p>
                  </li>
                ))}
              </ol>
            </Section>

            <Section
              id="roadmap"
              icon={Route}
              title={t('docs.roadmap.title')}
              intro={t('docs.roadmap.intro')}
            >
              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                {roadmapQuarters.map((quarter) => (
                  <Card key={quarter.titleKey} className="border-s-4 border-s-primary/60 p-5">
                    <h3 className="text-base">{t(quarter.titleKey)}</h3>
                    <p className="mt-1.5 text-sm leading-7 text-muted-foreground">
                      {t(quarter.bodyKey)}
                    </p>
                  </Card>
                ))}
              </div>
            </Section>

            <Card className="border-primary/25 bg-banner p-6 text-banner-foreground">
              <h2 className="text-xl">{t('docs.cta.title')}</h2>
              <p className="mt-2 max-w-2xl text-sm leading-7 text-banner-foreground/85">
                {t('docs.cta.body')}
              </p>
              <div className="mt-5 flex flex-wrap gap-3">
                <Button asChild>
                  <Link to="/register">
                    {t('docs.cta.primary')}
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </Button>
                <Button asChild variant="outline">
                  <Link to="/about-ai">{t('docs.cta.secondary')}</Link>
                </Button>
              </div>
            </Card>
          </div>
        </article>
      </div>
    </>
  );
}
