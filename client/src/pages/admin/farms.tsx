import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Download, Sprout } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { PageHeader, EmptyState, ErrorState, ListSkeleton } from '@/components/common/States';
import { DistrictSelect } from '@/components/common/SearchableSelect';
import { useAdminFarms } from '@/api/hooks';
import { usePageTitle } from '@/hooks/usePageTitle';
import { formatDateTime, formatNumber } from '@/lib/utils';
import { AdminPager } from './pager';
import { api } from '@/api/endpoints';
import { useToast } from '@/providers/ToastProvider';

export default function AdminFarmsPage() {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [district, setDistrict] = useState('');
  usePageTitle(t('admin.farmsTitle'));

  const farmsQuery = useAdminFarms(page, 20, {
    search: search.trim() || undefined,
    district: district.trim() || undefined,
  });
  const farms = farmsQuery.data?.data ?? [];
  const pagination = farmsQuery.data?.pagination;

  return (
    <>
      <PageHeader
        title={t('admin.farmsTitle')}
        description={t('admin.farmsSubtitle')}
        actions={
          <>
            <Button
              variant="outline"
              onClick={() =>
                api.admin
                  .exportFarmsCsv()
                  .catch(() => toast({ description: t('extras.adminExportError'), variant: 'warning' }))
              }
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              {t('extras.adminExportFarmsCsv')}
            </Button>
            <Button variant="outline" asChild>
              <Link to="/admin">{t('nav.admin')}</Link>
            </Button>
          </>
        }
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:max-w-2xl">
        <div>
          <Label htmlFor="farm-search">{t('admin.searchFarmerLabel')}</Label>
          <Input
            id="farm-search"
            className="mt-1.5"
            value={search}
            placeholder={t('admin.searchFarmerPlaceholder')}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
          />
        </div>
        <div>
          <Label htmlFor="farm-district">{t('admin.districtFilterLabel')}</Label>
          <DistrictSelect
            id="farm-district"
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

      {farmsQuery.error ? (
        <ErrorState error={farmsQuery.error} onRetry={() => farmsQuery.refetch()} />
      ) : farmsQuery.isPending ? (
        <ListSkeleton />
      ) : farms.length === 0 ? (
        <EmptyState
          icon={Sprout}
          title={t('admin.farmsEmptyTitle')}
          description={t('admin.farmsEmptyBody')}
        />
      ) : (
        <Card>
          <CardContent className="pt-5">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('common.farm')}</TableHead>
                  <TableHead>{t('admin.ownerColumn')}</TableHead>
                  <TableHead>{t('admin.districtColumn')}</TableHead>
                  <TableHead>{t('common.crop')}</TableHead>
                  <TableHead>{t('admin.cropsCountColumn')}</TableHead>
                  <TableHead>{t('admin.sizeColumn')}</TableHead>
                  <TableHead>{t('admin.officerColumn')}</TableHead>
                  <TableHead>{t('admin.joinedColumn')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {farms.map((farm) => (
                  <TableRow key={farm.id}>
                    <TableCell className="font-semibold">
                      <Link
                        to={`/admin/farms/${farm.id}`}
                        className="underline-offset-4 hover:underline"
                      >
                        {farm.name}
                      </Link>
                    </TableCell>
                    <TableCell className="text-xs">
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
                      {farm.ownerPhone ? (
                        <span className="block text-muted-foreground">{farm.ownerPhone}</span>
                      ) : null}
                    </TableCell>
                    <TableCell className="text-xs">
                      {farm.district}
                      <span className="block text-muted-foreground">{farm.upazila}</span>
                    </TableCell>
                    <TableCell className="text-xs">{farm.crop.name}</TableCell>
                    <TableCell className="text-xs">
                      {formatNumber(farm.crops?.length ?? 0, i18n.language)}
                    </TableCell>
                    <TableCell className="text-xs">
                      {farm.sizeInDecimal != null
                        ? formatNumber(farm.sizeInDecimal, i18n.language)
                        : '—'}
                    </TableCell>
                    <TableCell className="text-xs">{farm.assignedOfficer?.name ?? '—'}</TableCell>
                    <TableCell className="text-xs">
                      {formatDateTime(farm.createdAt, i18n.language)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <AdminPager pagination={pagination} page={page} onPageChange={setPage} />
          </CardContent>
        </Card>
      )}
    </>
  );
}
