import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { ClipboardList, CloudSun, ExternalLink, Send, Sprout } from 'lucide-react';
import { PageHeader } from '@/components/common/States';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { Button } from '@/components/ui/button';
import { Select, Textarea } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useSubmitSupportReport } from '@/api/hooks';
import type { SupportReportCategory } from '@/api/types';
import { useToast } from '@/providers/ToastProvider';
import { usePageTitle } from '@/hooks/usePageTitle';

const BMD_URL = 'https://www.bmd.gov.bd';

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
      <PageHeader title={t('help.title')} description={t('help.subtitle')} />

      <section aria-labelledby="help-howto-title" className="mb-8">
        <h2 id="help-howto-title" className="mb-4 text-lg font-bold">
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
        <h2 id="help-faq-title" className="mb-4 text-lg font-bold">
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

      <Card>
        <CardHeader>
          <CardTitle>{t('help.report.title')}</CardTitle>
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
    </div>
  );
}
