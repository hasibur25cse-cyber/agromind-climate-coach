import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { MessagesSquare } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Alert } from '@/components/ui/alert';
import { PageHeader, EmptyState, ErrorState } from '@/components/common/States';
import { useAdminMessageThread, useAdminMessageThreads } from '@/api/hooks';
import { usePageTitle } from '@/hooks/usePageTitle';
import { cn, formatDateTime } from '@/lib/utils';
import { AdminPager } from './pager';

export default function AdminMessagesPage() {
  const { t, i18n } = useTranslation();
  const [page, setPage] = useState(1);
  const [selectedFarmId, setSelectedFarmId] = useState<string | null>(null);
  usePageTitle(t('admin.messagesTitle'));

  const threadsQuery = useAdminMessageThreads(page, 15);
  const threadQuery = useAdminMessageThread(selectedFarmId);
  const threads = threadsQuery.data?.data ?? [];
  const pagination = threadsQuery.data?.pagination;
  const thread = threadQuery.data;

  return (
    <>
      <PageHeader
        title={t('admin.messagesTitle')}
        description={t('admin.messagesSubtitle')}
        actions={
          <Button variant="outline" asChild>
            <Link to="/admin">{t('nav.admin')}</Link>
          </Button>
        }
      />

      <Alert variant="default" title={t('admin.messagesReadOnly')} className="mb-5" />

      {threadsQuery.error ? (
        <ErrorState error={threadsQuery.error} onRetry={() => threadsQuery.refetch()} />
      ) : threadsQuery.isPending ? (
        <div className="h-64 animate-pulse rounded-xl bg-muted" aria-hidden="true" />
      ) : threads.length === 0 ? (
        <EmptyState
          icon={MessagesSquare}
          title={t('admin.threadsEmptyTitle')}
          description={t('admin.threadsEmptyBody')}
        />
      ) : (
        <div className="grid gap-5 lg:grid-cols-5">
          <div className="lg:col-span-2">
            <ul className="space-y-2">
              {threads.map((summary) => (
                <li key={summary.farm.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedFarmId(summary.farm.id)}
                    className={cn(
                      'w-full rounded-xl border border-border/70 bg-card p-3.5 text-start transition-colors hover:bg-muted/40',
                      selectedFarmId === summary.farm.id && 'ring-2 ring-primary/40',
                    )}
                  >
                    <span className="flex items-center justify-between gap-2">
                      <span className="font-semibold">{summary.farm.name ?? '—'}</span>
                      <Badge variant="outline">
                        {t('admin.messageCount', {
                          count: summary.messageCount,
                        })}
                      </Badge>
                    </span>
                    <span className="mt-1 block text-xs text-muted-foreground">
                      {summary.farmer?.name ?? '—'}
                      {summary.officer ? ` ↔ ${summary.officer.name}` : ''}
                      {summary.farm.district ? ` · ${summary.farm.district}` : ''}
                    </span>
                    <span className="mt-1.5 block truncate text-xs text-muted-foreground">
                      {summary.lastMessage.body}
                    </span>
                    <span className="mt-1 block text-2xs text-muted-foreground">
                      {formatDateTime(summary.lastMessage.createdAt, i18n.language)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            <AdminPager pagination={pagination} page={page} onPageChange={setPage} />
          </div>

          <Card className="lg:col-span-3">
            <CardHeader>
              <CardTitle className="text-base">
                {thread ? thread.farm.name : t('admin.messagesTitle')}
              </CardTitle>
              {thread ? (
                <p className="text-xs text-muted-foreground">
                  {thread.farm.farmer?.name ?? '—'} · {thread.farm.district}, {thread.farm.upazila}
                </p>
              ) : null}
            </CardHeader>
            <CardContent className="pt-0">
              {!selectedFarmId ? (
                <EmptyState
                  icon={MessagesSquare}
                  title={t('admin.selectThreadHint')}
                  description={t('admin.messagesReadOnly')}
                />
              ) : threadQuery.error ? (
                <ErrorState error={threadQuery.error} onRetry={() => threadQuery.refetch()} compact />
              ) : threadQuery.isPending || !thread ? (
                <div className="h-48 animate-pulse rounded-lg bg-muted" aria-hidden="true" />
              ) : (
                <ul className="space-y-3">
                  {thread.messages.map((message) => (
                    <li
                      key={message.id}
                      className={cn(
                        'max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm',
                        message.senderRole === 'officer'
                          ? 'ms-auto bg-primary-soft'
                          : 'bg-muted/60',
                      )}
                    >
                      <p className="text-2xs font-semibold text-muted-foreground">
                        {message.senderName ?? t(`roles.${message.senderRole}`)}
                        {' · '}
                        {formatDateTime(message.createdAt, i18n.language)}
                      </p>
                      <p className="mt-1 leading-6">{message.body}</p>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </>
  );
}
