import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Eye, EyeOff, Flag, Trash2, UsersRound } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Select } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PageHeader, EmptyState, ErrorState, ListSkeleton } from '@/components/common/States';
import { api } from '@/api/endpoints';
import { useAdminCommunityPosts } from '@/api/hooks';
import { useToast } from '@/providers/ToastProvider';
import { usePageTitle } from '@/hooks/usePageTitle';
import { getApiErrorMessage } from '@/lib/errors';
import { formatDateTime, safeExternalUrl } from '@/lib/utils';
import type { AdminCommunityPost } from '@/api/types';
import { AdminPager } from './pager';

function CommunityPostCard({ post }: { post: AdminCommunityPost }) {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState(false);

  const dismissReports = useMutation({
    mutationFn: () => api.admin.dismissReports(post.id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'community'] });
      toast({ description: t('extras.adminDismissed'), variant: 'success' });
    },
    onError: (error) => toast({ description: getApiErrorMessage(error, t), variant: 'warning' }),
  });
  const hidePost = useMutation({
    mutationFn: (hidden: boolean) => api.admin.hideCommunityPost(post.id, hidden),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'community'] });
      toast({ description: t('extras.adminHideDone'), variant: 'success' });
    },
    onError: (error) => toast({ description: getApiErrorMessage(error, t), variant: 'warning' }),
  });

  const deletePost = useMutation({
    mutationFn: () => api.admin.deleteCommunityPost(post.id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'community'] });
      queryClient.invalidateQueries({ queryKey: ['admin', 'audit-log'] });
      toast({ description: t('admin.postDeleteSuccess'), variant: 'success' });
    },
    onError: (error) => toast({ description: getApiErrorMessage(error, t), variant: 'warning' }),
  });

  return (
    <Card>
      <CardContent className="pt-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="flex flex-wrap items-center gap-2 text-sm font-semibold">
              {post.author?.name ?? '—'}
              <Badge variant="outline">{t(`roles.${post.authorRole}`)}</Badge>
              <span className="text-xs font-normal text-muted-foreground">
                {post.district ?? post.authorDistrict ?? ''}
                {' · '}
                {formatDateTime(post.createdAt, i18n.language)}
              </span>
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {post.isDisasterReport ? (
              <Badge variant="danger">
                <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                {t('admin.disasterBadge')}
              </Badge>
            ) : null}
            <Badge variant="secondary">
              {post.section === 'officer-advice'
                ? t('admin.sectionOfficerAdvice')
                : t('admin.sectionGeneral')}
            </Badge>
            <Badge variant="outline">
              {post.scope === 'region' ? t('admin.scopeRegion') : t('admin.scopeAll')}
            </Badge>
            {(post.reportCount ?? 0) > 0 ? (
              <Badge variant="danger">
                <Flag className="h-3 w-3" aria-hidden="true" />
                {t('extras.adminReportCount', { count: post.reportCount })}
              </Badge>
            ) : null}
            {post.hidden ? <Badge variant="warning">{t('extras.adminHiddenBadge')}</Badge> : null}
          </div>
        </div>

        {post.text ? <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-6">{post.text}</p> : null}

        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
          {post.media ? (
            <span>
              {post.media.type === 'photo' ? t('admin.mediaPhoto') : t('admin.mediaVideo')}
              {safeExternalUrl(post.media.url) ? (
                <>
                  {' · '}
                  <a
                    href={safeExternalUrl(post.media.url) ?? undefined}
                    target="_blank"
                    rel="noreferrer"
                    className="underline underline-offset-4"
                  >
                    {post.media.url}
                  </a>
                </>
              ) : null}
            </span>
          ) : null}
          <span>
            {t('admin.commentsCount', { count: post.commentCount })}
          </span>
          {post.isDisasterReport ? (
            <span>
              {t('admin.incentiveLabel')}: {t(`admin.incentive_${post.incentiveStatus}`)}
            </span>
          ) : null}
        </div>

        {(post.reports ?? []).length > 0 ? (
          <div className="mt-3 rounded-xl border border-border/70 bg-muted/40 p-3">
            <p className="text-xs font-semibold">{t('extras.adminReportsTitle')}</p>
            <ul className="mt-2 space-y-1.5 text-xs leading-5 text-muted-foreground">
              {(post.reports ?? []).map((report) => (
                <li key={report.id} className="break-words">
                  <span className="font-semibold text-foreground">
                    {report.reporter?.name ?? '—'}
                  </span>{' '}
                  · {formatDateTime(report.createdAt, i18n.language)} ·{' '}
                  {t('extras.adminReportReason')}: {report.reason ?? t('extras.adminReportNoReason')}
                  {' · '}
                  {report.status}
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        <div className="mt-4 flex flex-wrap items-center gap-2">
          {(post.reportCount ?? 0) > 0 ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() => dismissReports.mutate()}
              loading={dismissReports.isPending}
            >
              {t('extras.adminDismissReports')}
            </Button>
          ) : null}
          <Button
            variant="outline"
            size="sm"
            onClick={() => hidePost.mutate(!post.hidden)}
            loading={hidePost.isPending}
          >
            {post.hidden ? (
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {post.hidden ? t('extras.adminUnhidePost') : t('extras.adminHidePost')}
          </Button>
          {confirming ? (
            <>
              <span className="text-sm font-semibold text-destructive">{t('admin.deletePostConfirm')}</span>
              <Button
                variant="danger"
                size="sm"
                onClick={() => deletePost.mutate()}
                loading={deletePost.isPending}
              >
                {t('common.delete')}
              </Button>
              <Button variant="outline" size="sm" onClick={() => setConfirming(false)}>
                {t('common.cancel')}
              </Button>
            </>
          ) : (
            <Button variant="outline" size="sm" onClick={() => setConfirming(true)}>
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              {t('admin.deletePost')}
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

export default function AdminCommunityPage() {
  const { t } = useTranslation();
  const [page, setPage] = useState(1);
  const [disasterOnly, setDisasterOnly] = useState(false);
  const [reportedOnly, setReportedOnly] = useState(false);
  usePageTitle(t('admin.communityTitle'));

  const postsQuery = useAdminCommunityPosts(page, 10, disasterOnly, reportedOnly);
  const posts = postsQuery.data?.data ?? [];
  const pagination = postsQuery.data?.pagination;

  return (
    <>
      <PageHeader
        title={t('admin.communityTitle')}
        description={t('admin.communitySubtitle')}
        actions={
          <Button variant="outline" asChild>
            <Link to="/admin">{t('nav.admin')}</Link>
          </Button>
        }
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:max-w-xl">
        <div>
          <Label htmlFor="community-filter">{t('admin.disasterOnly')}</Label>
          <Select
            id="community-filter"
            className="mt-1.5"
            value={disasterOnly ? 'disaster' : 'all'}
            onChange={(event) => {
              setDisasterOnly(event.target.value === 'disaster');
              setPage(1);
            }}
          >
            <option value="all">{t('common.all')}</option>
            <option value="disaster">{t('admin.disasterOnly')}</option>
          </Select>
        </div>
        <div>
          <Label htmlFor="community-reported-filter">{t('extras.adminReportedOnly')}</Label>
          <Select
            id="community-reported-filter"
            className="mt-1.5"
            value={reportedOnly ? 'reported' : 'all'}
            onChange={(event) => {
              setReportedOnly(event.target.value === 'reported');
              setPage(1);
            }}
          >
            <option value="all">{t('common.all')}</option>
            <option value="reported">{t('extras.adminReportedOnly')}</option>
          </Select>
        </div>
      </div>

      {postsQuery.error ? (
        <ErrorState error={postsQuery.error} onRetry={() => postsQuery.refetch()} />
      ) : postsQuery.isPending ? (
        <ListSkeleton />
      ) : posts.length === 0 ? (
        <EmptyState
          icon={UsersRound}
          title={t('admin.communityEmptyTitle')}
          description={t('admin.communityEmptyBody')}
        />
      ) : (
        <>
          <div className="space-y-4">
            {posts.map((post) => (
              <CommunityPostCard key={post.id} post={post} />
            ))}
          </div>
          <AdminPager pagination={pagination} page={page} onPageChange={setPage} />
        </>
      )}
    </>
  );
}
