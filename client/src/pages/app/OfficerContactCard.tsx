import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Phone, Send, UserRound } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { InlineSkeleton } from '@/components/common/States';
import { useFarmMessages, useOfficerContact, useSendFarmMessage } from '@/api/hooks';
import { useToast } from '@/providers/ToastProvider';
import { cn } from '@/lib/utils';
import { ShareButtons } from '@/components/common/ShareButtons';

/**
 * Officer contact card on the farm page (Phase 4, package D): the farmer
 * sees their agriculture officer, can call with one tap, and can exchange
 * in-app messages in the farm's thread.
 */
export function OfficerContactCard({ farmId }: { farmId: string }) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const contactQuery = useOfficerContact(farmId);
  const messagesQuery = useFarmMessages(farmId);
  const sendMutation = useSendFarmMessage(farmId);
  const [draft, setDraft] = useState('');

  const contacts = contactQuery.data ?? [];
  const primary = contacts[0];
  const messages = messagesQuery.data ?? [];

  const handleSend = async (event: FormEvent) => {
    event.preventDefault();
    const body = draft.trim();
    if (!body || sendMutation.isPending) return;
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
          <UserRound className="h-5 w-5 text-primary" aria-hidden="true" />
          {t('officerContact.title')}
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {contactQuery.isPending ? (
          <InlineSkeleton lines={2} />
        ) : contactQuery.isError ? (
          <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <span>{t('errors.network')}</span>
            <Button variant="outline" size="sm" onClick={() => void contactQuery.refetch()}>
              {t('common.retry')}
            </Button>
          </div>
        ) : !primary ? (
          <p className="text-sm text-muted-foreground">{t('officerContact.none')}</p>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-semibold">{primary.name}</p>
              <p className="text-sm text-muted-foreground">
                {primary.district}
                {primary.assigned ? ` · ${t('officerContact.assigned')}` : ''}
              </p>
            </div>
            {primary.phone ? (
              <Button asChild variant="outline" size="sm">
                <a href={`tel:${primary.phone}`}>
                  <Phone className="mr-1.5 h-4 w-4" aria-hidden="true" />
                  {t('officerContact.call')}
                </a>
              </Button>
            ) : null}
          </div>
        )}

        {messagesQuery.isPending ? (
          <InlineSkeleton lines={2} />
        ) : messagesQuery.isError ? (
          <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <span>{t('errors.network')}</span>
            <Button variant="outline" size="sm" onClick={() => void messagesQuery.refetch()}>
              {t('common.retry')}
            </Button>
          </div>
        ) : messages.length > 0 ? (
          <div className="flex flex-col gap-2">
            {messages.map((message) => (
              <div
                key={message.id}
                className={cn(
                  'max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed',
                  message.senderRole === 'farmer'
                    ? 'self-end bg-primary text-primary-foreground'
                    : 'self-start bg-muted/70',
                )}
              >
                <p className="text-xs font-semibold opacity-80">
                  {message.senderRole === 'farmer' ? t('officerContact.you') : t('officerContact.officer')}
                </p>
                <p className="whitespace-pre-line break-words">{message.body}</p>
                {message.senderRole === 'officer' ? (
                  <div className="mt-2 border-t border-border/60 pt-2">
                    <ShareButtons title={t('share.officerTitle')} body={message.body} />
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        ) : null}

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
      </CardContent>
    </Card>
  );
}
