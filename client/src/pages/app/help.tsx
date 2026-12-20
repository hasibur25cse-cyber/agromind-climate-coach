import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Beef, ClipboardList, Egg, CloudSun, ExternalLink, Fish, LifeBuoy, MessageSquareText, Send, Sprout } from 'lucide-react';
import { PageHeader } from '@/components/common/States';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { Button } from '@/components/ui/button';
import { Select, Textarea } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useMySupportReports, useSubmitSupportReport } from '@/api/hooks';
import type { SupportReport, SupportReportCategory } from '@/api/types';
import { Badge } from '@/components/ui/badge';
import { formatDateTime } from '@/lib/utils';
import { useToast } from '@/providers/ToastProvider';
import { usePageTitle } from '@/hooks/usePageTitle';
import { CollapsibleSection } from '@/components/common/CollapsibleSection';
import { LIVESTOCK_GUIDE } from '@/lib/livestockGuide';

const BMD_URL = 'https://www.bmd.gov.bd';

const LIVESTOCK_ICONS = { cattle: Beef, poultry: Egg, fish: Fish } as const;
const LIVESTOCK_TONES = {
  cattle: 'bg-clay-soft text-clay',
  poultry: 'bg-tab-fertilizer-soft text-tab-fertilizer',
  fish: 'bg-water-soft text-water',
} as const;

/**
 * Livestock & fisheries guide (Round 4 Track D point 10): static,
 * source-labelled general guidance in collapsed sections, with a
 * disclaimer to consult the local livestock/fisheries officer.
 */
function LivestockGuideSection() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language === 'en' ? 'en' : 'bn';
  return (
    <section aria-labelledby="help-livestock-title" className="mb-8">
      <h2 id="help-livestock-title" className="mb-1 flex items-center gap-2.5 text-lg font-bold">
        <span className="h-5 w-1.5 shrink-0 rounded-full bg-tab-impact" aria-hidden="true" />
        {t('help.livestock.title')}
      </h2>
      <p className="mb-4 text-sm text-muted-foreground">{t('help.livestock.subtitle')}</p>
      <div className="space-y-3">
        {LIVESTOCK_GUIDE.map((section) => {
          const Icon = LIVESTOCK_ICONS[section.key];
          return (
            <CollapsibleSection
              key={section.key}
              title={section.title[lang]}
              icon={<span className={`icon-tile h-7 w-7 ${LIVESTOCK_TONES[section.key]}`}><Icon className="h-4 w-4" aria-hidden="true" /></span>}
            >
              <ul className="space-y-3">
                {section.items.map((item) => (
                  <li key={item.heading.en} className="text-sm leading-6">
                    <span className="font-semibold">{item.heading[lang]}:</span>{' '}
                    <span className="text-muted-foreground">{item.body[lang]}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-xs leading-5 text-muted-foreground">
                {section.source[lang]} ·{' '}
                <a href={section.sourceUrl} target="_blank" rel="noreferrer" className="underline">
                  {section.sourceUrl.replace('https://', '')}
                </a>
              </p>
            </CollapsibleSection>
          );
        })}
      </div>
      <p className="mt-3 rounded-xl bg-muted/60 px-3.5 py-3 text-sm leading-6">
        {t('help.livestock.disclaimer')}
      </p>
    </section>
  );
}

const REPORT_STATUS_KEYS: Record<SupportReport['status'], string> = {
  open: 'help.myReports.statusOpen',
  in_progress: 'help.myReports.statusInProgress',
  resolved: 'help.myReports.statusResolved',
};

const REPORT_CATEGORY_KEYS: Record<SupportReportCategory, string> = {
  app: 'help.report.categoryApp',
  advice: 'help.report.categoryAdvice',
  weather: 'help.report.categoryWeather',
  other: 'help.report.categoryOther',
  password_reset: 'help.report.categoryPasswordReset',
};

function reportStatusVariant(status: SupportReport['status']): 'warning' | 'secondary' | 'success' {
  if (status === 'open') return 'warning';
  if (status === 'in_progress') return 'secondary';
  return 'success';
}

/** "আমার রিপোর্ট" — the user's own support reports with live status. */
function MyReportsSection() {
  const { t, i18n } = useTranslation();
  const reportsQuery = useMySupportReports();
  const reports = reportsQuery.data ?? [];

  return (
    <Card className="mt-8 border-s-4 border-s-tab-advice">
      <CardHeader>
        <span className="icon-tile h-11 w-11 bg-tab-advice-soft text-tab-advice ring-1 ring-tab-advice/15">
          <ClipboardList className="h-5 w-5" aria-hidden="true" />
        </span>
        <CardTitle className="mt-3">{t('help.myReports.title')}</CardTitle>
        <CardDescription>{t('help.myReports.subtitle')}</CardDescription>
      </CardHeader>
      <CardContent>
        {reportsQuery.isPending ? (
          <p className="text-sm text-muted-foreground">{t('common.loading')}</p>
        ) : reportsQuery.isError ? (
          <p className="text-sm text-destructive">{t('help.myReports.error')}</p>
        ) : reports.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('help.myReports.empty')}</p>
        ) : (
          <ul className="divide-y divide-border">
            {reports.map((report) => (
              <li key={report.id} className="py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant={reportStatusVariant(report.status)}>
                    {t(REPORT_STATUS_KEYS[report.status])}
                  </Badge>
                  <Badge variant="outline">{t(REPORT_CATEGORY_KEYS[report.category])}</Badge>
                  <span className="text-xs text-muted-foreground">
                    {formatDateTime(report.createdAt, i18n.language)}
                  </span>
                </div>
                <p className="mt-1.5 whitespace-pre-wrap break-words text-sm leading-6">
                  {report.message}
                </p>
                {report.adminNote ? (
                  <p className="mt-1.5 rounded-lg bg-muted/60 px-3 py-2 text-sm leading-6">
                    <span className="font-semibold">{t('help.myReports.adminNote')}:</span>{' '}
                    {report.adminNote}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

export default function HelpPage() {
  const { t } = useTranslation();
  usePageTitle(t('help.title'));
  const { toast } = useToast();
  const reportMutation = useSubmitSupportReport();
  const [category, setCategory] = useState<SupportReportCategory>('app');
  const [message, setMessage] = useState('');

  const addFarmSteps = t('help.howto.addFarmSteps', { returnObjects: true }) as string[];
  const todaySteps = t('help.howto.todaySteps', { returnObjects: true }) as string[];
  const faqs = t('help.faq.items', { returnObjects: true }) as { q: string; a: string }[];

  const categoryOptions: { value: SupportReportCategory; label: string }[] = [
    { value: 'app', label: t('help.report.categoryApp') },
    { value: 'advice', label: t('help.report.categoryAdvice') },
    { value: 'weather', label: t('help.report.categoryWeather') },
    { value: 'other', label: t('help.report.categoryOther') },
  ];

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!message.trim() || reportMutation.isPending) return;
    try {
      await reportMutation.mutateAsync({ category, message: message.trim() });
      toast({ description: t('help.report.success'), variant: 'success' });
      setMessage('');
      setCategory('app');
    } catch {
      toast({ description: t('help.report.error'), variant: 'error' });
    }
  };

  return (
    <div className="mx-auto w-full max-w-4xl">
      <PageHeader title={t('help.title')} description={t('help.subtitle')} icon={LifeBuoy} iconClassName="bg-tab-backtest-soft text-tab-backtest ring-tab-backtest/30" />

      <section aria-labelledby="help-howto-title" className="mb-8">
        <h2 id="help-howto-title" className="mb-4 flex items-center gap-2.5 text-lg font-bold">
          <span className="h-5 w-1.5 shrink-0 rounded-full bg-tab-advice" aria-hidden="true" />
          {t('help.howto.title')}
        </h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Card>
            <CardHeader>
              <span className="icon-tile h-11 w-11 bg-tab-advice-soft text-tab-advice ring-1 ring-tab-advice/15">
                <Sprout className="h-5 w-5" aria-hidden="true" />
              </span>
              <CardTitle className="mt-3">{t('help.howto.addFarmTitle')}</CardTitle>
            </CardHeader>
            <CardContent>
              <ol className="list-decimal space-y-2 ps-5 text-sm leading-7 text-muted-foreground">
                {addFarmSteps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <span className="icon-tile h-11 w-11 bg-tab-risk-soft text-tab-risk ring-1 ring-tab-risk/15">
                <ClipboardList className="h-5 w-5" aria-hidden="true" />
              </span>
              <CardTitle className="mt-3">{t('help.howto.todayTitle')}</CardTitle>
            </CardHeader>
            <CardContent>
              <ol className="list-decimal space-y-2 ps-5 text-sm leading-7 text-muted-foreground">
                {todaySteps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
            </CardContent>
          </Card>
        </div>
      </section>

      <section aria-labelledby="help-faq-title" className="mb-8">
        <h2 id="help-faq-title" className="mb-4 flex items-center gap-2.5 text-lg font-bold">
          <span className="h-5 w-1.5 shrink-0 rounded-full bg-tab-backtest" aria-hidden="true" />
          {t('help.faq.title')}
        </h2>
        <Accordion type="single" collapsible className="rounded-2xl border border-border/80 bg-card px-5 shadow-premium">
          {faqs.map((item, index) => (
            <AccordionItem key={index} value={`item-${index}`} className="last:border-b-0">
              <AccordionTrigger>{item.q}</AccordionTrigger>
              <AccordionContent>{item.a}</AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </section>

      <LivestockGuideSection />

      <Card className="mb-8">
        <CardHeader>
          <span className="icon-tile h-11 w-11 bg-water-soft text-water ring-1 ring-water/15">
            <CloudSun className="h-5 w-5" aria-hidden="true" />
          </span>
          <CardTitle className="mt-3">{t('help.bmd.title')}</CardTitle>
          <CardDescription>{t('help.bmd.body')}</CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild variant="outline">
            <a href={BMD_URL} target="_blank" rel="noreferrer">
              {t('help.bmd.linkLabel')}
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
            </a>
          </Button>
        </CardContent>
      </Card>

      <Card className="border-s-4 border-s-clay">
        <CardHeader>
          <span className="icon-tile h-11 w-11 bg-clay-soft text-clay ring-1 ring-clay/20">
            <MessageSquareText className="h-5 w-5" aria-hidden="true" />
          </span>
          <CardTitle className="mt-3">{t('help.report.title')}</CardTitle>
          <CardDescription>{t('help.report.subtitle')}</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="support-category">{t('help.report.category')}</Label>
              <Select
                id="support-category"
                value={category}
                onChange={(event) => setCategory(event.target.value as SupportReportCategory)}
              >
                {categoryOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="support-message">{t('help.report.message')}</Label>
              <Textarea
                id="support-message"
                value={message}
                onChange={(event) => setMessage(event.target.value)}
                placeholder={t('help.report.messagePlaceholder')}
                maxLength={2000}
                required
              />
            </div>
            <Button type="submit" disabled={reportMutation.isPending || !message.trim()}>
              <Send className="h-4 w-4" aria-hidden="true" />
              {t('help.report.submit')}
            </Button>
          </form>
        </CardContent>
      </Card>

      <MyReportsSection />
    </div>
  );
}
