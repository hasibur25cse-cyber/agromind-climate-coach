import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import {
  CheckCheck,
  ClipboardList,
  Headphones,
  History,
  MessageSquareQuote,
  Sparkles,
  Square,
  ThumbsDown,
  ThumbsUp,
  CircleHelp,
  BookOpenCheck,
} from 'lucide-react';
import type { AdviceRecord, Farm, FeedbackChoice } from '@/api/types';
import { useAdvice, useAdviceFeedback, useGenerateAdvice } from '@/api/hooks';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/input';
import { Alert } from '@/components/ui/alert';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { EmptyState, ErrorState } from '@/components/common/States';
import { SourceLinkBadge } from '@/components/common/SourceCitation';
import { ConfidenceBadge } from '@/components/common/RiskBadge';
import { useToast } from '@/providers/ToastProvider';
import { formatDateTime, relativeTime } from '@/lib/utils';
import { getApiErrorMessage } from '@/lib/errors';

const feedbackIcons = {
  yes: ThumbsUp,
  partly: CircleHelp,
  no: ThumbsDown,
} as const;

function AdviceAction({
  action,
  index,
}: {
  action: AdviceRecord['actions'][number];
  index: number;
}) {
  const { t } = useTranslation();
  return (
    <li
      className="rounded-xl border border-border bg-background/70 p-4 motion-safe:animate-fade-up"
      style={{ animationDelay: `${index * 60}ms` }}
    >
      <div className="flex items-start gap-3">
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
          {index + 1}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground">
            {t('advice.actionNumber', { number: index + 1 })}
          </p>
          <p className="mt-1 text-[0.95rem] leading-8">{action.text}</p>
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <SourceLinkBadge url={action.sourceUrl} />
          </div>
        </div>
      </div>
    </li>
  );
}

export function AdviceTab({ farm }: { farm: Farm }) {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const language = i18n.language === 'en' ? 'en' : 'bn';
  const adviceQuery = useAdvice(farm.id);
  const generate = useGenerateAdvice(farm.id, language);
  const feedback = useAdviceFeedback(farm.id);

  const latest = adviceQuery.data?.[0];
  const [feedbackChoice, setFeedbackChoice] = useState<FeedbackChoice | null>(null);
  const [feedbackNote, setFeedbackNote] = useState('');
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [speaking, setSpeaking] = useState(false);
  const [ttsSupported, setTtsSupported] = useState(
    () =>
      typeof window !== 'undefined' &&
      'speechSynthesis' in window &&
      'SpeechSynthesisUtterance' in window,
  );
  const [banglaVoice, setBanglaVoice] = useState<SpeechSynthesisVoice | null>(null);
  const [voicesReady, setVoicesReady] = useState(false);

  useEffect(() => {
    if (
      typeof window === 'undefined' ||
      !('speechSynthesis' in window) ||
      !('SpeechSynthesisUtterance' in window)
    ) {
      setTtsSupported(false);
      setVoicesReady(true);
      return;
    }

    const loadVoices = () => {
      const voice = window.speechSynthesis
        .getVoices()
        .find((candidate) => candidate.lang.toLowerCase().startsWith('bn')) ?? null;
      setBanglaVoice(voice);
      setVoicesReady(true);
    };

    loadVoices();
    window.speechSynthesis.addEventListener('voiceschanged', loadVoices);
    const timer = window.setTimeout(loadVoices, 1200);
    return () => {
      window.speechSynthesis.removeEventListener('voiceschanged', loadVoices);
      window.clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    setFeedbackChoice(latest?.feedback?.followed ?? null);
    setFeedbackNote('');
    setFeedbackError(null);
  }, [latest?.id, latest?.feedback?.followed]);

  useEffect(
    () => () => {
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    },
    [],
  );

  const handleGenerate = async () => {
    try {
      await generate.mutateAsync();
    } catch (error) {
      toast({ description: getApiErrorMessage(error, t), variant: 'warning' });
    }
  };

  const targetLanguage = latest?.language === 'en' ? 'en' : 'bn';
  const ttsAvailable = ttsSupported && voicesReady && (targetLanguage === 'en' || Boolean(banglaVoice));

  const handleSpeak = () => {
    if (!latest) return;
    if (!ttsAvailable) {
      toast({ description: t('advice.ttsUnsupported'), variant: 'warning' });
      return;
    }
    if (speaking) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
      return;
    }
    const text = [
      ...latest.actions.map((action, index) => `${t('advice.actionNumber', { number: index + 1 })}. ${action.text}`),
      latest.whyThisAdvice,
    ].join('. ');
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = targetLanguage === 'en' ? 'en-US' : 'bn-BD';
    utterance.rate = targetLanguage === 'en' ? 0.95 : 0.85;
    const matchingVoice = window.speechSynthesis
      .getVoices()
      .find((voice) => voice.lang.toLowerCase().startsWith(targetLanguage));
    if (!matchingVoice && targetLanguage === 'bn') {
      toast({ description: t('advice.ttsUnsupported'), variant: 'warning' });
      return;
    }
    if (matchingVoice) utterance.voice = matchingVoice;
    utterance.onend = () => setSpeaking(false);
    utterance.onerror = () => {
      setSpeaking(false);
      toast({ description: t('advice.ttsUnsupported'), variant: 'warning' });
    };
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utterance);
    setSpeaking(true);
  };

  const handleFeedback = async (choice: FeedbackChoice) => {
    if (!latest) return;
    setFeedbackError(null);
    try {
      await feedback.mutateAsync({
        adviceId: latest.id,
        followed: choice,
        ...(feedbackNote.trim() ? { note: feedbackNote.trim() } : {}),
      });
      setFeedbackChoice(choice);
      toast({ description: t('advice.feedbackThanks'), variant: 'success' });
    } catch (error) {
      setFeedbackError(getApiErrorMessage(error, t));
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-xl">{t('advice.title')}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{t('advice.subtitle')}</p>
          <Link
            to="/about-ai"
            className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
          >
            <BookOpenCheck className="h-3.5 w-3.5" aria-hidden="true" />
            {t('nav.aboutAi')}
          </Link>
        </div>
        <div className="flex flex-wrap gap-2">
          <div className="flex max-w-xs flex-col items-start gap-1">
            <Button
              variant="outline"
              size="sm"
              onClick={handleSpeak}
              disabled={!latest || !ttsAvailable}
              aria-describedby={latest && !ttsAvailable ? 'tts-status' : undefined}
            >
              {speaking ? <Square className="h-3.5 w-3.5" aria-hidden="true" /> : <Headphones className="h-3.5 w-3.5" aria-hidden="true" />}
              {speaking ? t('advice.ttsStop') : t('advice.tts')}
            </Button>
            <p
              id="tts-status"
              aria-live="polite"
              className="min-h-5 text-2xs leading-5 text-muted-foreground"
            >
              {latest && !ttsAvailable && voicesReady ? t('advice.ttsUnsupported') : '\u00A0'}
            </p>
          </div>
          <Button size="sm" onClick={handleGenerate} loading={generate.isPending} loadingLabel={t('advice.generating')}>
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            {latest ? t('advice.regenerate') : t('advice.generate')}
          </Button>
        </div>
      </div>

      <p className="text-xs text-muted-foreground">{t('advice.languageNote')}</p>

      {generate.isPending ? (
        <div className="flex items-center gap-3 rounded-xl border border-accent/25 bg-accent-soft px-4 py-3 text-sm" role="status">
          <span className="h-3 w-3 animate-spin rounded-full border-2 border-accent border-t-transparent" aria-hidden="true" />
          {t('advice.streamingNote')}
        </div>
      ) : null}

      {adviceQuery.isPending ? (
        <div className="space-y-4" aria-busy="true">
          <div className="h-20 animate-pulse rounded-xl bg-muted" />
          <div className="h-44 animate-pulse rounded-xl bg-muted" />
        </div>
      ) : adviceQuery.error && !latest ? (
        <ErrorState
          error={adviceQuery.error}
          title={t('advice.loadErrorTitle')}
          onRetry={() => adviceQuery.refetch()}
        />
      ) : latest ? (
        <>
          <Card>
            <CardHeader className="flex-row flex-wrap items-start justify-between gap-3">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <ClipboardList className="h-5 w-5 text-primary" aria-hidden="true" />
                  {t('advice.actionsTitle')}
                </CardTitle>
                <CardDescription>{formatDateTime(latest.createdAt, i18n.language)}</CardDescription>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <ConfidenceBadge level={latest.confidence} />
                <Badge variant="outline">{relativeTime(latest.createdAt, i18n.language, t)}</Badge>
                {latest.escalatedToOfficer ? (
                  <Badge variant="success" className="gap-1.5">
                    <CheckCheck className="h-3 w-3" aria-hidden="true" />
                    {t('advice.escalateSuccess')}
                  </Badge>
                ) : null}
              </div>
            </CardHeader>
            <CardContent>
              <ol className="space-y-3">
                {latest.actions.map((action, index) => (
                  <AdviceAction
                    key={`${latest.id}-${action.sourceChunk}-${index}`}
                    action={action}
                    index={index}
                  />
                ))}
              </ol>

              {latest.confidence === 'low' ? (
                <Alert variant="warning" className="mt-4" title={t('advice.lowConfidenceNote')} />
              ) : null}

              <div className="mt-5 rounded-xl border border-border bg-muted/30 p-4">
                <h3 className="flex items-center gap-2 text-sm font-semibold">
                  <MessageSquareQuote className="h-4 w-4 text-accent" aria-hidden="true" />
                  {t('advice.whyTitle')}
                </h3>
                <p className="mt-2 text-sm leading-8 text-muted-foreground">
                  {latest.whyThisAdvice || t('advice.whyEmpty')}
                </p>
              </div>

              {latest.escalatedToOfficer ? (
                <p className="mt-4 text-xs text-muted-foreground">{t('advice.escalateNote')}</p>
              ) : null}
              <div className="mt-4 flex flex-wrap items-center gap-2">
                {latest.actions.map((action) =>
                  action.sourceUrl ? (
                    <SourceLinkBadge key={action.sourceUrl} url={action.sourceUrl} />
                  ) : null,
                ).slice(0, 1)}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">{t('advice.feedbackTitle')}</CardTitle>
              <CardDescription>{t('advice.feedbackBody')}</CardDescription>
            </CardHeader>
            <CardContent>
              {feedbackChoice ? (
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="success" className="gap-1.5">
                    <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    {t('advice.feedbackRecorded', { choice: t(`feedback.${feedbackChoice}`) })}
                  </Badge>
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap gap-2">
                    {(['yes', 'partly', 'no'] as const).map((choice) => {
                      const Icon = feedbackIcons[choice];
                      return (
                        <Button
                          key={choice}
                          variant={choice === 'yes' ? 'default' : 'outline'}
                          size="sm"
                          onClick={() => handleFeedback(choice)}
                          loading={feedback.isPending && feedback.variables?.followed === choice}
                          disabled={feedback.isPending}
                        >
                          <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                          {t(`advice.feedback${choice === 'yes' ? 'Yes' : choice === 'no' ? 'No' : 'Partly'}`)}
                        </Button>
                      );
                    })}
                  </div>
                  <label htmlFor="feedback-note" className="mt-4 block text-xs font-semibold text-muted-foreground">
                    {t('common.notes')} <span className="font-normal">({t('common.optional')})</span>
                  </label>
                  <Textarea
                    id="feedback-note"
                    className="mt-1.5"
                    rows={2}
                    maxLength={500}
                    value={feedbackNote}
                    onChange={(event) => setFeedbackNote(event.target.value)}
                  />
                  {feedbackError ? (
                    <Alert variant="warning" className="mt-3" title={t('advice.feedbackErrorTitle')}>
                      {feedbackError}
                    </Alert>
                  ) : null}
                </>
              )}
            </CardContent>
          </Card>

          {adviceQuery.data && adviceQuery.data.length > 1 ? (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <History className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                  {t('advice.historyTitle')}
                </CardTitle>
              </CardHeader>
              <CardContent className="pt-0">
                <Accordion type="single" collapsible>
                  {adviceQuery.data.slice(1).map((record) => (
                    <AccordionItem key={record.id} value={record.id}>
                      <AccordionTrigger className="py-4 text-sm">
                        <span className="flex min-w-0 flex-wrap items-center gap-2">
                          <span className="font-semibold">{formatDateTime(record.createdAt, i18n.language)}</span>
                          <ConfidenceBadge level={record.confidence} />
                        </span>
                      </AccordionTrigger>
                      <AccordionContent>
                        <ol className="space-y-2">
                          {record.actions.map((action, index) => (
                            <li key={`${record.id}-${index}`} className="text-sm leading-7">
                              <span className="me-1 font-semibold">{index + 1}.</span>
                              {action.text}
                            </li>
                          ))}
                        </ol>
                        <p className="mt-3 text-xs">{record.whyThisAdvice}</p>
                      </AccordionContent>
                    </AccordionItem>
                  ))}
                </Accordion>
              </CardContent>
            </Card>
          ) : null}
        </>
      ) : (
        <>
          <EmptyState
            icon={Sparkles}
            title={t('advice.emptyTitle')}
            description={t('advice.emptyBody')}
            action={
              <Button onClick={handleGenerate} loading={generate.isPending} loadingLabel={t('advice.generating')}>
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                {t('advice.generate')}
              </Button>
            }
          />
        </>
      )}

      {generate.error ? (
        <Alert variant="warning" className="mt-2" title={t('advice.generateErrorTitle')}>
          {getApiErrorMessage(generate.error, t)}
        </Alert>
      ) : null}

      {adviceQuery.error && latest ? (
        <Alert variant="warning" title={t('errors.genericTitle')}>
          {t('errors.network')}
        </Alert>
      ) : null}

      {latest ? (
        <p className="text-2xs text-muted-foreground">{t('aboutAi.disclaimerShort')}</p>
      ) : null}
    </div>
  );
}
