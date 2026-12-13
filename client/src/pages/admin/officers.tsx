import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, ShieldOff, UserCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { PageHeader, EmptyState, ErrorState, ListSkeleton } from '@/components/common/States';
import { api } from '@/api/endpoints';
import { applyOfficerApprovalToCache, useAdminStats, useAdminUsers, queryKeys } from '@/api/hooks';
import { useToast } from '@/providers/ToastProvider';
import { usePageTitle } from '@/hooks/usePageTitle';
import { getApiErrorMessage } from '@/lib/errors';
import { formatDateTime } from '@/lib/utils';
import { AdminPager } from './pager';

export default function AdminOfficersPage() {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  usePageTitle(t('admin.officersTitle'));

  const officersQuery = useAdminUsers(page, 20, 'officer');
  const statsQuery = useAdminStats();

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['admin', 'users'] });
    queryClient.invalidateQueries({ queryKey: queryKeys.adminStats });
    queryClient.invalidateQueries({ queryKey: ['admin', 'audit-log'] });
  };

  const approveOfficer = useMutation({
    mutationFn: (id: string) => api.admin.approveOfficer(id),
    onSuccess: (_data, id) => {
      applyOfficerApprovalToCache(queryClient, id, true);
      invalidate();
      toast({ description: t('admin.approveSuccess'), variant: 'success' });
    },
    onError: (error) => toast({ description: getApiErrorMessage(error, t), variant: 'warning' }),
  });

  const revokeOfficer = useMutation({
    mutationFn: (id: string) => api.admin.revokeOfficer(id),
    onSuccess: (_data, id) => {
      applyOfficerApprovalToCache(queryClient, id, false);
      invalidate();
      toast({ description: t('admin.revokeSuccess'), variant: 'success' });
    },
    onError: (error) => toast({ description: getApiErrorMessage(error, t), variant: 'warning' }),
  });

  const pagination = officersQuery.data?.pagination;
  // Pending approvals first so the queue is worked top-down.
  const officers = useMemo(() => {
    const rows = [...(officersQuery.data?.data ?? [])];
    rows.sort((a, b) => Number(a.officerApproved ?? false) - Number(b.officerApproved ?? false));
    return rows;
  }, [officersQuery.data]);
  const officerTotal = statsQuery.data?.users.officers ?? pagination?.total ?? 0;

  return (
    <>
      <PageHeader
        title={t('admin.officersTitle')}
        description={t('admin.officersSubtitle')}
        actions={
          <Button variant="outline" asChild>
            <Link to="/admin">{t('nav.admin')}</Link>
          </Button>
        }
      />

      <p className="mb-4 text-sm text-muted-foreground">
        {t('admin.officerCountHint', { count: officerTotal })}
        {statsQuery.data && statsQuery.data.users.pendingOfficers > 0
          ? ` · ${t('admin.dashboard.officersNeedApproval', {
              count: statsQuery.data.users.pendingOfficers,
            })}`
          : ''}
      </p>

      {officersQuery.error ? (
        <ErrorState error={officersQuery.error} onRetry={() => officersQuery.refetch()} />
      ) : officersQuery.isPending ? (
        <ListSkeleton />
      ) : officers.length === 0 ? (
        <EmptyState
          icon={UserCheck}
          title={t('admin.officersEmptyTitle')}
          description={t('admin.officersEmptyBody')}
        />
      ) : (
        <Card>
          <CardContent className="pt-5">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('common.name')}</TableHead>
                  <TableHead>{t('admin.emailColumn')}</TableHead>
                  <TableHead>{t('admin.districtColumn')}</TableHead>
                  <TableHead>{t('admin.joinedColumn')}</TableHead>
                  <TableHead>{t('admin.statusColumn')}</TableHead>
                  <TableHead className="text-end">{t('admin.actionsColumn')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {officers.map((officer) => (
                  <TableRow key={officer.id}>
                    <TableCell className="font-semibold">
                      <Link
                        to={`/admin/users/${officer.id}/overview`}
                        className="underline-offset-4 hover:underline"
                      >
                        {officer.name}
                      </Link>
                    </TableCell>
                    <TableCell className="break-all text-xs">{officer.email}</TableCell>
                    <TableCell className="text-xs">{officer.district ?? '—'}</TableCell>
                    <TableCell className="text-xs">
                      {formatDateTime(officer.createdAt, i18n.language)}
                    </TableCell>
                    <TableCell>
                      {officer.officerApproved ? (
                        <Badge variant="success">{t('admin.approvedOfficer')}</Badge>
                      ) : (
                        <Badge variant="warning">{t('admin.pendingOfficer')}</Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-end">
                      {officer.officerApproved ? (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => revokeOfficer.mutate(officer.id)}
                          loading={revokeOfficer.isPending && revokeOfficer.variables === officer.id}
                        >
                          <ShieldOff className="h-3.5 w-3.5" aria-hidden="true" />
                          {t('admin.revokeOfficer')}
                        </Button>
                      ) : (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => approveOfficer.mutate(officer.id)}
                          loading={approveOfficer.isPending && approveOfficer.variables === officer.id}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          {t('admin.approveOfficer')}
                        </Button>
                      )}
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
