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
  UserRound,
  StickyNote,
  Pencil,
  Trash2,
} from 'lucide-react';
import type { AdviceRecord, AdvisorAskResult, Farm, FeedbackChoice } from '@/api/types';
import {
  useAddFarmerNote,
  useAddOfficerNote,
  useAdvice,
  useAdviceFeedback,
  useAskAdvisor,
  useDeleteFarmerNote,
  useFarmerNotes,
  useGenerateAdvice,
  useMe,
  useOfficerNotes,
  useUpdateFarmerNote,
} from '@/api/hooks';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/input';
import { Alert } from '@/components/ui/alert';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { EmptyState, ErrorState } from '@/components/common/States';
import { SourceLinkBadge } from '@/components/common/SourceCitation';
import { SummaryBanner } from '@/components/common/SummaryBanner';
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

function AskAdvisorCard({ language }: { language: 'bn' | 'en' }) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const ask = useAskAdvisor();
  const [question, setQuestion] = useState('');
  const [result, setResult] = useState<AdvisorAskResult | null>(null);

  const submit = async () => {
    const trimmed = question.trim();
    if (trimmed.length < 3) return;
    try {
      setResult(await ask.mutateAsync({ question: trimmed, language }));
    } catch (error) {
      toast({ description: getApiErrorMessage(error, t), variant: 'error' });
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <BookOpenCheck className="h-4 w-4 text-primary" aria-hidden="true" />
          {t('advisorQa.title')}
        </CardTitle>
        <CardDescription>{t('advisorQa.subtitle')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <Textarea
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          placeholder={t('advisorQa.placeholder')}
          maxLength={500}
          rows={3}
          aria-label={t('advisorQa.title')}
        />
        <div className="flex flex-wrap items-center gap-2">
          <Button
            onClick={submit}
            loading={ask.isPending}
            disabled={question.trim().length < 3}
            loadingLabel={t('common.loading')}
          >
            {t('advisorQa.ask')}
          </Button>
          <span className="text-xs text-muted-foreground">{t('advisorQa.hint')}</span>
        </div>

        {result ? (
          <div className="space-y-3 rounded-xl border border-border/70 bg-card/55 p-3.5">
            {result.escalated ? <Alert variant="warning">{t('advisorQa.escalated')}</Alert> : null}
            <p className="whitespace-pre-line text-sm leading-7">{result.answer}</p>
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
        ) : (
          <p className="text-xs text-muted-foreground">{t('advisorQa.noAnswerYet')}</p>
        )}
      </CardContent>
    </Card>
  );
}

function OfficerNotesSection({ farmId, canWrite }: { farmId: string; canWrite: boolean }) {
  const { t, i18n } = useTranslation();
  const notesQuery = useOfficerNotes(farmId);
  const addNote = useAddOfficerNote(farmId);
  const [body, setBody] = useState('');

  const submit = async () => {
    const trimmed = body.trim();
    if (!trimmed) return;
    try {
      await addNote.mutateAsync(trimmed);
      setBody('');
    } catch {
      // Error is rendered from addNote.error below.
    }
  };

  const notes = notesQuery.data ?? [];

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <UserRound className="h-4 w-4 text-primary" aria-hidden="true" />
            {t('advice.officerNotes.title')}
          </CardTitle>
          <CardDescription>{t('advice.officerNotes.subtitle')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {canWrite ? (
            <>
              <Textarea
                value={body}
                onChange={(event) => setBody(event.target.value)}
                placeholder={t('advice.officerNotes.placeholder')}
                maxLength={2000}
                rows={3}
                aria-label={t('advice.officerNotes.placeholder')}
              />
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  onClick={submit}
                  loading={addNote.isPending}
                  disabled={!body.trim()}
                  loadingLabel={t('advice.officerNotes.sending')}
                >
                  {t('advice.officerNotes.submit')}
                </Button>
                <span className="text-2xs text-muted-foreground">{t('advice.officerNotes.auditNote')}</span>
              </div>
              {addNote.error ? (
                <Alert variant="warning" title={t('advice.officerNotes.error')}>
                  {getApiErrorMessage(addNote.error, t)}
                </Alert>
              ) : null}
            </>
          ) : (
            <Alert variant="info">{t('advice.officerNotes.readOnly')}</Alert>
          )}
        </CardContent>
      </Card>

      {notesQuery.isPending ? (
        <div className="h-24 animate-pulse rounded-xl bg-muted" aria-busy="true" />
      ) : notesQuery.error ? (
        <ErrorState
          error={notesQuery.error}
          title={t('advice.officerNotes.loadError')}
          onRetry={() => notesQuery.refetch()}
        />
      ) : notes.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('advice.officerNotes.empty')}</p>
      ) : (
        <div className="space-y-3">
          {notes.map((note) => (
            <Card key={note.id}>
              <CardContent className="pt-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold">
                    {note.authorName}
                    {note.authorDistrict ? (
                      <span className="ms-2 text-xs font-normal text-muted-foreground">
                        {note.authorDistrict}
                      </span>
                    ) : null}
                  </p>
                  <p className="text-2xs text-muted-foreground">
                    {formatDateTime(note.createdAt, i18n.language)}
                  </p>
                </div>
                <p className="mt-2 whitespace-pre-line text-sm leading-7">{note.body}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

function FarmerNotesSection({ farmId }: { farmId: string }) {
  const { t, i18n } = useTranslation();
  const notesQuery = useFarmerNotes(farmId);
  const addNote = useAddFarmerNote(farmId);
  const updateNote = useUpdateFarmerNote(farmId);
  const deleteNote = useDeleteFarmerNote(farmId);
  const [body, setBody] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editBody, setEditBody] = useState('');

  const submit = async () => {
    const trimmed = body.trim();
    if (!trimmed) return;
    try {
      await addNote.mutateAsync(trimmed);
      setBody('');
    } catch {
      // Error is rendered from addNote.error below.
    }
  };

  const saveEdit = async () => {
    if (!editingId) return;
    const trimmed = editBody.trim();
    if (!trimmed) return;
    try {
      await updateNote.mutateAsync({ noteId: editingId, body: trimmed });
      setEditingId(null);
      setEditBody('');
    } catch {
      // Error is rendered from updateNote.error below.
    }
  };

  const remove = (noteId: string) => {
    if (!window.confirm(t('advice.notes.deleteConfirm'))) return;
    deleteNote.mutate(noteId);
  };

  const notes = notesQuery.data ?? [];
  const mutationError = addNote.error ?? updateNote.error ?? deleteNote.error;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <StickyNote className="h-4 w-4 text-primary" aria-hidden="true" />
            {t('advice.notes.title')}
          </CardTitle>
          <CardDescription>{t('advice.notes.subtitle')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <Textarea
            value={body}
            onChange={(event) => setBody(event.target.value)}
            placeholder={t('advice.notes.placeholder')}
            maxLength={2000}
            rows={3}
            aria-label={t('advice.notes.placeholder')}
          />
          <Button
            onClick={submit}
            loading={addNote.isPending}
            disabled={!body.trim()}
            loadingLabel={t('advice.notes.saving')}
          >
            {t('advice.notes.add')}
          </Button>
          {mutationError ? (
            <Alert variant="warning" title={t('advice.notes.error')}>
              {getApiErrorMessage(mutationError, t)}
            </Alert>
          ) : null}
        </CardContent>
      </Card>

      {notesQuery.isPending ? (
        <div className="h-24 animate-pulse rounded-xl bg-muted" aria-busy="true" />
      ) : notesQuery.error ? (
        <ErrorState
          error={notesQuery.error}
          title={t('advice.notes.loadError')}
          onRetry={() => notesQuery.refetch()}
        />
      ) : notes.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('advice.notes.empty')}</p>
      ) : (
        <div className="space-y-3">
          {notes.map((note) => (
            <Card key={note.id}>
              <CardContent className="space-y-2 pt-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-2xs text-muted-foreground">
                    {formatDateTime(note.createdAt, i18n.language)}
                    {note.updatedAt !== note.createdAt
                      ? ` · ${t('advice.notes.edited', { date: formatDateTime(note.updatedAt, i18n.language) })}`
                      : ''}
                  </p>
                  {editingId !== note.id ? (
                    <div className="flex gap-1">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setEditingId(note.id);
                          setEditBody(note.body);
                        }}
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        {t('advice.notes.edit')}
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => remove(note.id)}>
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        {t('advice.notes.delete')}
                      </Button>
                    </div>
                  ) : null}
                </div>

                {editingId === note.id ? (
                  <div className="space-y-2">
                    <Textarea
                      value={editBody}
                      onChange={(event) => setEditBody(event.target.value)}
                      maxLength={2000}
                      rows={3}
                      aria-label={t('advice.notes.edit')}
                    />
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        onClick={saveEdit}
                        loading={updateNote.isPending}
                        loadingLabel={t('advice.notes.saving')}
                        disabled={!editBody.trim()}
                      >
                        {t('advice.notes.save')}
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setEditingId(null);
                          setEditBody('');
                        }}
                      >
                        {t('advice.notes.cancel')}
                      </Button>
                    </div>
                  </div>
                ) : (
                  <p className="whitespace-pre-line text-sm leading-7">{note.body}</p>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

export function AdviceTab({ farm }: { farm: Farm }) {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const language = i18n.language === 'en' ? 'en' : 'bn';
  const adviceQuery = useAdvice(farm.id);
  const generate = useGenerateAdvice(farm.id, language);
  const feedback = useAdviceFeedback(farm.id);
  const meQuery = useMe();
  const isOwner = meQuery.data?.id === farm.owner;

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
  const adviceSummary = adviceQuery.isPending
  ? t('summary.advice.loading')
    : latest && latest.actions.length > 0
  ? t('summary.advice.today', { count: latest.actions.length, first: latest.actions[0]?.text ?? '' })
    : t('summary.advice.empty');

  return (
    <div className="space-y-5">
      <SummaryBanner tone="advice">{adviceSummary}</SummaryBanner>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-xl text-tab-advice">{t('advice.title')}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{t('advice.subtitle')}</p>
          <Link
            to="/about-ai"
            className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
          >
            <BookOpenCheck className="h-3.5 w-3.5" aria-hidden="true" />
            {t('nav.aboutAi')}
          </Link>
        </div>
      </div>

      <Tabs defaultValue="automated" className="space-y-5">
        <TabsList aria-label={t('advice.tabs.label')}>
          <TabsTrigger value="officer">
            <UserRound className="h-4 w-4" aria-hidden="true" />
            {t('advice.tabs.officer')}
          </TabsTrigger>
          <TabsTrigger value="automated">
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            {t('advice.tabs.automated')}
          </TabsTrigger>
          <TabsTrigger value="notes">
            <StickyNote className="h-4 w-4" aria-hidden="true" />
            {t('advice.tabs.notes')}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="officer">
          <OfficerNotesSection farmId={farm.id} canWrite={meQuery.data?.role === 'officer'} />
        </TabsContent>

        <TabsContent value="automated">
          <div className="space-y-5">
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

      <p className="text-xs text-muted-foreground">{t('advice.languageNote')}</p>

      <AskAdvisorCard language={language} />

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
        </TabsContent>

        <TabsContent value="notes">
          {isOwner ? (
            <FarmerNotesSection farmId={farm.id} />
          ) : (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <StickyNote className="h-4 w-4 text-primary" aria-hidden="true" />
                  {t('advice.notes.title')}
                </CardTitle>
                <CardDescription>{t('advice.notes.private')}</CardDescription>
              </CardHeader>
            </Card>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
