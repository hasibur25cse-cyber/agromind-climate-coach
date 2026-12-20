import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  KeyRound,
  ShieldOff,
  Users,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Alert } from '@/components/ui/alert';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Select } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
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
import { applyOfficerApprovalToCache, useAdminUsers, queryKeys } from '@/api/hooks';
import type { AdminUser } from '@/api/types';
import { useAuth } from '@/providers/AuthProvider';
import { useToast } from '@/providers/ToastProvider';
import { usePageTitle } from '@/hooks/usePageTitle';
import { getApiErrorMessage } from '@/lib/errors';
import { formatDateTime, formatNumber } from '@/lib/utils';

export default function AdminUsersPage() {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const { user: currentUser } = useAuth();
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [role, setRole] = useState('');
  const [resetTarget, setResetTarget] = useState<AdminUser | null>(null);
  // Held only while the dialog is open: shown once, never stored or re-fetched.
  const [temporaryPassword, setTemporaryPassword] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  usePageTitle(t('admin.dashboard.usersPageTitle'));

  const usersQuery = useAdminUsers(page, limit, role || undefined);

  const approveOfficer = useMutation({
    mutationFn: (id: string) => api.admin.approveOfficer(id),
    onSuccess: (_data, id) => {
      applyOfficerApprovalToCache(queryClient, id, true);
      queryClient.invalidateQueries({ queryKey: ['admin', 'users'] });
      queryClient.invalidateQueries({ queryKey: queryKeys.adminStats });
      queryClient.invalidateQueries({ queryKey: ['admin', 'audit-log'] });
      toast({ description: t('admin.approveSuccess'), variant: 'success' });
    },
    onError: (error) => toast({ description: getApiErrorMessage(error, t), variant: 'warning' }),
  });

  const revokeOfficer = useMutation({
    mutationFn: (id: string) => api.admin.revokeOfficer(id),
    onSuccess: (_data, id) => {
      applyOfficerApprovalToCache(queryClient, id, false);
      queryClient.invalidateQueries({ queryKey: ['admin', 'users'] });
      queryClient.invalidateQueries({ queryKey: queryKeys.adminStats });
      queryClient.invalidateQueries({ queryKey: ['admin', 'audit-log'] });
      toast({ description: t('admin.revokeSuccess'), variant: 'success' });
    },
    onError: (error) => toast({ description: getApiErrorMessage(error, t), variant: 'warning' }),
  });

  const changeRole = useMutation({
    mutationFn: ({ id, nextRole }: { id: string; nextRole: string }) =>
      api.admin.changeUserRole(id, nextRole),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'users'] });
      queryClient.invalidateQueries({ queryKey: queryKeys.adminStats });
      queryClient.invalidateQueries({ queryKey: ['admin', 'audit-log'] });
      toast({ description: t('admin.roleChangeSuccess'), variant: 'success' });
    },
    onError: (error) => toast({ description: getApiErrorMessage(error, t), variant: 'warning' }),
  });

  const resetPassword = useMutation({
    mutationFn: (id: string) => api.admin.resetUserPassword(id),
    onSuccess: (data) => {
      setTemporaryPassword(data.temporaryPassword);
      setCopied(false);
      setCopyFailed(false);
      queryClient.invalidateQueries({ queryKey: ['admin', 'users'] });
      queryClient.invalidateQueries({ queryKey: ['admin', 'audit-log'] });
    },
    onError: (error) => toast({ description: getApiErrorMessage(error, t), variant: 'warning' }),
  });

  const closeResetDialog = () => {
    setResetTarget(null);
    setTemporaryPassword(null);
    setCopied(false);
    setCopyFailed(false);
  };

  const copyTemporaryPassword = async () => {
    if (!temporaryPassword) return;
    try {
      await navigator.clipboard.writeText(temporaryPassword);
      setCopied(true);
      setCopyFailed(false);
    } catch {
      setCopied(false);
      setCopyFailed(true);
    }
  };

  const pagination = usersQuery.data?.pagination;
  const users = usersQuery.data?.data ?? [];

  return (
    <>
      <PageHeader
        title={t('admin.dashboard.usersPageTitle')}
        description={t('admin.dashboard.usersPageSubtitle')}
        actions={
          <>
            <Button
              variant="outline"
              onClick={() =>
                api.admin
                  .exportUsersCsv()
                  .catch(() => toast({ description: t('extras.adminExportError'), variant: 'warning' }))
              }
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              {t('extras.adminExportUsersCsv')}
            </Button>
            <Button variant="outline" asChild>
              <Link to="/admin">{t('nav.admin')}</Link>
            </Button>
          </>
        }
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:max-w-xl">
        <div>
          <Label htmlFor="user-role">{t('admin.roleFilter')}</Label>
          <Select
            id="user-role"
            className="mt-1.5"
            value={role}
            onChange={(event) => {
              setRole(event.target.value);
              setPage(1);
            }}
          >
            <option value="">{t('admin.allRoles')}</option>
            <option value="farmer">{t('roles.farmer')}</option>
            <option value="officer">{t('roles.officer')}</option>
            <option value="admin">{t('roles.admin')}</option>
          </Select>
        </div>
        <div>
          <Label htmlFor="user-page-size">{t('admin.dashboard.pageSize')}</Label>
          <Select
            id="user-page-size"
            className="mt-1.5"
            value={String(limit)}
            onChange={(event) => {
              setLimit(Number(event.target.value));
              setPage(1);
            }}
          >
            <option value="10">10</option>
            <option value="20">20</option>
            <option value="50">50</option>
          </Select>
        </div>
      </div>

      {usersQuery.error ? (
        <ErrorState error={usersQuery.error} onRetry={() => usersQuery.refetch()} />
      ) : usersQuery.isPending ? (
        <ListSkeleton />
      ) : users.length === 0 ? (
        <EmptyState icon={Users} title={t('admin.usersEmptyTitle')} description={t('admin.usersEmptyBody')} />
      ) : (
        <Card>
          <CardContent className="pt-5">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('common.name')}</TableHead>
                  <TableHead>{t('admin.emailColumn')}</TableHead>
                  <TableHead>{t('admin.roleColumn')}</TableHead>
                  <TableHead>{t('admin.districtColumn')}</TableHead>
                  <TableHead>{t('admin.joinedColumn')}</TableHead>
                  <TableHead className="text-end">{t('admin.actionsColumn')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {users.map((user) => (
                  <TableRow key={user.id}>
                    <TableCell className="font-semibold">
                      <Link
                        to={`/admin/users/${user.id}/overview`}
                        className="underline-offset-4 hover:underline"
                      >
                        {user.name}
                      </Link>
                    </TableCell>
                    <TableCell className="break-all text-xs">{user.email}</TableCell>
                    <TableCell>
                      <Badge variant="outline">{t(`roles.${user.role}`)}</Badge>
                    </TableCell>
                    <TableCell className="text-xs">{user.district ?? '—'}</TableCell>
                    <TableCell className="text-xs">{formatDateTime(user.createdAt, i18n.language)}</TableCell>
                    <TableCell className="text-end">
                      <div className="flex flex-col items-end gap-2">
                        {user.role === 'officer' ? (
                          user.officerApproved ? (
                            <span className="flex items-center gap-2">
                              <Badge variant="success">
                                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                                {t('admin.approvedOfficer')}
                              </Badge>
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => revokeOfficer.mutate(user.id)}
                                loading={revokeOfficer.isPending && revokeOfficer.variables === user.id}
                              >
                                <ShieldOff className="h-3.5 w-3.5" aria-hidden="true" />
                                {t('admin.revokeOfficer')}
                              </Button>
                            </span>
                          ) : (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => approveOfficer.mutate(user.id)}
                              loading={approveOfficer.isPending && approveOfficer.variables === user.id}
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                              {t('admin.approveOfficer')}
                            </Button>
                          )
                        ) : null}
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={user.id === currentUser?.id}
                          onClick={() => {
                            setTemporaryPassword(null);
                            setCopied(false);
                            setCopyFailed(false);
                            setResetTarget(user);
                          }}
                        >
                          <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                          {t('admin.resetPassword')}
                        </Button>
                        <span className="flex items-center gap-2">
                          <Label htmlFor={`role-${user.id}`} className="text-2xs text-muted-foreground">
                            {t('admin.changeRole')}
                          </Label>
                          <Select
                            id={`role-${user.id}`}
                            className="h-8 w-32 text-xs"
                            value={user.role}
                            disabled={changeRole.isPending && changeRole.variables?.id === user.id}
                            onChange={(event) =>
                              changeRole.mutate({ id: user.id, nextRole: event.target.value })
                            }
                          >
                            <option value="farmer">{t('roles.farmer')}</option>
                            <option value="officer">{t('roles.officer')}</option>
                            <option value="admin">{t('roles.admin')}</option>
                          </Select>
                        </span>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <p className="text-2xs text-muted-foreground">
                {t('admin.dashboard.pageOf', {
                  page: formatNumber(pagination?.page ?? 1, i18n.language),
                  total: formatNumber(pagination?.totalPages ?? 1, i18n.language),
                })}
                {' · '}
                {t('admin.dashboard.usersTotal', {
                  total: formatNumber(pagination?.total ?? 0, i18n.language),
                })}
              </p>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPage((current) => Math.max(1, current - 1))}
                  disabled={page <= 1}
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  {t('admin.dashboard.prev')}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPage((current) => current + 1)}
                  disabled={!pagination?.hasMore}
                >
                  {t('admin.dashboard.next')}
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      <Dialog
        open={resetTarget !== null}
        onOpenChange={(open) => {
          if (!open) closeResetDialog();
        }}
      >
        <DialogContent>
          {temporaryPassword === null ? (
            <>
              <DialogHeader>
                <DialogTitle>{t('admin.resetPasswordTitle')}</DialogTitle>
                <DialogDescription>
                  {resetTarget
                    ? t('admin.resetPasswordBody', { name: resetTarget.name, email: resetTarget.email })
                    : null}
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <DialogClose asChild>
                  <Button variant="outline">{t('common.cancel')}</Button>
                </DialogClose>
                <Button
                  variant="danger"
                  onClick={() => resetTarget && resetPassword.mutate(resetTarget.id)}
                  loading={resetPassword.isPending}
                  loadingLabel={t('common.saving')}
                  disabled={resetPassword.isPending}
                >
                  <KeyRound className="h-4 w-4" aria-hidden="true" />
                  {t('admin.resetPasswordConfirm')}
                </Button>
              </DialogFooter>
            </>
          ) : (
            <>
              <DialogHeader>
                <DialogTitle>{t('admin.temporaryPasswordTitle')}</DialogTitle>
                <DialogDescription>
                  {resetTarget ? t('admin.temporaryPasswordFor', { name: resetTarget.name }) : null}
                </DialogDescription>
              </DialogHeader>
              <div className="flex items-center gap-2">
                <code className="min-w-0 flex-1 select-all break-all rounded-lg border border-border bg-muted/50 px-3 py-2.5 font-mono text-base font-bold">
                  {temporaryPassword}
                </code>
                <Button variant="outline" onClick={() => void copyTemporaryPassword()}>
                  {copied ? (
                    <Check className="h-4 w-4 text-success" aria-hidden="true" />
                  ) : (
                    <Copy className="h-4 w-4" aria-hidden="true" />
                  )}
                  {copied ? t('common.copied') : t('common.copy')}
                </Button>
              </div>
              {copyFailed ? <Alert variant="warning">{t('admin.copyFailed')}</Alert> : null}
              <Alert variant="warning">{t('admin.temporaryPasswordWarning')}</Alert>
              <DialogFooter>
                <Button onClick={closeResetDialog}>{t('common.close')}</Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
