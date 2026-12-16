import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Bot, Send } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Textarea } from '@/components/ui/input';
import { Alert } from '@/components/ui/alert';
import { api } from '@/api/endpoints';
import type { AdvisorAskResult } from '@/api/types';
import { useToast } from '@/providers/ToastProvider';
import { getApiErrorMessage } from '@/lib/errors';

/**
 * Officer AI assistant (fix 25, 2026-12-13): district insights and
 * advisory drafting for extension officers, through the same grounded
 * advisor pipeline farmers use. The server derives the officer audience
 * (and assigned district) from the authenticated role — the client only
 * sends the question. Quick prompts fill the box; nothing is sent until
 * the officer presses ask, and drafts are shown for review, never
 * auto-sent to farmers.
 */
export function OfficerAssistantCard() {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const language = i18n.language === 'en' ? 'en' : 'bn';
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<AdvisorAskResult | null>(null);

  const quickPrompts = [
    t('officerAssistant.promptDistrictRisk'),
    t('officerAssistant.promptAdvisoryDraft'),
    t('officerAssistant.promptFarmerReply'),
  ];

  const submit = async () => {
    const trimmed = question.trim().slice(0, 4000);
    if (trimmed.length < 3 || busy) return;
    setBusy(true);
    setResult(null); // never leave the previous answer looking like the new one
    try {
      setResult(await api.advisor.ask({ question: trimmed, language }));
    } catch (error) {
      toast({ description: getApiErrorMessage(error, t), variant: 'error' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Bot className="h-4 w-4 text-primary" aria-hidden="true" />
          {t('officerAssistant.title')}
        </CardTitle>
        <CardDescription>{t('officerAssistant.subtitle')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap gap-2">
          {quickPrompts.map((prompt) => (
            <Button
              key={prompt}
              variant="outline"
              size="sm"
              onClick={() => setQuestion(prompt)}
              disabled={busy}
            >
              {prompt}
            </Button>
          ))}
        </div>
        <Textarea
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          placeholder={t('officerAssistant.placeholder')}
          maxLength={4000}
          rows={3}
          aria-label={t('officerAssistant.title')}
        />
        <div className="flex flex-wrap items-center gap-2">
          <Button
            onClick={submit}
            loading={busy}
            disabled={question.trim().length < 3}
            loadingLabel={t('common.loading')}
          >
            <Send className="h-3.5 w-3.5" aria-hidden="true" />
            {t('officerAssistant.ask')}
          </Button>
          <span className="text-xs text-muted-foreground">{t('officerAssistant.hint')}</span>
        </div>

        {result ? (
          <div className="space-y-3 rounded-xl border border-border/70 bg-card/55 p-3.5">
            {result.escalated ? <Alert variant="warning">{t('advisorQa.escalated')}</Alert> : null}
            <p className="whitespace-pre-line break-words text-sm leading-7">{result.answer}</p>
            {result.sources.length > 0 ? (
              <div className="space-y-2 border-t border-border/60 pt-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {t('advisorQa.sources')}
                </p>
                {result.sources.map((source) => (
                  <div key={source.chunkId} className="text-xs text-muted-foreground">
                    <a
                      href={source.url}
                      target="_blank"
                      rel="noreferrer"
                      className="font-semibold text-primary underline-offset-4 hover:underline"
                    >
                      {source.title}
                    </a>
                    {source.publisher ? ` — ${source.publisher}` : ''}
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">{t('advisorQa.noSources')}</p>
            )}
            <p className="text-2xs leading-4 text-muted-foreground">
              {language === 'bn' ? result.disclaimer.bn : result.disclaimer.en}
            </p>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
