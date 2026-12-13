import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Mail, Send } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { EmptyState, InlineSkeleton } from '@/components/common/States';
import { useFarmMessages, useOfficerThreads, useSendFarmMessage } from '@/api/hooks';
import { useToast } from '@/providers/ToastProvider';
import { cn } from '@/lib/utils';

/**
 * Officer inbox (Phase 4, package D): message threads from farmers in the
 * officer's district, one per farm, with an inline reply box.
 */
export function OfficerInbox() {
  const { t } = useTranslation();
  const { toast } = useToast();
  const threadsQuery = useOfficerThreads();
  const [selectedFarmId, setSelectedFarmId] = useState<string | null>(null);
  const messagesQuery = useFarmMessages(selectedFarmId ?? undefined);
  const sendMutation = useSendFarmMessage(selectedFarmId ?? '');
  const [draft, setDraft] = useState('');

  const threads = threadsQuery.data ?? [];
  const messages = messagesQuery.data ?? [];

  const handleSend = async (event: FormEvent) => {
    event.preventDefault();
    const body = draft.trim();
    if (!body || !selectedFarmId || sendMutation.isPending) return;
    try {
      await sendMutation.mutateAsync(body);
      setDraft('');
    } catch {
      toast({ description: t('errors.server'), variant: 'error' });
    }
  };

  return (
    <Card className="mb-5">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <Mail className="h-5 w-5 text-primary" aria-hidden="true" />
          {t('officerContact.inboxTitle')}
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {threadsQuery.isPending ? (
          <InlineSkeleton lines={4} />
        ) : threadsQuery.isError ? (
          <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <span>{t('errors.network')}</span>
            <Button variant="outline" size="sm" onClick={() => void threadsQuery.refetch()}>
              {t('common.retry')}
            </Button>
          </div>
        ) : selectedFarmId === null ? (
          threads.length === 0 ? (
            <EmptyState compact icon={Mail} title={t('officerContact.inboxEmpty')} />
          ) : (
            threads.map((thread) => (
              <button
                key={thread.farmId}
                type="button"
                onClick={() => setSelectedFarmId(thread.farmId)}
                className="min-h-11 rounded-2xl border border-border/80 px-4 py-3 text-left transition hover:border-primary/40 hover:bg-primary-soft/30"
              >
                <span className="flex items-center justify-between gap-2">
                  <span className="font-semibold">{thread.farmName}</span>
                  <span className="text-xs text-muted-foreground">
                    {t('officerContact.messages', { count: thread.messageCount })}
                  </span>
                </span>
                <span className="mt-0.5 block text-sm text-muted-foreground">
                  {thread.district}
                  {thread.lastMessage ? ` · ${thread.lastMessage.body.slice(0, 80)}` : ''}
                </span>
              </button>
            ))
          )
        ) : (
          <>
            <Button
              variant="ghost"
              size="sm"
              className="self-start"
              onClick={() => setSelectedFarmId(null)}
            >
              <ArrowLeft className="mr-1.5 h-4 w-4" aria-hidden="true" />
              {t('officerContact.back')}
            </Button>
            {messagesQuery.isPending ? (
              <InlineSkeleton lines={3} />
            ) : messagesQuery.isError ? (
              <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                <span>{t('errors.network')}</span>
                <Button variant="outline" size="sm" onClick={() => void messagesQuery.refetch()}>
                  {t('common.retry')}
                </Button>
              </div>
            ) : null}
            <div className="flex flex-col gap-2">
              {messages.map((message) => (
                <div
                  key={message.id}
                  className={cn(
                    'max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed',
                    message.senderRole === 'officer'
                      ? 'self-end bg-primary text-primary-foreground'
                      : 'self-start bg-muted/70',
                  )}
                >
                  <p className="text-xs font-semibold opacity-80">
                    {message.senderRole === 'officer'
                      ? t('officerContact.you')
                      : t('officerContact.farmer')}
                  </p>
                  <p className="whitespace-pre-line break-words">{message.body}</p>
                </div>
              ))}
            </div>
            <form onSubmit={handleSend} className="flex gap-2">
              <Input
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                placeholder={t('officerContact.writeMessage')}
                aria-label={t('officerContact.writeMessage')}
                disabled={sendMutation.isPending}
              />
              <Button
                type="submit"
                disabled={!draft.trim() || sendMutation.isPending}
                aria-label={t('officerContact.send')}
              >
                <Send className="h-4 w-4" aria-hidden="true" />
              </Button>
            </form>
          </>
        )}
      </CardContent>
    </Card>
  );
}
