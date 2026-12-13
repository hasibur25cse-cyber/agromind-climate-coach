import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { MessageSquareText } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Select } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PageHeader, EmptyState, ErrorState, ListSkeleton } from '@/components/common/States';
import { DistrictSelect } from '@/components/common/SearchableSelect';
import { useAdminAdvice } from '@/api/hooks';
import { usePageTitle } from '@/hooks/usePageTitle';
import { formatDateTime } from '@/lib/utils';
import { AdminPager } from './pager';

function riskBadgeVariant(level: string): 'danger' | 'warning' | 'success' | 'outline' {
  if (level === 'high') return 'danger';
  if (level === 'moderate') return 'warning';
  if (level === 'low') return 'success';
  return 'outline';
}

export default function AdminAdvicePage() {
  const { t, i18n } = useTranslation();
  const [page, setPage] = useState(1);
  const [escalatedOnly, setEscalatedOnly] = useState(false);
  const [district, setDistrict] = useState('');
  usePageTitle(t('admin.adviceTitle'));

  const adviceQuery = useAdminAdvice(page, 10, {
    escalatedOnly,
    district: district.trim() || undefined,
  });
  const records = adviceQuery.data?.data ?? [];
  const pagination = adviceQuery.data?.pagination;

  return (
    <>
      <PageHeader
        title={t('admin.adviceTitle')}
        description={t('admin.adviceSubtitle')}
        actions={
          <Button variant="outline" asChild>
            <Link to="/admin">{t('nav.admin')}</Link>
          </Button>
        }
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:max-w-2xl">
        <div>
          <Label htmlFor="advice-filter">{t('admin.escalatedOnly')}</Label>
          <Select
            id="advice-filter"
            className="mt-1.5"
            value={escalatedOnly ? 'escalated' : 'all'}
            onChange={(event) => {
              setEscalatedOnly(event.target.value === 'escalated');
              setPage(1);
            }}
          >
            <option value="all">{t('common.all')}</option>
            <option value="escalated">{t('admin.escalatedOnly')}</option>
          </Select>
        </div>
        <div>
          <Label htmlFor="advice-district">{t('admin.districtFilterLabel')}</Label>
          <DistrictSelect
            id="advice-district"
            className="mt-1.5"
            value={district}
            allowAll
            placeholder={t('admin.districtFilterPlaceholder')}
            onChange={(next) => {
              setDistrict(next);
              setPage(1);
            }}
          />
        </div>
      </div>

      {adviceQuery.error ? (
        <ErrorState error={adviceQuery.error} onRetry={() => adviceQuery.refetch()} />
      ) : adviceQuery.isPending ? (
        <ListSkeleton />
      ) : records.length === 0 ? (
        <EmptyState
          icon={MessageSquareText}
          title={t('admin.adviceEmptyTitle')}
          description={t('admin.adviceEmptyBody')}
        />
      ) : (
        <>
          <div className="space-y-4">
            {records.map((record) => (
              <Card key={record.id}>
                <CardHeader>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <CardTitle className="text-base">
                        {record.farm ? (
                          <Link
                            to={`/admin/farms/${record.farm.id}`}
                            className="underline-offset-4 hover:underline"
                          >
                            {record.farm.name}
                          </Link>
                        ) : (
                          '—'
                        )}
                      </CardTitle>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {record.farm?.owner?.name ?? record.farm?.ownerName ?? '—'}
                        {record.farm ? ` · ${record.farm.district}, ${record.farm.upazila}` : ''}
                        {' · '}
                        {formatDateTime(record.createdAt, i18n.language)}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {record.riskSnapshot ? (
                        <Badge variant={riskBadgeVariant(record.riskSnapshot.level)}>
                          {t(`riskType.${record.riskSnapshot.riskType}`)} ·{' '}
                          {t(`riskLevel.${record.riskSnapshot.level}`)}
                        </Badge>
                      ) : null}
                      <Badge variant="outline">
                        {t('common.confidence')}: {record.confidence}
                      </Badge>
                      {record.escalatedToOfficer ? (
                        <Badge variant="warning">{t('admin.escalatedBadge')}</Badge>
                      ) : null}
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="pt-0">
                  <p className="text-xs font-semibold text-muted-foreground">{t('admin.actionsLabel')}</p>
                  <ul className="mt-1 list-disc space-y-1 ps-5 text-sm">
                    {record.actions.map((action, index) => (
                      <li key={index}>{action.text}</li>
                    ))}
                  </ul>
                  <p className="mt-3 text-xs font-semibold text-muted-foreground">{t('admin.whyLabel')}</p>
                  <p className="mt-1 text-sm leading-6 text-muted-foreground">{record.whyThisAdvice}</p>
                </CardContent>
              </Card>
            ))}
          </div>
          <AdminPager pagination={pagination} page={page} onPageChange={setPage} />
        </>
      )}
    </>
  );
}
