import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Bot, Bug, CalendarCheck, Camera, CloudSun, FlaskConical, Package, Send, Sprout, ThumbsDown, ThumbsUp, Trash2, TriangleAlert } from 'lucide-react';
import { QuickActionTiles, type QuickActionTileItem } from '@/components/domain/QuickActionTiles';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { SearchableSelect } from '@/components/common/SearchableSelect';
import { Label } from '@/components/ui/label';
import { ErrorState, PageHeader, PageSkeleton } from '@/components/common/States';
import { api } from '@/api/endpoints';
import { useFarms } from '@/api/hooks';
import { useAuth } from '@/providers/AuthProvider';
import { assistantVisitedKey } from './OnboardingChecklist';
import type { AdvisorSource, Farm, FertilizerDoseSeason, FertilizerSoilLevel } from '@/api/types';
import { usePageTitle } from '@/hooks/usePageTitle';
import { useToast } from '@/providers/ToastProvider';
import {
  buildCareSchedule,
  doseNutrientSummary,
  doseProductSummary,
  seasonKeyForDate,
  summarizeRisks,
} from '@/lib/assistant';
import { displayCrops } from '@/lib/crops';
import { DiagnoseCard } from './DiagnoseCard';
import { OcrFertilizerCard } from './OcrFertilizerCard';
import { VoiceQuestionButton } from './VoiceQuestionButton';
import { mergeTranscript } from '@/lib/speech';
import { cn, formatNumber } from '@/lib/utils';
import { getApiErrorMessage } from '@/lib/errors';
import { useOptionalAuth } from '@/providers/AuthProvider';
import { clearChatHistory, loadChatHistory, saveChatHistory } from '@/lib/chatHistory';
import { ShareButtons } from '@/components/common/ShareButtons';
import { followUpChipKeys } from '@/lib/followUps';

interface ChatMessage {
  id: number;
  role: 'user' | 'assistant';
  text: string;
  sources?: AdvisorSource[];
  link?: { label: string; to: string };
  /** Inline failure notice — excluded from history sent to the server. */
  failed?: boolean;
  /** The farmer question this answer responds to (for 👍/👎 feedback). */
  question?: string;
}

type QuickAction = 'cropAdvice' | 'fertilizer' | 'disease' | 'weatherRisk' | 'careSchedule';

let nextMessageId = 1;

export default function AssistantPage() {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const { user } = useAuth();
  usePageTitle(t('assistant.title'));
  useEffect(() => {
    if (!user?.id) return;
    try {
      window.localStorage.setItem(assistantVisitedKey(user.id), '1');
    } catch {
      /* onboarding flag only */
    }
  }, [user?.id]);

  const farmsQuery = useFarms(1, 50);
  const farms = useMemo(() => farmsQuery.data?.data ?? [], [farmsQuery.data]);
  const [selectedFarmId, setSelectedFarmId] = useState<string>('');
  const selectedFarm: Farm | undefined = useMemo(
    () => farms.find((farm) => farm.id === selectedFarmId) ?? farms[0],
    [farms, selectedFarmId],
  );
  const crops = useMemo(() => (selectedFarm ? displayCrops(selectedFarm) : []), [selectedFarm]);
  const [selectedCrop, setSelectedCrop] = useState<string>('');
  const [photoTool, setPhotoTool] = useState<'disease' | 'fertilizer'>('disease');
  // A crop picked for a previous farm/list must never be sent as context
  // for a farm that does not grow it (stale-context answers).
  const effectiveCrop = crops.some((crop) => crop.entry.name === selectedCrop) ? selectedCrop : '';

  const auth = useOptionalAuth();
  const userId = auth?.user?.id ?? null;
  const [messages, setMessages] = useState<ChatMessage[]>([
    { id: 0, role: 'assistant', text: t('assistant.greeting') },
  ]);
  const [ratings, setRatings] = useState<Record<number, 'up' | 'down'>>({});
  const historyLoadedForRef = useRef<string | null>(null);

  // Restore this user's saved conversation (localStorage, per-user key).
  useEffect(() => {
    if (!userId || historyLoadedForRef.current === userId) return;
    historyLoadedForRef.current = userId;
    const stored = loadChatHistory(userId);
    if (stored.length > 0) {
      setMessages([
        { id: 0, role: 'assistant', text: '' },
        ...stored.map((message) => ({ ...message, id: nextMessageId++ })),
      ]);
    }
  }, [userId]);

  // Persist after every change (greeting + failure notices excluded).
  useEffect(() => {
    if (!userId || historyLoadedForRef.current !== userId) return;
    saveChatHistory(
      userId,
      messages
        .filter((message) => message.id !== 0 && !message.failed)
        .map((message) => ({ role: message.role, text: message.text, link: message.link })),
    );
  }, [messages, userId]);

  const clearHistory = () => {
    clearChatHistory(userId);
    setRatings({});
    setMessages([{ id: 0, role: 'assistant', text: '' }]);
  };

  const rateAnswer = async (message: ChatMessage, rating: 'up' | 'down') => {
    if (ratings[message.id]) return;
    setRatings((previous) => ({ ...previous, [message.id]: rating }));
    try {
      await api.advisor.feedback?.({
        rating,
        question: (message.question ?? '').slice(0, 1000),
        answerExcerpt: message.text.slice(0, 2000),
      });
      toast({ description: t('assistant.feedbackThanks'), variant: 'success' });
    } catch {
      // Keep the local mark; feedback is best-effort, never block chat.
    }
  };
  const [input, setInput] = useState('');
  // Voice questions: transcript fills the box (editable before send) and
  // is labelled voice_transcript; no audio is uploaded or stored.
  const [inputSource, setInputSource] = useState<'typed' | 'voice_transcript'>('typed');
  const voiceBaseRef = useRef('');
  const [busyAction, setBusyAction] = useState<QuickAction | 'ask' | null>(null);
  const [awaitingSymptoms, setAwaitingSymptoms] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  const language = i18n.language === 'en' ? 'en' : 'bn';

  const push = (message: Omit<ChatMessage, 'id'>) => {
    setMessages((previous) => [...previous, { ...message, id: nextMessageId++ }]);
    requestAnimationFrame(() => bottomRef.current?.scrollIntoView?.({ behavior: 'smooth' }));
  };

  const fail = (error?: unknown) =>
    toast({ description: error ? getApiErrorMessage(error, t) : t('errors.server'), variant: 'error' });

  const askAdvisor = async (
    question: string,
    cropKey?: string,
    source: 'typed' | 'voice_transcript' = 'typed',
  ) => {
    setBusyAction('ask');
    try {
      // The selected farm travels with the question so the server can route
      // to the farm's own data (dose tables, risk snapshots, care tasks)
      // and answer directly in this chat.
      // Recent turns travel as history; the server sliding-window trims
      // them (default last 6) and honestly labels omitted older turns.
      // The greeting (id 0) and the current question are excluded.
      const history = messages
        .filter((message) => message.id !== 0 && !message.failed)
        .slice(-12)
        .map((message) => ({
          role: message.role,
          content: message.text.slice(0, 1000),
        }));
      const result = await api.advisor.ask({
        question,
        language,
        cropKey,
        farmId: selectedFarm?.id,
        inputSource: source,
        history: history.length > 0 ? history : undefined,
      });
      if (!result.answer?.trim()) throw new Error('empty_answer');
      push({ role: 'assistant', text: result.answer, sources: result.sources, question });
      return true;
    } catch (error) {
      // Inline, persistent failure in the chat (a toast alone disappears
      // and looks like the AI simply repeated/ignored the question).
      push({
        role: 'assistant',
        failed: true,
        text: `${error instanceof Error && error.message === 'empty_answer' ? t('errors.server') : getApiErrorMessage(error, t)} ${t('assistant.tryAgain')}`,
      });
      return false;
    } finally {
      setBusyAction(null);
    }
  };

  const runQuickAction = async (action: QuickAction) => {
    if (busyAction) return;
    if (!selectedFarm) return;
    setBusyAction(action);

    try {
      if (action === 'cropAdvice') {
        push({ role: 'user', text: t('assistant.actions.cropAdvice') });
        const season = seasonKeyForDate(new Date());
        const result = await api.geo.cropRecommendations(selectedFarm.district, season);
        if (!result.matched || result.crops.length === 0) {
          push({ role: 'assistant', text: t('assistant.noRecommendation') });
        } else {
          const lines = result.crops
            .slice(0, 12)
            .map((entry) => `• ${entry.crop} — ${entry.transplant} → ${entry.harvest}`)
            .join('\n');
          push({
            role: 'assistant',
            text: `${t('assistant.cropAdviceIntro', { district: result.district, season: t(`assistant.season.${result.season}`) })}\n${lines}`,
          });
        }
      } else if (action === 'fertilizer') {
        push({ role: 'user', text: t('assistant.actions.fertilizer') });
        // Direct answer: fetch the verified dose for every soil-test level
        // and state the numbers here in the chat. The tab link below is
        // only garnish for the full table — never the answer itself.
        const doseSeason: FertilizerDoseSeason = {
          kharif1: 'aus',
          kharif2: 'aman',
          rabi: 'boro',
        }[seasonKeyForDate(new Date())] as FertilizerDoseSeason;
        const levels: FertilizerSoilLevel[] = ['optimum', 'medium', 'low', 'very_low'];
        const results = await Promise.all(
          levels.map((soilLevel) => api.farms.fertilizerDosage(selectedFarm.id, { soilLevel, season: doseSeason })),
        );
        const available = levels
          .map((soilLevel, index) => ({ soilLevel, dose: results[index] }))
          .filter(({ dose }) => dose.available && doseNutrientSummary(dose));
        if (available.length === 0) {
          push({
            role: 'assistant',
            text: t('assistant.fertilizerUnavailable'),
            link: { label: t('assistant.openFertilizerTab'), to: `/app/farms/${selectedFarm.id}?tab=fertilizer` },
          });
        } else {
          const first = available[0].dose;
          const lines = available
            .map(({ soilLevel, dose }) => `• ${t(`fertilizer.dose.soil.${soilLevel}`)}: ${doseNutrientSummary(dose)}`)
            .join('\n');
          const products = doseProductSummary(first, language);
          push({
            role: 'assistant',
            text:
              `${t('assistant.fertilizerIntro', { crop: first.cropNameBn ?? first.cropNameEn ?? selectedFarm.crop.name })}\n${lines}` +
              (products ? `\n${t('fertilizer.dose.productEquivalent')}: ${products}` : ''),
            link: { label: t('assistant.openFertilizerTab'), to: `/app/farms/${selectedFarm.id}?tab=fertilizer` },
          });
        }
      } else if (action === 'disease') {
        push({ role: 'user', text: t('assistant.actions.disease') });
        push({ role: 'assistant', text: t('assistant.diseasePrompt') });
        setAwaitingSymptoms(true);
      } else if (action === 'weatherRisk') {
        push({ role: 'user', text: t('assistant.actions.weatherRisk') });
        const snapshot = await api.farms.risk(selectedFarm.id);
        const summary = summarizeRisks(snapshot);
        if (summary.length === 0) {
          push({ role: 'assistant', text: t('assistant.noRisk') });
        } else {
          const lines = summary
            .map((item) => `• ${t(`riskType.${item.riskType}`)} (${t(`riskLevel.${item.level}`)}): ${item.explanation}`)
            .join('\n');
          push({
            role: 'assistant',
            text: lines,
            link: { label: t('assistant.openRiskTab'), to: `/app/farms/${selectedFarm.id}?tab=risk` },
          });
        }
      } else if (action === 'careSchedule') {
        push({ role: 'user', text: t('assistant.actions.careSchedule') });
        const schedule = buildCareSchedule(crops.map((crop) => crop.entry));
        if (schedule.length === 0) {
          push({ role: 'assistant', text: t('assistant.noSchedule') });
        } else {
          const lines = schedule
            .map((item) => {
              const when =
                item.daysUntil === 0
                  ? t('assistant.today')
                  : item.daysUntil > 0
                    ? t('assistant.inDays', { value: formatNumber(item.daysUntil, language) })
                    : t('assistant.overdueDays', { value: formatNumber(-item.daysUntil, language) });
              return `• ${item.cropName} — ${t(`cropTask.${item.taskType}`)} · ${when}`;
            })
            .join('\n');
          push({ role: 'assistant', text: lines });
        }
      }
    } catch (error) {
      fail(error);
    } finally {
      setBusyAction(null);
    }
  };

  const sendQuestion = async (rawQuestion: string, source: 'typed' | 'voice_transcript' = 'typed') => {
    // Server accepts up to 4000 chars.
    const question = rawQuestion.trim().slice(0, 4000);
    if (question.length < 3 || busyAction) return;
    setInput('');
    setInputSource('typed');
    push({ role: 'user', text: question });
    let answered: boolean;
    if (awaitingSymptoms) {
      setAwaitingSymptoms(false);
      answered = await askAdvisor(question, effectiveCrop || crops[0]?.entry.name, source);
    } else {
      answered = await askAdvisor(question, effectiveCrop || undefined, source);
    }
    // Put the question back so one tap retries instead of retyping.
    if (!answered) setInput((current) => current || question);
  };

  const handleSend = async (event: FormEvent) => {
    event.preventDefault();
    await sendQuestion(input, inputSource);
  };

  if (farmsQuery.isPending) return <PageSkeleton />;

  if (farmsQuery.error) {
    return <ErrorState error={farmsQuery.error} title={t('assistant.title')} onRetry={() => farmsQuery.refetch()} />;
  }

  const quickActions: QuickActionTileItem<QuickAction>[] = [
    { key: 'cropAdvice', label: t('assistant.actions.cropAdvice'), icon: Sprout, tone: 'leaf' },
    { key: 'fertilizer', label: t('assistant.actions.fertilizer'), icon: FlaskConical, tone: 'mustard' },
    { key: 'disease', label: t('assistant.actions.disease'), icon: Bug, tone: 'terracotta' },
    { key: 'weatherRisk', label: t('assistant.actions.weatherRisk'), icon: CloudSun, tone: 'teal' },
    { key: 'careSchedule', label: t('assistant.actions.careSchedule'), icon: CalendarCheck, tone: 'brown' },
  ];

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 [&>*:first-child]:mb-2">
      <PageHeader icon={Bot} title={t('assistant.title')} description={t('assistant.subtitle')} />

      <section aria-labelledby="assistant-photo-tools-title" className="flex flex-col gap-3">
        <div className="flex items-start gap-3">
          <span className="icon-tile h-11 w-11 shrink-0 bg-tab-backtest-soft text-tab-backtest ring-1 ring-tab-backtest/20">
            <Camera className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 id="assistant-photo-tools-title" className="text-lg font-bold">
              {t('assistant.photoTools.title')}
            </h2>
            <p className="text-sm text-muted-foreground">{t('assistant.photoTools.subtitle')}</p>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3" role="group" aria-label={t('assistant.photoTools.title')}>
          <button
            type="button"
            aria-pressed={photoTool === 'disease'}
            onClick={() => setPhotoTool('disease')}
            className={cn(
              'flex min-h-14 items-center justify-center gap-2 rounded-2xl border-2 px-3 py-3 text-base font-bold transition',
              photoTool === 'disease'
                ? 'border-tab-risk bg-tab-risk-soft text-tab-risk shadow-xs'
                : 'border-tab-risk/30 bg-tab-risk-soft/40 text-foreground hover:border-tab-risk/60',
            )}
          >
            <Bug className="h-5 w-5 shrink-0" aria-hidden="true" />
            {t('assistant.photoTools.disease')}
          </button>
          <button
            type="button"
            aria-pressed={photoTool === 'fertilizer'}
            onClick={() => setPhotoTool('fertilizer')}
            className={cn(
              'flex min-h-14 items-center justify-center gap-2 rounded-2xl border-2 px-3 py-3 text-base font-bold transition',
              photoTool === 'fertilizer'
                ? 'border-tab-fertilizer bg-tab-fertilizer-soft text-tab-fertilizer shadow-xs'
                : 'border-tab-fertilizer/30 bg-tab-fertilizer-soft/40 text-foreground hover:border-tab-fertilizer/60',
            )}
          >
            <Package className="h-5 w-5 shrink-0" aria-hidden="true" />
            {t('assistant.photoTools.fertilizer')}
          </button>
        </div>
        {/* Both cards stay mounted (hidden when inactive) so a chosen
            photo or a finished result survives switching tools. */}
        <div hidden={photoTool !== 'disease'}>
          <DiagnoseCard
            officerLink={selectedFarm ? `/app/farms/${selectedFarm.id}` : '/app/help'}
          />
        </div>
        <div hidden={photoTool !== 'fertilizer'}>
          <OcrFertilizerCard
            fertilizerLink={selectedFarm ? `/app/farms/${selectedFarm.id}?tab=fertilizer` : '/app/help'}
          />
        </div>
      </section>

      {farms.length === 0 ? (
        <Card>
          <CardContent className="p-5 text-center">
            <Sprout className="mx-auto h-8 w-8 text-primary" aria-hidden="true" />
            <p className="mt-3 font-semibold">{t('assistant.noFarmTitle')}</p>
            <p className="mt-1 text-sm text-muted-foreground">{t('assistant.noFarmBody')}</p>
            <Button asChild className="mt-4">
              <Link to="/app/farms/new">{t('assistant.addFarm')}</Link>
            </Button>
          </CardContent>
        </Card>
      ) : null}
      {/* The chat itself is never gated on having a farm: any question
          can be asked; farm selectors/quick actions only add context. */}
      {farms.length > 0 ? (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="assistant-farm">{t('assistant.farm')}</Label>
              <SearchableSelect
                id="assistant-farm"
                value={selectedFarm?.id ?? ''}
                allowClear={false}
                onChange={(farmId) => {
                  setSelectedFarmId(farmId);
                  setSelectedCrop('');
                }}
                options={farms.map((farm) => ({
                  value: farm.id,
                  label: `${farm.name} · ${farm.district}`,
                  searchText: `${farm.name} ${farm.district} ${farm.upazila}`,
                }))}
              />
            </div>
            <div>
              <Label htmlFor="assistant-crop">{t('assistant.crop')}</Label>
              <SearchableSelect
                id="assistant-crop"
                value={effectiveCrop}
                onChange={setSelectedCrop}
                options={[...new Set(crops.map((crop) => crop.entry.name))].map((name) => ({
                  value: name,
                  label: name,
                }))}
                placeholder={t('assistant.allCrops')}
                emptyOptionLabel={t('assistant.allCrops')}
              />
            </div>
          </div>

          <QuickActionTiles
            actions={quickActions}
            disabled={busyAction !== null}
            onSelect={(key) => void runQuickAction(key)}
          />
        </>
      ) : null}

          {messages.length > 1 ? (
            <div className="flex justify-end">
              <Button type="button" variant="ghost" size="sm" onClick={clearHistory}>
                <Trash2 className="me-1.5 h-4 w-4" aria-hidden="true" />
                {t('assistant.clearHistory')}
              </Button>
            </div>
          ) : null}
          <Card>
            <CardContent className="flex flex-col gap-3 p-4" role="log" aria-live="polite" aria-label={t('assistant.title')}>
              {messages.map((message) => (
                <div
                  key={message.id}
                  className={cn(
                    'max-w-[85%] whitespace-pre-line break-words rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed',
                    message.role === 'user'
                      ? 'self-end bg-primary text-primary-foreground'
                      : 'self-start bg-muted/70',
                  )}
                >
                  <p>{message.id === 0 ? t('assistant.greeting') : message.text}</p>
                  {message.sources && message.sources.length > 0 ? (
                    <div className="mt-2 border-t border-border/60 pt-2 text-xs text-muted-foreground">
                      <p className="font-semibold">{t('assistant.sources')}</p>
                      {message.sources.map((source) => (
                        <p key={source.chunkId} className="mt-1">
                          • {source.title} ({source.publisher})
                        </p>
                      ))}
                    </div>
                  ) : null}
                  {message.link ? (
                    <Button asChild variant="link" size="sm" className="mt-1 h-auto p-0 text-xs">
                      <Link to={message.link.to}>{message.link.label}</Link>
                    </Button>
                  ) : null}
                  {message.role === 'assistant' && message.id !== 0 && !message.failed ? (
                    <div className="mt-2 flex flex-wrap items-center gap-1 border-t border-border/60 pt-2">
                      <ShareButtons title={t('share.aiAnswerTitle')} body={message.text} />
                      <Button
                        type="button"
                        variant={ratings[message.id] === 'up' ? 'default' : 'ghost'}
                        size="sm"
                        className="min-h-9"
                        aria-label={t('assistant.feedbackHelpful')}
                        aria-pressed={ratings[message.id] === 'up'}
                        onClick={() => void rateAnswer(message, 'up')}
                      >
                        <ThumbsUp className="h-4 w-4" aria-hidden="true" />
                      </Button>
                      <Button
                        type="button"
                        variant={ratings[message.id] === 'down' ? 'danger' : 'ghost'}
                        size="sm"
                        className="min-h-9"
                        aria-label={t('assistant.feedbackNotHelpful')}
                        aria-pressed={ratings[message.id] === 'down'}
                        onClick={() => void rateAnswer(message, 'down')}
                      >
                        <ThumbsDown className="h-4 w-4" aria-hidden="true" />
                      </Button>
                    </div>
                  ) : null}
                </div>
              ))}
              {(() => {
                const last = messages[messages.length - 1];
                const lastQuestion = [...messages].reverse().find((m) => m.role === 'user');
                if (!last || last.role !== 'assistant' || last.id === 0 || last.failed || busyAction || !lastQuestion) {
                  return null;
                }
                return (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold text-muted-foreground">
                      {t('assistant.followUpsTitle')}
                    </span>
                    {followUpChipKeys(lastQuestion.text).map((key) => (
                      <Button
                        key={key}
                        type="button"
                        variant="outline"
                        size="sm"
                        className="min-h-9 rounded-full"
                        onClick={() => void sendQuestion(t(`assistant.chips.${key}`))}
                      >
                        {t(`assistant.chips.${key}`)}
                      </Button>
                    ))}
                  </div>
                );
              })()}
              {busyAction ? (
                <p className="self-start text-sm text-muted-foreground" role="status">{t('assistant.thinking')}</p>
              ) : null}
              <div ref={bottomRef} />
            </CardContent>
          </Card>

          <form onSubmit={handleSend} className="flex gap-2">
            <Input
              maxLength={4000}
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder={awaitingSymptoms ? t('assistant.symptomsPlaceholder') : t('assistant.placeholder')}
              aria-label={t('assistant.placeholder')}
              disabled={busyAction !== null}
            />
            <VoiceQuestionButton
              disabled={busyAction !== null}
              onStart={() => {
                voiceBaseRef.current = input;
                setInputSource('voice_transcript');
              }}
              onTranscript={(transcript) =>
                setInput(mergeTranscript(voiceBaseRef.current, transcript))
              }
            />
            <Button type="submit" disabled={input.trim().length < 3 || busyAction !== null} aria-label={t('assistant.send')}>
              <Send className="h-4 w-4" aria-hidden="true" />
            </Button>
          </form>

          <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
            <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {t('assistant.disclaimer')}
          </p>
    </div>
  );
}
