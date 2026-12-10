import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { CalendarClock, CircleDollarSign, ExternalLink, Store } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { PageHeader, ErrorState } from '@/components/common/States';
import { StatCard } from '@/components/common/StatCard';
import { useAdminMarketOverview } from '@/api/hooks';
import { usePageTitle } from '@/hooks/usePageTitle';
import { formatNumber } from '@/lib/utils';

export default function AdminMarketPage() {
  const { t, i18n } = useTranslation();
  usePageTitle(t('admin.marketTitle'));

  const overviewQuery = useAdminMarketOverview();
  const overview = overviewQuery.data;
  const lang = i18n.language === 'bn' ? 'bn' : 'en';

  return (
    <>
      <PageHeader
        title={t('admin.marketTitle')}
        description={t('admin.marketSubtitle')}
        actions={
          <Button variant="outline" asChild>
            <Link to="/admin">{t('nav.admin')}</Link>
          </Button>
        }
      />

      {overviewQuery.error ? (
        <ErrorState error={overviewQuery.error} onRetry={() => overviewQuery.refetch()} />
      ) : overviewQuery.isPending || !overview ? (
        <div className="h-64 animate-pulse rounded-xl bg-muted" aria-hidden="true" />
      ) : (
        <>
          <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              icon={Store}
              tone="primary"
              label={t('admin.marketItems')}
              value={formatNumber(overview.items, i18n.language)}
            />
            <StatCard
              icon={CircleDollarSign}
              tone="success"
              label={t('admin.marketPriced')}
              value={formatNumber(overview.pricedItems, i18n.language)}
            />
            <StatCard
              icon={CircleDollarSign}
              tone="warning"
              label={t('admin.marketUnpriced')}
              value={formatNumber(overview.unpricedItems, i18n.language)}
            />
            <StatCard
              icon={CalendarClock}
              tone="blue"
              label={t('admin.marketRetrieved')}
              value={overview.retrievedAt}
              hint={`${t('admin.marketPriceDates')}: ${overview.priceDates.earliest ?? '—'} → ${overview.priceDates.latest ?? '—'}`}
            />
          </section>

          <Card className="mt-6">
            <CardHeader>
              <CardTitle className="text-base">{t('admin.marketSources')}</CardTitle>
            </CardHeader>
            <CardContent className="pt-0">
              <p className="text-sm leading-6 text-muted-foreground">{overview.source}</p>
              <ul className="mt-3 space-y-1.5">
                {overview.sources.map((source) => (
                  <li key={source.url}>
                    <a
                      href={source.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 text-sm underline-offset-4 hover:underline"
                    >
                      {source.name}
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    </a>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>

          <Card className="mt-6">
            <CardContent className="pt-5">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t('common.crop')}</TableHead>
                    <TableHead>{t('common.status')}</TableHead>
                    <TableHead>{t('admin.marketPriced')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {overview.crops.map((crop) => (
                    <TableRow key={crop.key}>
                      <TableCell className="font-semibold">
                        {lang === 'bn' ? crop.nameBn : crop.nameEn}
                        <span className="block text-xs font-normal text-muted-foreground">
                          {lang === 'bn' ? crop.nameEn : crop.nameBn}
                        </span>
                      </TableCell>
                      <TableCell>
                        {crop.priced ? (
                          <Badge variant="success">{t('admin.pricedBadge')}</Badge>
                        ) : (
                          <Badge variant="outline">{t('admin.unpricedBadge')}</Badge>
                        )}
                      </TableCell>
                      <TableCell className="text-xs">
                        {t('admin.entriesCount', { count: crop.entries })}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </>
      )}
    </>
  );
}
