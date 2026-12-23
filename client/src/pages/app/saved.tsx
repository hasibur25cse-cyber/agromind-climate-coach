import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Bookmark, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { PageHeader, EmptyState, ErrorState, ListSkeleton } from '@/components/common/States';
import { useSavedItems, useToggleSaved } from '@/api/hooks';
import { useToast } from '@/providers/ToastProvider';
import { usePageTitle } from '@/hooks/usePageTitle';
import { formatDateTime, safeInternalPath } from '@/lib/utils';
import type { SavedItem } from '@/api/types';

function SavedCard({ item }: { item: SavedItem }) {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const toggle = useToggleSaved();

  const remove = async () => {
    try {
      await toggle.mutateAsync({ kind: item.kind, refId: item.refId, savedId: item.id });
      toast({ description: t('extras.savedRemoved'), variant: 'success' });
    } catch {
      toast({ description: t('extras.saveError'), variant: 'warning' });
    }
  };

  return (
    <Card>
      <CardContent className="pt-5">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={item.kind === 'advice' ? 'default' : 'secondary'}>
            {item.kind === 'advice' ? t('extras.savedKindAdvice') : t('extras.savedKindPost')}
          </Badge>
          {item.title ? <span className="text-sm font-semibold">{item.title}</span> : null}
          <span className="text-xs text-muted-foreground">
            {formatDateTime(item.createdAt, i18n.language)}
          </span>
        </div>
        {item.body ? (
          <p className="mt-3 whitespace-pre-line break-words text-sm leading-6">{item.body}</p>
        ) : null}
        <div className="mt-4 flex flex-wrap gap-2">
          {safeInternalPath(item.link) ? (
            <Button asChild variant="outline" size="sm">
              <Link to={safeInternalPath(item.link)!}>{t('extras.savedOpen')}</Link>
            </Button>
          ) : null}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="text-destructive"
            disabled={toggle.isPending}
            onClick={remove}
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            {t('extras.unsave')}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

export default function SavedPage() {
  const { t } = useTranslation();
  usePageTitle(t('extras.savedTitle'));
  const savedQuery = useSavedItems();
  const items = savedQuery.data ?? [];

  return (
    <>
      <PageHeader title={t('extras.savedTitle')} description={t('extras.savedSubtitle')} />
      {savedQuery.error ? (
        <ErrorState error={savedQuery.error} onRetry={() => savedQuery.refetch()} />
      ) : savedQuery.isPending ? (
        <ListSkeleton />
      ) : items.length === 0 ? (
        <EmptyState
          icon={Bookmark}
          title={t('extras.savedEmptyTitle')}
          description={t('extras.savedEmptyBody')}
          action={
            <Button asChild variant="outline">
              <Link to="/app/community">{t('nav.community')}</Link>
            </Button>
          }
        />
      ) : (
        <div className="space-y-4">
          {items.map((item) => (
            <SavedCard key={item.id} item={item} />
          ))}
        </div>
      )}
    </>
  );
}
