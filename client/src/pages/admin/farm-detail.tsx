import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, ClipboardList, MessageSquareText, Sprout } from 'lucide-react';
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
import { PageHeader, EmptyState, ErrorState , ListSkeleton } from '@/components/common/States';
import { useAdminFarm } from '@/api/hooks';
import { usePageTitle } from '@/hooks/usePageTitle';
import { formatDate, formatDateTime, formatNumber } from '@/lib/utils';
import { seasonLabel, soilTypeLabel, waterSourceLabel } from '@/lib/labels';

function riskBadgeVariant(level: string): 'danger' | 'warning' | 'success' | 'outline' {
  if (level === 'high') return 'danger';
  if (level === 'moderate') return 'warning';
  if (level === 'low') return 'success';
  return 'outline';
}

export default function AdminFarmDetailPage() {
  const { t, i18n } = useTranslation();
  const { farmId } = useParams<{ farmId: string }>();
  const farmQuery = useAdminFarm(farmId ?? '');
  usePageTitle(t('admin.farmsTitle'));

  const detail = farmQuery.data;
  const farm = detail?.farm;

  return (
    <>
      <PageHeader
        title={farm?.name ?? t('admin.farmsTitle')}
        description={t('admin.farmDetailSubtitle')}
        actions={
          <Button variant="outline" asChild>
            <Link to="/admin/farms">
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              {t('admin.farmsTitle')}
            </Link>
          </Button>
        }
      />

      {farmQuery.error ? (
        <ErrorState error={farmQuery.error} onRetry={() => farmQuery.refetch()} />
      ) : farmQuery.isPending || !detail || !farm ? (
        <ListSkeleton rows={4} />
      ) : (
        <div className="grid gap-5 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">{t('common.farm')}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 pt-0 text-sm">
              <p>
                <span className="font-semibold">{t('admin.ownerColumn')}: </span>
                {farm.owner ? (
                  <Link
                    to={`/admin/users/${farm.owner.id}/overview`}
                    className="underline-offset-4 hover:underline"
                  >
                    {farm.owner.name}
                  </Link>
                ) : (
                  (farm.ownerName ?? '—')
                )}
                {farm.ownerPhone ? <span className="text-muted-foreground"> · {farm.ownerPhone}</span> : null}
              </p>
              <p>
                <span className="font-semibold">{t('admin.officerColumn')}: </span>
                {farm.assignedOfficer?.name ?? '—'}
              </p>
              <p>
                <span className="font-semibold">{t('common.district')}: </span>
                {farm.district} · {farm.upazila}
              </p>
              <p>
                <span className="font-semibold">{t('admin.sizeColumn')}: </span>
                {farm.sizeInDecimal != null ? formatNumber(farm.sizeInDecimal, i18n.language) : '—'}
              </p>
              <p>
                <span className="font-semibold">{t('common.soil')}: </span>
                {soilTypeLabel(t, farm.soilType, '—')}
              </p>
              <p>
                <span className="font-semibold">{t('common.water')}: </span>
                {waterSourceLabel(t, farm.waterSource, '—')}
              </p>
              <p>
                <span className="font-semibold">{t('common.crop')}: </span>
                {farm.crop.name}
                {farm.crop.stage ? ` · ${t(`cropStage.${farm.crop.stage}`)}` : ''}
              </p>
              <p className="text-xs text-muted-foreground">
                {t('admin.joinedColumn')}: {formatDateTime(farm.createdAt, i18n.language)}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">{t('admin.latestRisksTitle')}</CardTitle>
            </CardHeader>
            <CardContent className="pt-0">
              {detail.latestRisks.length === 0 ? (
                <p className="text-sm text-muted-foreground">{t('common.dataUnavailable')}</p>
              ) : (
                <ul className="space-y-2">
                  {detail.latestRisks.map((risk) => (
                    <li key={risk.riskType} className="flex items-center justify-between gap-3 text-sm">
                      <span>{t(`riskType.${risk.riskType}`)}</span>
                      <span className="flex items-center gap-2">
                        <span className="text-xs text-muted-foreground">
                          {formatDateTime(risk.computedAt, i18n.language)}
                        </span>
                        <Badge variant={riskBadgeVariant(risk.level)}>
                          {t(`riskLevel.${risk.level}`)}
                        </Badge>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-4 flex items-center gap-2 text-sm">
                <MessageSquareText className="h-4 w-4" aria-hidden="true" />
                <Link to="/admin/advice" className="underline-offset-4 hover:underline">
                  {t('admin.adviceCountLabel', { count: detail.adviceCount })}
                </Link>
              </p>
            </CardContent>
          </Card>

          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle className="text-base">{t('admin.cropsCountColumn')}</CardTitle>
            </CardHeader>
            <CardContent className="pt-0">
              {(farm.crops?.length ?? 0) === 0 ? (
                <EmptyState icon={Sprout} title={t('common.noResults')} description={t('common.dataUnavailable')} />
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t('common.crop')}</TableHead>
                      <TableHead>{t('common.stage')}</TableHead>
                      <TableHead>{t('common.size')}</TableHead>
                      <TableHead>{t('common.plantingDate')}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(farm.crops ?? []).map((crop, index) => (
                      <TableRow key={crop.id ?? crop._id ?? index}>
                        <TableCell className="font-semibold">
                          {crop.name}
                          {crop.variety ? (
                            <span className="block text-xs font-normal text-muted-foreground">{crop.variety}</span>
                          ) : null}
                        </TableCell>
                        <TableCell className="text-xs">
                          {crop.stage ? t(`cropStage.${crop.stage}`) : '—'}
                        </TableCell>
                        <TableCell className="text-xs">
                          {crop.areaValue != null
                            ? `${formatNumber(crop.areaValue, i18n.language)} ${crop.areaUnit ?? ''}`
                            : '—'}
                        </TableCell>
                        <TableCell className="text-xs">
                          {crop.plantingDate ? formatDate(crop.plantingDate, i18n.language) : '—'}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
              {(farm.cropHistory?.length ?? 0) > 0 ? (
                <ul className="mt-4 space-y-1 text-xs text-muted-foreground">
                  {(farm.cropHistory ?? []).map((entry, index) => (
                    <li key={index}>
                      {entry.name} · {seasonLabel(t, entry.season)} {entry.year} · {formatDate(entry.harvestDate, i18n.language)}
                    </li>
                  ))}
                </ul>
              ) : null}
            </CardContent>
          </Card>

          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <ClipboardList className="h-4 w-4" aria-hidden="true" />
                {t('admin.careHistoryTitle')}
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-0">
              <p className="mb-3 text-sm text-muted-foreground">
                {t('admin.careTotal', { count: detail.careSummary.total })}
              </p>
              <div className="mb-4 flex flex-wrap gap-2">
                {Object.entries(detail.careSummary.byType).map(([type, count]) => (
                  <Badge key={type} variant="outline">
                    {t(`careType.${type}`)}: {formatNumber(count, i18n.language)}
                  </Badge>
                ))}
              </div>
              {detail.careSummary.recent.length === 0 ? (
                <p className="text-sm text-muted-foreground">{t('common.dataUnavailable')}</p>
              ) : (
                <ul className="divide-y divide-border">
                  {detail.careSummary.recent.map((entry) => (
                    <li key={entry.id} className="flex flex-wrap items-baseline justify-between gap-2 py-2 text-sm">
                      <span>
                        <span className="font-semibold">{entry.cropName}</span>
                        {' · '}
                        {t(`careType.${entry.type}`)}
                        {entry.note ? <span className="block text-xs text-muted-foreground">{entry.note}</span> : null}
                      </span>
                      <time className="text-xs text-muted-foreground">{formatDate(entry.date, i18n.language)}</time>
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
