import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Database } from 'lucide-react';
import { api } from '@/api/endpoints';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { formatNumber } from '@/lib/utils';

/**
 * Admin-only: re-embed every verified knowledge chunk with the current
 * embedding model. Needed after an embedding model retirement, when
 * stored vectors no longer match new query embeddings and semantic
 * retrieval degrades to keyword. Runs on the server in the background;
 * status polls while a run is in flight.
 */
export function VectorReingestCard() {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const statusQuery = useQuery({
    queryKey: ['admin', 'vector-reingest-status'],
    queryFn: () => api.admin.vectorReingestStatus(),
    refetchInterval: (query) =>
      query.state.data?.state === 'running' ? 3000 : false,
  });
  const startMutation = useMutation({
    mutationFn: () => api.admin.startVectorReingest(),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'vector-reingest-status'] });
    },
  });

  const status = statusQuery.data;
  const running = status?.state === 'running' || startMutation.isPending;
  const num = (value: number) => formatNumber(value, i18n.language);

  return (
    <Card className="mt-6">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Database className="h-4 w-4 text-primary" aria-hidden="true" />
          {t('admin.vectorReingest.title')}
        </CardTitle>
        <CardDescription>{t('admin.vectorReingest.note')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {statusQuery.isPending ? (
          <p className="text-muted-foreground">{t('common.loading')}</p>
        ) : statusQuery.isError || !status ? (
          <p className="text-muted-foreground">{t('admin.vectorReingest.loadError')}</p>
        ) : !status.configured ? (
          <p className="text-muted-foreground">{t('admin.vectorReingest.unconfigured')}</p>
        ) : (
          <>
            <p aria-live="polite">
              {status.state === 'running'
                ? t('admin.vectorReingest.running', {
                    embedded: num(status.embedded),
                    total: num(status.total),
                    skipped: num(status.skipped),
                  })
                : status.state === 'done' || status.state === 'partial'
                  ? t(status.state === 'partial' ? 'admin.vectorReingest.partial' : 'admin.vectorReingest.done', {
                      embedded: num(status.embedded),
                      total: num(status.total),
                      skipped: num(status.skipped),
                    })
                  : status.state === 'failed'
                    ? t('admin.vectorReingest.failed')
                    : t('admin.vectorReingest.idle')}
            </p>
            {startMutation.isError ? (
              <p className="text-destructive" role="alert">{t('admin.vectorReingest.loadError')}</p>
            ) : null}
            <Button
              type="button"
              disabled={running}
              onClick={() => startMutation.mutate()}
            >
              {running
                ? t('admin.vectorReingest.runningButton')
                : t('admin.vectorReingest.button')}
            </Button>
          </>
        )}
      </CardContent>
    </Card>
  );
}
