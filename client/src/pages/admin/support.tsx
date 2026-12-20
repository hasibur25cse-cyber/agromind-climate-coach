import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { KeyRound, LifeBuoy, Save } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input, Select } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PageHeader, EmptyState, ErrorState, ListSkeleton } from '@/components/common/States';
import { api } from '@/api/endpoints';
import { useAdminSupportReports, queryKeys } from '@/api/hooks';
import { useToast } from '@/providers/ToastProvider';
import { usePageTitle } from '@/hooks/usePageTitle';
import { getApiErrorMessage } from '@/lib/errors';
import { formatDateTime } from '@/lib/utils';
import type { AdminSupportReport, SupportReportStatus } from '@/api/types';
import { AdminPager } from './pager';

const STATUS_OPTIONS: SupportReportStatus[] = ['open', 'in_progress', 'resolved'];

const STATUS_LABEL_KEYS: Record<SupportReportStatus, string> = {
  open: 'admin.supportStatusOpen',
  in_progress: 'admin.supportStatusInProgress',
  resolved: 'admin.supportStatusResolved',
};

const CATEGORY_LABEL_KEYS: Record<AdminSupportReport['category'], string> = {
  app: 'help.report.categoryApp',
  advice: 'help.report.categoryAdvice',
  weather: 'help.report.categoryWeather',
  other: 'help.report.categoryOther',
  password_reset: 'help.report.categoryPasswordReset',
};

function statusVariant(status: SupportReportStatus): 'warning' | 'secondary' | 'success' {
  if (status === 'open') return 'warning';
  if (status === 'in_progress') return 'secondary';
  return 'success';
}

function SupportReportRow({ report }: { report: AdminSupportReport }) {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<SupportReportStatus>(report.status);
  const [note, setNote] = useState(report.adminNote ?? '');
  const dirty = status !== report.status || note !== (report.adminNote ?? '');
  // Password-reset tickets: confirm first, then the temporary password is
  // held only in this row's state and shown once (never stored/refetched).
  const [confirmingReset, setConfirmingReset] = useState(false);
  const [temporaryPassword, setTemporaryPassword] = useState<string | null>(null);

  const resetPassword = useMutation({
    mutationFn: () => api.admin.resetUserPassword(report.user!.id),
    onSuccess: (data) => {
      setTemporaryPassword(data.temporaryPassword);
      setConfirmingReset(false);
      queryClient.invalidateQueries({ queryKey: ['admin', 'users'] });
      queryClient.invalidateQueries({ queryKey: ['admin', 'audit-log'] });
    },
    onError: (error) => toast({ description: getApiErrorMessage(error, t), variant: 'warning' }),
  });

  const updateReport = useMutation({
    mutationFn: () =>
      api.admin.updateSupportReport(report.id, {
        status,
        adminNote: note.trim() ? note.trim() : undefined,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'support'] });
      queryClient.invalidateQueries({ queryKey: queryKeys.adminStats });
      queryClient.invalidateQueries({ queryKey: ['admin', 'audit-log'] });
      toast({ description: t('admin.supportUpdateSuccess'), variant: 'success' });
    },
    onError: (error) => toast({ description: getApiErrorMessage(error, t), variant: 'warning' }),
  });

  return (
    <Card>
      <CardContent className="pt-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="flex flex-wrap items-center gap-2 text-sm font-semibold">
              {report.user?.name ?? '—'}
              {report.user?.role ? (
                <Badge variant="outline">{t(`roles.${report.user.role}`)}</Badge>
              ) : null}
              <Badge variant="secondary">{t(CATEGORY_LABEL_KEYS[report.category])}</Badge>
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {report.email ?? report.user?.email ?? ''}
              {report.email ?? report.user?.email ? ' · ' : ''}
              {formatDateTime(report.createdAt, i18n.language)}
              {report.handledAt
                ? ` · ${formatDateTime(report.handledAt, i18n.language)}`
                : ''}
            </p>
          </div>
          <Badge variant={statusVariant(report.status)}>
            {t(STATUS_LABEL_KEYS[report.status])}
          </Badge>
        </div>

        <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-6">{report.message}</p>

        {report.category === 'password_reset' && report.user ? (
          <div className="mt-3 rounded-lg border border-border bg-muted/40 p-3">
            {temporaryPassword ? (
              <div className="space-y-1 text-sm">
                <p className="font-semibold">
                  {t('admin.temporaryPasswordTitle')} —{' '}
                  {t('admin.temporaryPasswordFor', { name: report.user.name })}
                </p>
                <p className="break-all font-mono text-base font-bold">{temporaryPassword}</p>
                <p className="text-xs text-muted-foreground">
                  {t('admin.temporaryPasswordWarning')}
                </p>
              </div>
            ) : confirmingReset ? (
              <div className="space-y-2">
                <p className="text-sm leading-6">
                  {t('admin.resetPasswordBody', {
                    name: report.user.name,
                    email: report.email ?? report.user.email ?? '',
                  })}
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    onClick={() => resetPassword.mutate()}
                    loading={resetPassword.isPending}
                    loadingLabel={t('common.loading')}
                  >
                    <KeyRound className="h-4 w-4" aria-hidden="true" />
                    {t('admin.resetPasswordConfirm')}
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => setConfirmingReset(false)}>
                    {t('common.cancel')}
                  </Button>
                </div>
              </div>
            ) : (
              <Button size="sm" variant="outline" onClick={() => setConfirmingReset(true)}>
                <KeyRound className="h-4 w-4" aria-hidden="true" />
                {t('admin.resetPassword')}
              </Button>
            )}
          </div>
        ) : null}

        <div className="mt-4 grid gap-3 sm:grid-cols-[12rem_1fr_auto] sm:items-end">
          <div>
            <Label htmlFor={`support-status-${report.id}`}>{t('common.status')}</Label>
            <Select
              id={`support-status-${report.id}`}
              className="mt-1.5"
              value={status}
              onChange={(event) => setStatus(event.target.value as SupportReportStatus)}
            >
              {STATUS_OPTIONS.map((option) => (
                <option key={option} value={option}>
                  {t(STATUS_LABEL_KEYS[option])}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor={`support-note-${report.id}`}>{t('admin.noteLabel')}</Label>
            <Input
              id={`support-note-${report.id}`}
              className="mt-1.5"
              value={note}
              maxLength={1000}
              onChange={(event) => setNote(event.target.value)}
            />
          </div>
          <Button
            onClick={() => updateReport.mutate()}
            disabled={!dirty}
            loading={updateReport.isPending}
          >
            <Save className="h-4 w-4" aria-hidden="true" />
            {t('common.save')}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

export default function AdminSupportPage() {
  const { t } = useTranslation();
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const [category, setCategory] = useState('');
  usePageTitle(t('admin.supportTitle'));

  const reportsQuery = useAdminSupportReports(page, 10, {
    status: status || undefined,
    category: category || undefined,
  });
  const reports = reportsQuery.data?.data ?? [];
  const pagination = reportsQuery.data?.pagination;

  return (
    <>
      <PageHeader
        title={t('admin.supportTitle')}
        description={t('admin.supportSubtitle')}
        actions={
          <Button variant="outline" asChild>
            <Link to="/admin">{t('nav.admin')}</Link>
          </Button>
        }
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:max-w-xl">
        <div>
          <Label htmlFor="support-filter">{t('common.status')}</Label>
          <Select
            id="support-filter"
            className="mt-1.5"
            value={status}
            onChange={(event) => {
              setStatus(event.target.value);
              setPage(1);
            }}
          >
            <option value="">{t('admin.supportAllStatuses')}</option>
            {STATUS_OPTIONS.map((option) => (
              <option key={option} value={option}>
                {t(STATUS_LABEL_KEYS[option])}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <Label htmlFor="support-category-filter">{t('help.report.category')}</Label>
          <Select
            id="support-category-filter"
            className="mt-1.5"
            value={category}
            onChange={(event) => {
              setCategory(event.target.value);
              setPage(1);
            }}
          >
            <option value="">{t('common.all')}</option>
            {(Object.keys(CATEGORY_LABEL_KEYS) as AdminSupportReport['category'][]).map(
              (option) => (
                <option key={option} value={option}>
                  {t(CATEGORY_LABEL_KEYS[option])}
                </option>
              ),
            )}
          </Select>
        </div>
      </div>

      {reportsQuery.error ? (
        <ErrorState error={reportsQuery.error} onRetry={() => reportsQuery.refetch()} />
      ) : reportsQuery.isPending ? (
        <ListSkeleton />
      ) : reports.length === 0 ? (
        <EmptyState
          icon={LifeBuoy}
          title={t('admin.supportEmptyTitle')}
          description={t('admin.supportEmptyBody')}
        />
      ) : (
        <>
          <div className="space-y-4">
            {reports.map((report) => (
              <SupportReportRow key={report.id} report={report} />
            ))}
          </div>
          <AdminPager pagination={pagination} page={page} onPageChange={setPage} />
        </>
      )}
    </>
  );
}
