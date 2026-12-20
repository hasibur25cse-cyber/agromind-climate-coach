import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeft,
  Ban,
  BadgeCheck,
  BookOpenCheck,
  CloudSun,
  Cpu,
  ExternalLink,
  Gauge,
  Quote,
  ShieldCheck,
  ShieldX,
  Snowflake,
  Sprout,
  Table2,
  Wind,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Alert } from '@/components/ui/alert';
import { usePageTitle } from '@/hooks/usePageTitle';
import { AiStatusCard } from '@/components/domain/AiStatusCard';
import { YieldPlotlyCard } from '@/components/domain/viz/InsightsCards';

const sections = [
  { id: 'weather', icon: CloudSun, titleKey: 'aboutAi.dataTitle' },
  { id: 'risk', icon: Gauge, titleKey: 'aboutAi.riskTitle' },
  { id: 'rules', icon: Table2, titleKey: 'aboutAi.rulesTitle' },
  { id: 'advice', icon: BookOpenCheck, titleKey: 'aboutAi.adviceTitle' },
  { id: 'confidence', icon: BadgeCheck, titleKey: 'aboutAi.confidenceTitle' },
  { id: 'ai-status', icon: Cpu, titleKey: 'aiStatus.title' },
  { id: 'limits', icon: Ban, titleKey: 'aboutAi.limitsTitle' },
  { id: 'not-do', icon: ShieldX, titleKey: 'aboutAi.notDoTitle' },
  { id: 'roadmap', icon: Wind, titleKey: 'aboutAi.roadmapTitle' },
  { id: 'privacy', icon: ShieldCheck, titleKey: 'aboutAi.privacyTitle' },
  { id: 'sources', icon: Quote, titleKey: 'aboutAi.sourcesTitle' },
] as const;

const rules = [
  {
    riskType: 'heat',
    stageKey: 'cropStage.flowering',
    metricKey: 'aboutAi.ruleHeatMetric',
    mediumKey: 'aboutAi.ruleNotDefined',
    highKey: 'aboutAi.ruleHeatHigh',
    sourceLabel: 'Jagadish et al. (2007)',
    sourceUrl: 'https://doi.org/10.1093/jxb/erm003',
  },
  {
    riskType: 'heavy_rain',
    stageKey: 'aboutAi.allStages',
    metricKey: 'aboutAi.ruleRainMetric',
    mediumKey: 'aboutAi.ruleRainMedium',
    highKey: 'aboutAi.ruleRainHigh',
    sourceLabel: 'BMD',
    sourceUrl: 'https://mdass.bmd.gov.bd/file/2017/08/16/pdf/45043.pdf',
  },
  {
    riskType: 'cold_wave',
    stageKey: 'aboutAi.allStages',
    metricKey: 'aboutAi.ruleColdMetric',
    mediumKey: 'aboutAi.ruleColdMedium',
    highKey: 'aboutAi.ruleColdHigh',
    sourceLabel: 'BMD · Met.no',
    sourceUrl:
      'https://www.met.no/publikasjoner/met-report/_/attachment/inline/32b59972-2f98-4ada-b60e-208f1eda94f4:7c8fc90c3a1345a0630432f52e61e0f9931abb7d/Met-report-20-2025.pdf',
  },
  {
    riskType: 'drought',
    stageKey: 'aboutAi.allStages',
    metricKey: 'aboutAi.ruleDroughtMetric',
    mediumKey: 'aboutAi.ruleDroughtMedium',
    highKey: 'aboutAi.ruleDroughtHigh',
    sourceLabel: 'WMO / TTMS · IRRI',
    sourceUrl: 'https://www.metoffice.gov.tt/climate/drought-policy',
  },
] as const;

const knowledgeSources = [
  {
    title: 'Drought - IRRI Rice Knowledge Bank',
    publisher: 'International Rice Research Institute (IRRI)',
    url: 'http://www.knowledgebank.irri.org/decision-tools/rice-doctor/rice-doctor-fact-sheets/item/drought',
    license: 'CC BY-NC-SA 3.0',
  },
  {
    title: 'Flooding or submergence - IRRI Rice Knowledge Bank',
    publisher: 'International Rice Research Institute (IRRI)',
    url: 'http://www.knowledgebank.irri.org/decision-tools/rice-doctor/rice-doctor-fact-sheets/item/flooding-or-submergence',
    license: 'CC BY-NC-SA 3.0',
  },
  {
    title: 'How to manage water - IRRI Rice Knowledge Bank',
    publisher: 'International Rice Research Institute (IRRI)',
    url: 'http://www.knowledgebank.irri.org/step-by-step-production/growth/water-management',
    license: 'CC BY-NC-SA 3.0',
  },
  {
    title: 'Harvesting - IRRI Rice Knowledge Bank',
    publisher: 'International Rice Research Institute (IRRI)',
    url: 'http://www.knowledgebank.irri.org/step-by-step-production/postharvest/harvesting',
    license: 'CC BY-NC-SA 3.0',
  },
  {
    title: 'Package & Practices of Cultivation - Boro Paddy',
    publisher: 'BAMIS, Department of Agricultural Extension',
    url: 'https://www.bamis.gov.bd/en/croppnp/1/all/75/',
    license: 'Government of Bangladesh',
  },
  {
    title: 'জাতীয় কৃষি আবহাওয়া বুলেটিন - ০৯ জুলাই ২০২৫',
    publisher: 'BAMIS, Department of Agricultural Extension',
    url: 'https://www.bamis.gov.bd/bulletin/view/40899',
    license: 'Government of Bangladesh',
  },
  {
    title: 'অতিবৃষ্টিজনিত পরিস্থিতি মোকাবিলায় করণীয়',
    publisher: 'Agricultural Information Service (AIS), Khulna',
    url: 'https://ais.khulna.gov.bd/pages/news/6a54a0d477b05242699979a2',
    license: 'Government of Bangladesh',
  },
  {
    title: 'Rice farming: saving water through Alternate Wetting Drying (AWD)',
    publisher: 'Food and Agriculture Organization (FAO)',
    url: 'https://sti-portal.fao.org/innovations/rice-farming-saving-water-through-alternate-wetting-drying-awd-method',
    license: 'CC BY-NC-SA 3.0 IGO',
  },
  {
    title: 'Rice feels the heat - Rice Today',
    publisher: 'International Rice Research Institute (IRRI)',
    url: 'https://ricetoday.irri.org/rice-feels-the-heat/',
    license: '',
  },
  {
    title: 'Research Progress on Heat Stress of Rice at Flowering Stage',
    publisher: 'Rice Science (Elsevier)',
    url: 'https://doi.org/10.1016/j.rsci.2018.06.009',
    license: '',
  },
] as const;

const toneClasses = {
  primary: 'bg-primary-soft text-primary',
  destructive: 'bg-destructive-soft text-destructive',
  accent: 'bg-accent-soft text-accent',
} as const;

function Section({
  id,
  icon: Icon,
  title,
  children,
  tone = 'primary',
}: {
  id: string;
  icon: typeof CloudSun;
  title: string;
  children: ReactNode;
  tone?: keyof typeof toneClasses;
}) {
  return (
    <section id={id} className="scroll-mt-28">
      <div className="flex items-start gap-4">
        <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl ${toneClasses[tone]}`}>
          <Icon className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-xl sm:text-2xl">{title}</h2>
          {children}
        </div>
      </div>
    </section>
  );
}

function BulletList({
  items,
  tone = 'primary',
}: {
  items: string[];
  tone?: keyof typeof toneClasses;
}) {
  return (
    <ul className="mt-4 space-y-2.5">
      {items.map((item) => (
        <li key={item} className="flex items-start gap-2.5 text-sm leading-7 text-muted-foreground">
          <span
            className={`mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full ${tone === 'destructive' ? 'bg-destructive' : tone === 'accent' ? 'bg-accent' : 'bg-primary'}`}
            aria-hidden="true"
          />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}

export default function AboutAiPage() {
  const { t } = useTranslation();
  usePageTitle(t('aboutAi.title'));

  const limits = [
    t('aboutAi.limitsOne'),
    t('aboutAi.limitsTwo'),
    t('aboutAi.limitsThree'),
    t('aboutAi.limitsFour'),
    t('aboutAi.limitsFive'),
  ];
  const notDo = [
    t('aboutAi.notDoOne'),
    t('aboutAi.notDoTwo'),
    t('aboutAi.notDoThree'),
    t('aboutAi.notDoFour'),
    t('aboutAi.notDoFive'),
  ];

  return (
    <>
      <section className="relative overflow-hidden border-b border-border bg-sand/40">
        <div className="hero-grid absolute inset-0" aria-hidden="true" />
        <div className="container relative py-12 sm:py-16">
          <Button asChild variant="ghost" size="sm" className="mb-6 -ms-2">
            <Link to="/">
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              {t('aboutAi.backLink')}
            </Link>
          </Button>
          <div className="max-w-3xl">
            <Badge variant="outline" className="border-primary/25 bg-card/80 text-primary">
              <Sprout className="h-3.5 w-3.5" aria-hidden="true" />
              {t('aboutAi.eyebrow')}
            </Badge>
            <h1 className="mt-4 text-3xl sm:text-4xl lg:text-5xl">{t('aboutAi.title')}</h1>
            <p className="mt-4 text-base leading-8 text-muted-foreground sm:text-lg">{t('aboutAi.subtitle')}</p>
          </div>
        </div>
      </section>

      <div className="container grid gap-10 py-12 lg:grid-cols-[220px_1fr] lg:gap-14 lg:py-16">
        <aside className="hidden lg:block">
          <nav className="sticky top-28 space-y-1" aria-label={t('nav.menu')}>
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

        <article className="min-w-0 max-w-3xl">
          <div className="space-y-10">
            <Section id="weather" icon={CloudSun} title={t('aboutAi.dataTitle')}>
              <p className="mt-3 leading-8 text-muted-foreground">{t('aboutAi.dataBody')}</p>
              <BulletList
                items={[
                  t('aboutAi.dataListOne'),
                  t('aboutAi.dataListTwo'),
                  t('aboutAi.dataListThree'),
                  t('aboutAi.dataListFour'),
                ]}
              />
            </Section>

            <Section id="risk" icon={Gauge} title={t('aboutAi.riskTitle')}>
              <p className="mt-3 leading-8 text-muted-foreground">{t('aboutAi.riskBody')}</p>
              <p className="mt-4 rounded-lg border border-border bg-muted/30 p-3.5 text-sm leading-7 text-muted-foreground">
                {t('aboutAi.riskScoreNote')}
              </p>
            </Section>

            <Section id="rules" icon={Table2} title={t('aboutAi.rulesTitle')}>
              <p className="mt-3 leading-8 text-muted-foreground">{t('aboutAi.rulesIntro')}</p>
              <div className="mt-4 overflow-x-auto rounded-xl border border-border">
                <table className="w-full min-w-[680px] border-collapse text-sm">
                  <thead className="bg-muted/40">
                    <tr>
                      {[
                        'aboutAi.ruleRisk',
                        'aboutAi.ruleStage',
                        'aboutAi.ruleMetric',
                        'aboutAi.ruleMedium',
                        'aboutAi.ruleHigh',
                        'aboutAi.ruleSource',
                      ].map((key) => (
                        <th
                          key={key}
                          scope="col"
                          className="whitespace-nowrap px-3 py-2.5 text-start text-xs font-semibold text-muted-foreground"
                        >
                          {t(key)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rules.map((rule) => (
                      <tr key={rule.riskType} className="border-t border-border align-top">
                        <td className="px-3 py-3 font-semibold">{t(`riskType.${rule.riskType}`)}</td>
                        <td className="px-3 py-3 text-muted-foreground">{t(rule.stageKey)}</td>
                        <td className="px-3 py-3 text-muted-foreground">{t(rule.metricKey)}</td>
                        <td className="px-3 py-3 tabular-nums">{t(rule.mediumKey)}</td>
                        <td className="px-3 py-3 tabular-nums">{t(rule.highKey)}</td>
                        <td className="px-3 py-3">
                          <a
                            href={rule.sourceUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-start gap-1 font-semibold text-primary underline underline-offset-4"
                          >
                            {rule.sourceLabel}
                            <ExternalLink className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
                          </a>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Section>

            <Section id="advice" icon={BookOpenCheck} title={t('aboutAi.adviceTitle')}>
              <p className="mt-3 leading-8 text-muted-foreground">{t('aboutAi.adviceBody')}</p>
              <BulletList
                items={[
                  t('aboutAi.adviceListOne'),
                  t('aboutAi.adviceListTwo'),
                  t('aboutAi.adviceListThree'),
                ]}
              />
            </Section>

            <Section id="confidence" icon={BadgeCheck} title={t('aboutAi.confidenceTitle')}>
              <code className="mt-3 block overflow-x-auto rounded-lg border border-border bg-muted/30 p-3 text-xs font-semibold text-foreground sm:text-sm">
                {t('aboutAi.confidenceFormula')}
              </code>
              <p className="mt-3 leading-8 text-muted-foreground">{t('aboutAi.confidenceBody')}</p>
              <BulletList
                items={[
                  t('aboutAi.confidenceListOne'),
                  t('aboutAi.confidenceListTwo'),
                  t('aboutAi.confidenceListThree'),
                  t('aboutAi.confidenceListFour'),
                ]}
              />
            </Section>

            <Section id="ai-status" icon={Cpu} title={t('aiStatus.title')}>
              <p className="mt-3 leading-8 text-muted-foreground">{t('aiStatus.subtitle')}</p>
              <AiStatusCard showHeader={false} className="mt-4" />
            </Section>

            <Section id="limits" icon={Ban} title={t('aboutAi.limitsTitle')} tone="destructive">
              <BulletList items={limits} tone="destructive" />
            </Section>

            <Section id="not-do" icon={ShieldX} title={t('aboutAi.notDoTitle')} tone="destructive">
              <BulletList items={notDo} tone="destructive" />
            </Section>

            <Section id="roadmap" icon={Wind} title={t('aboutAi.roadmapTitle')} tone="accent">
              <div className="mt-4 flex items-start gap-3 rounded-lg border border-border bg-card p-3.5 text-sm leading-7 text-muted-foreground">
                <Snowflake className="mt-1 h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
                <span>{t('aboutAi.roadmapColdWave')}</span>
              </div>
              <Alert variant="warning" className="mt-3">
                {t('aboutAi.cycloneRoadmap')}
              </Alert>
            </Section>

            <Section id="privacy" icon={ShieldCheck} title={t('aboutAi.privacyTitle')} tone="accent">
              <p className="mt-3 leading-8 text-muted-foreground">{t('aboutAi.privacyBody')}</p>
              <p className="mt-3 text-sm">
                <Link to="/privacy" className="font-semibold text-primary underline underline-offset-4">
                  {t('legal.privacyTitle')}
                </Link>
                {' · '}
                <Link to="/terms" className="font-semibold text-primary underline underline-offset-4">
                  {t('legal.termsTitle')}
                </Link>
              </p>
            </Section>

            <Section id="sources" icon={Quote} title={t('aboutAi.sourcesTitle')} tone="accent">
              <p className="mt-3 leading-8 text-muted-foreground">{t('aboutAi.sourcesBody')}</p>
              <p className="mt-1.5 text-xs leading-6 text-muted-foreground">{t('aboutAi.sourcesNote')}</p>
              <ul className="mt-4 space-y-3">
                {knowledgeSources.map((source) => (
                  <li key={source.url} className="rounded-xl border border-border bg-card p-3.5">
                    <a
                      href={source.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="group inline-flex items-start gap-2 text-sm font-semibold text-foreground hover:text-primary"
                    >
                      <span>{source.title}</span>
                      <ExternalLink
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground group-hover:text-primary"
                        aria-hidden="true"
                      />
                    </a>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {source.publisher}
                      {source.license ? ` · ${source.license}` : ''}
                    </p>
                  </li>
                ))}
              </ul>
            </Section>

            <YieldPlotlyCard />

            <Card className="border-accent/25 bg-accent-soft/50 p-6">
              <div className="flex items-start gap-3">
                <Quote className="mt-0.5 h-5 w-5 shrink-0 text-accent" aria-hidden="true" />
                <div>
                  <h2 className="text-lg">{t('landing.honesty.threeTitle')}</h2>
                  <p className="mt-2 text-sm leading-7 text-muted-foreground">
                    {t('landing.honesty.threeBody')}
                  </p>
                </div>
              </div>
            </Card>

            <Alert variant="warning" title={t('aboutAi.disclaimerShort')} />

            <div className="flex flex-wrap gap-3 border-t border-border pt-8">
              <Button asChild>
                <Link to="/register">{t('landing.cta.primary')}</Link>
              </Button>
              <Button asChild variant="outline">
                <Link to="/">{t('common.backToHome')}</Link>
              </Button>
              <Button asChild variant="outline">
                <Link to="/app">{t('nav.dashboard')}</Link>
              </Button>
            </div>
          </div>
        </article>
      </div>
    </>
  );
}
