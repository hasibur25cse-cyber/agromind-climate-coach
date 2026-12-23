import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, LifeBuoy, MessageSquareText, Sprout, UserRound } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { PageHeader, EmptyState, ErrorState , ListSkeleton } from '@/components/common/States';
import { StatCard } from '@/components/common/StatCard';
import { useAdminUserOverview } from '@/api/hooks';
import { usePageTitle } from '@/hooks/usePageTitle';
import { formatDateTime, formatNumber, formatPhone } from '@/lib/utils';

export default function AdminUserOverviewPage() {
  const { t, i18n } = useTranslation();
  const { userId } = useParams<{ userId: string }>();
  const overviewQuery = useAdminUserOverview(userId ?? '');
  usePageTitle(t('admin.overviewTitle'));

  const data = overviewQuery.data;
  const user = data?.user;

  return (
    <>
      <PageHeader
        title={user?.name ?? t('admin.overviewTitle')}
        description={t('admin.overviewSubtitle')}
        actions={
          <Button variant="outline" asChild>
            <Link to="/admin/users">
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              {t('admin.dashboard.usersPageTitle')}
            </Link>
          </Button>
        }
      />

      {overviewQuery.error ? (
        <ErrorState error={overviewQuery.error} onRetry={() => overviewQuery.refetch()} />
      ) : overviewQuery.isPending || !data || !user ? (
        <ListSkeleton rows={4} />
      ) : (
        <>
          <Card className="mb-5">
            <CardContent className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-5 text-sm">
              <span className="flex items-center gap-2">
                <UserRound className="h-4 w-4" aria-hidden="true" />
                <Badge variant="outline">{t(`roles.${user.role}`)}</Badge>
                {user.role === 'officer' ? (
                  user.officerApproved ? (
                    <Badge variant="success">{t('admin.approvedOfficer')}</Badge>
                  ) : (
                    <Badge variant="warning">{t('admin.pendingOfficer')}</Badge>
                  )
                ) : null}
              </span>
              <span>{user.email}</span>
              <span>
                {t('common.phone')}: {user.phone ? formatPhone(user.phone) : '—'}
              </span>
              <span>
                {t('common.district')}: {user.district ?? '—'}
              </span>
              <span className="text-muted-foreground">
                {t('admin.joinedColumn')}: {formatDateTime(user.createdAt, i18n.language)}
              </span>
            </CardContent>
          </Card>

          <section className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              icon={Sprout}
              tone="success"
              label={t('admin.countsFarms')}
              value={formatNumber(data.counts.farms, i18n.language)}
            />
            <StatCard
              icon={MessageSquareText}
              tone="accent"
              label={t('admin.countsAdvice')}
              value={formatNumber(data.counts.advice, i18n.language)}
            />
            <StatCard
              icon={MessageSquareText}
              tone="primary"
              label={t('admin.countsMessages')}
              value={formatNumber(data.counts.messages, i18n.language)}
            />
            <StatCard
              icon={LifeBuoy}
              tone="warning"
              label={t('admin.countsSupport')}
              value={formatNumber(data.counts.supportReports, i18n.language)}
            />
          </section>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">{t('admin.farmsOwnedTitle')}</CardTitle>
            </CardHeader>
            <CardContent className="pt-0">
              {data.farms.length === 0 ? (
                <EmptyState
                  icon={Sprout}
                  title={t('admin.farmsEmptyTitle')}
                  description={t('admin.farmsEmptyBody')}
                />
              ) : (
                <ul className="divide-y divide-border">
                  {data.farms.map((farm) => (
                    <li key={farm.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                      <div>
                        <Link
                          to={`/admin/farms/${farm.id}`}
                          className="font-semibold underline-offset-4 hover:underline"
                        >
                          {farm.name}
                        </Link>
                        <p className="text-xs text-muted-foreground">
                          {farm.district} · {farm.upazila} · {farm.crop.name}
                          {' · '}
                          {formatNumber(farm.crops?.length ?? 0, i18n.language)} {t('admin.cropsCountColumn')}
                        </p>
                      </div>
                      <span className="text-xs text-muted-foreground">
                        {formatDateTime(farm.createdAt, i18n.language)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </>
  );
}
