import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { MAX_PHOTO_BYTES } from '@agromind/shared';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { AccentDot } from '@/components/common/AccentTile';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  BadgeCheck,
  ExternalLink,
  ImagePlus,
  MapPin,
  Flag,
  MessageCircle,
  PenLine,
  Pin,
  Search,
  Send,
  Trash2,
  Users,
  UsersRound,
} from 'lucide-react';
import { PageHeader } from '@/components/common/States';
import { CollapsibleSection } from '@/components/common/CollapsibleSection';
import { DistrictSelect } from '@/components/common/SearchableSelect';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Textarea } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  useAddCommunityComment,
  useCommunityComments,
  useCoopGroups,
  useCreateCoopGroup,
  useJoinLeaveCoopGroup,
  useUpdateCoopGroupPlan,
  useCommunityPosts,
  useCreateCommunityPost,
  useDeleteCommunityPost,
  useSetIncentiveStatus,
  useTogglePinPost,
} from '@/api/hooks';
import type { CommunityAuthor, CommunityFeedScope, CommunityPost, CoopGroup, UserRole } from '@/api/types';
import { useAuth } from '@/providers/AuthProvider';
import { useToast } from '@/providers/ToastProvider';
import { usePageTitle } from '@/hooks/usePageTitle';
import { SaveButton } from '@/components/domain/SaveButton';
import { api } from '@/api/endpoints';
import { ApiError } from '@/lib/api';
import { formatNumber, safeExternalUrl, safeImageSrc } from '@/lib/utils';



function youtubeId(url: string): string | null {
  const match = /(?:youtube\.com\/(?:watch\?v=|shorts\/)|youtu\.be\/)([\w-]{6,})/.exec(url);
  return match ? match[1] : null;
}

function sameDistrict(a?: string | null, b?: string | null): boolean {
  if (!a || !b) return false;
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

function RoleBadge({ role }: { role: UserRole }) {
  const { t } = useTranslation();
  return (
    <Badge variant={role === 'officer' ? 'success' : role === 'admin' ? 'warning' : 'default'}>
      {t(`roles.${role}`)}
    </Badge>
  );
}

/**
 * Author badge: an APPROVED officer gets the verified-officer badge;
 * everyone else (including unapproved officer-role accounts) keeps the
 * plain role badge — never a verified mark.
 */
function AuthorBadge({ author }: { author?: CommunityAuthor | null }) {
  const { t } = useTranslation();
  if (!author) return null;
  if (author.role === 'officer' && author.officerApproved) {
    return (
      <Badge variant="success">
        <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
        {t('community.badge.verifiedOfficer')}
      </Badge>
    );
  }
  return <RoleBadge role={author.role} />;
}

function AuthorLine({ post }: { post: CommunityPost }) {
  const { t, i18n } = useTranslation();
  const author = post.author;
  const district = author?.district ?? post.authorDistrict;
  const time = new Date(post.createdAt).toLocaleString(i18n.language === 'en' ? 'en-GB' : 'bn-BD', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
  return (
    <div className="flex items-start gap-3">
      <span
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary-soft text-sm font-bold text-primary"
        aria-hidden="true"
      >
        {(author?.name ?? '?').charAt(0)}
      </span>
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-2 font-semibold leading-tight">
          <span className="truncate">{author?.name ?? '—'}</span>
          <AuthorBadge author={author} />
          {post.pinned ? (
            <Badge variant="accent">
              <Pin className="h-3.5 w-3.5" aria-hidden="true" />
              {t('community.post.pinned')}
            </Badge>
          ) : null}
        </p>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
          {district ? (
            <span className="inline-flex items-center gap-1">
              <MapPin className="h-3 w-3" aria-hidden="true" />
              {district}
            </span>
          ) : null}
          <span>{time}</span>
        </p>
      </div>
    </div>
  );
}

function IncentiveChip({ status }: { status: CommunityPost['incentiveStatus'] }) {
  const { t } = useTranslation();
  if (status === 'none') return null;
  const variant = status === 'arranged' ? 'success' : status === 'reviewing' ? 'accent' : 'warning';
  return <Badge variant={variant}>{`${t('community.incentive.label')}: ${t(`community.incentive.${status}`)}`}</Badge>;
}

function CommentsSection({ postId }: { postId: string }) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const commentsQuery = useCommunityComments(postId);
  const addMutation = useAddCommunityComment(postId);
  const [draft, setDraft] = useState('');
  const comments = commentsQuery.data ?? [];

  const handleSend = async (event: FormEvent) => {
    event.preventDefault();
    const text = draft.trim();
    if (!text || addMutation.isPending) return;
    try {
      await addMutation.mutateAsync(text);
      setDraft('');
    } catch {
      toast({ description: t('community.post.commentError'), variant: 'error' });
    }
  };

  return (
    <div className="mt-3 border-t border-border/70 pt-3">
      {commentsQuery.isPending ? (
        <p className="text-sm text-muted-foreground">{t('community.feed.loading')}</p>
      ) : commentsQuery.isError ? (
        <p className="text-sm text-destructive">{t('community.post.commentsLoadError')}</p>
      ) : comments.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('community.post.noComments')}</p>
      ) : (
        <div className="flex flex-col gap-3">
          {comments.map((comment) => (
            <div key={comment.id} className="flex items-start gap-2.5">
              <span
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-bold text-muted-foreground"
                aria-hidden="true"
              >
                {(comment.author?.name ?? '?').charAt(0)}
              </span>
              <div className="min-w-0 rounded-2xl bg-muted/60 px-3 py-2">
                <p className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                  <span>{comment.author?.name ?? '—'}</span>
                  <AuthorBadge author={comment.author} />
                </p>
                <p className="whitespace-pre-line break-words text-sm leading-relaxed">{comment.text}</p>
              </div>
            </div>
          ))}
        </div>
      )}

      <form onSubmit={handleSend} className="mt-3 flex gap-2">
        <Input
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder={t('community.post.commentPlaceholder')}
          aria-label={t('community.post.commentPlaceholder')}
          maxLength={1000}
          disabled={addMutation.isPending}
        />
        <Button
          type="submit"
          size="sm"
          disabled={!draft.trim() || addMutation.isPending}
          aria-label={t('community.post.commentSend')}
        >
          <Send className="h-4 w-4" aria-hidden="true" />
        </Button>
      </form>
    </div>
  );
}

function PostCard({ post }: { post: CommunityPost }) {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const { user } = useAuth();
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const incentiveMutation = useSetIncentiveStatus();
  const pinMutation = useTogglePinPost();
  const deleteMutation = useDeleteCommunityPost();
  const isOwnPost = Boolean(user?.id && post.author?.id === user.id);

  const videoId = post.media?.type === 'video' && post.media.url ? youtubeId(post.media.url) : null;
  const canPin = user?.role === 'admin' || (user?.role === 'officer' && Boolean(user.officerApproved));
  const canManageIncentive =
    user?.role === 'officer' &&
    post.isDisasterReport &&
    post.incentiveStatus !== 'arranged' &&
    sameDistrict(user.district, post.district);

  const handleIncentive = async (status: 'reviewing' | 'arranged') => {
    try {
      await incentiveMutation.mutateAsync({ postId: post.id, status });
    } catch {
      toast({ description: t('community.incentive.updateError'), variant: 'error' });
    }
  };

  const handleDelete = async () => {
    try {
      await deleteMutation.mutateAsync(post.id);
      toast({ description: t('community.post.deleted'), variant: 'success' });
    } catch {
      toast({ description: t('community.post.deleteError'), variant: 'error' });
    }
  };

  const [reported, setReported] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState('');
  const [reportBusy, setReportBusy] = useState(false);
  const handleReport = async () => {
    setReportBusy(true);
    try {
      await api.community.reportPost(post.id, reportReason.trim() || undefined);
      setReportOpen(false);
      setReported(true);
      toast({ description: t('extras.reportSent'), variant: 'success' });
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        setReported(true);
        toast({ description: t('extras.reportAlready'), variant: 'warning' });
      } else {
        toast({ description: t('extras.reportError'), variant: 'warning' });
      }
    } finally {
      setReportBusy(false);
    }
  };

  const handlePin = async () => {
    try {
      await pinMutation.mutateAsync(post.id);
    } catch {
      toast({ description: t('community.post.pinError'), variant: 'error' });
    }
  };

  return (
    <Card>
      <ConfirmDialog
        open={confirmDelete}
        title={t('community.post.deleteConfirm')}
        confirmLabel={t('common.delete')}
        busy={deleteMutation.isPending}
        onConfirm={() => void handleDelete()}
        onOpenChange={setConfirmDelete}
      />
      <CardContent className="flex flex-col gap-3 pt-5">
        <AuthorLine post={post} />

        {post.isDisasterReport ? (
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="danger">
              <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
              {t('community.post.disasterBadge')}
            </Badge>
            <IncentiveChip status={post.incentiveStatus} />
          </div>
        ) : null}

        {post.text ? <p className="whitespace-pre-line break-words text-sm leading-relaxed">{post.text}</p> : null}

        {post.media?.type === 'photo' && safeImageSrc(post.media.url ?? post.media.dataUrl) ? (
          <img
            src={safeImageSrc(post.media.url ?? post.media.dataUrl) ?? undefined}
            alt={t('alt.communityPhoto', { name: post.author?.name ?? '' })}
            className="max-h-96 w-full rounded-xl object-cover"
            loading="lazy"
            onError={(event) => {
              event.currentTarget.style.display = 'none';
            }}
          />
        ) : null}

        {post.media?.type === 'video' && post.media.url ? (
          videoId ? (
            <div className="aspect-video w-full overflow-hidden rounded-xl">
              <iframe
                src={`https://www.youtube.com/embed/${videoId}`}
                title={t('community.post.watchVideo')}
                className="h-full w-full"
                allow="accelerometer; encrypted-media; picture-in-picture"
                allowFullScreen
              />
            </div>
          ) : (
            <Button asChild variant="outline" size="sm" className="self-start">
              <a href={safeExternalUrl(post.media.url) ?? undefined} target="_blank" rel="noreferrer">
                {t('community.post.watchVideo')}
                <ExternalLink className="h-4 w-4" aria-hidden="true" />
              </a>
            </Button>
          )
        ) : null}

        {canManageIncentive ? (
          <div className="flex flex-wrap gap-2">
            {post.incentiveStatus === 'requested' ? (
              <Button
                size="sm"
                variant="outline"
                disabled={incentiveMutation.isPending}
                onClick={() => handleIncentive('reviewing')}
              >
                {t('community.incentive.startReview')}
              </Button>
            ) : null}
            <Button
              size="sm"
              disabled={incentiveMutation.isPending}
              onClick={() => handleIncentive('arranged')}
            >
              {t('community.incentive.markArranged')}
            </Button>
          </div>
        ) : null}

        <div>
          <div className="flex flex-wrap items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="-ms-2 text-muted-foreground"
              aria-expanded={commentsOpen}
              onClick={() => setCommentsOpen((open) => !open)}
            >
              <MessageCircle className="h-4 w-4" aria-hidden="true" />
              {t('community.post.commentCount', { value: formatNumber(post.commentCount, i18n.language) })}
            </Button>
            {isOwnPost ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="text-destructive"
                disabled={deleteMutation.isPending}
                onClick={() => setConfirmDelete(true)}
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                {t('community.post.delete')}
              </Button>
            ) : null}
            <SaveButton kind="post" refId={post.id} />
            {!isOwnPost ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="text-muted-foreground"
                disabled={reported}
                aria-expanded={reportOpen}
                onClick={() => setReportOpen((open) => !open)}
              >
                <Flag className="h-4 w-4" aria-hidden="true" />
                {t('extras.report')}
              </Button>
            ) : null}
            {canPin ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="text-muted-foreground"
                aria-pressed={post.pinned}
                disabled={pinMutation.isPending}
                onClick={handlePin}
              >
                <Pin className="h-4 w-4" aria-hidden="true" />
                {post.pinned ? t('community.post.unpin') : t('community.post.pin')}
              </Button>
            ) : null}
          </div>
          {reportOpen && !reported ? (
            <div className="mt-3 rounded-xl border border-border bg-muted/40 p-3">
              <label htmlFor={`report-reason-${post.id}`} className="text-xs font-semibold">
                {t('extras.reportReasonPrompt')}
              </label>
              <Textarea
                id={`report-reason-${post.id}`}
                value={reportReason}
                onChange={(event) => setReportReason(event.target.value)}
                maxLength={500}
                rows={2}
                className="mt-2"
              />
              <div className="mt-2 flex flex-wrap gap-2">
                <Button type="button" size="sm" disabled={reportBusy} onClick={() => void handleReport()}>
                  {t('extras.report')}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={reportBusy}
                  onClick={() => setReportOpen(false)}
                >
                  {t('common.cancel')}
                </Button>
              </div>
            </div>
          ) : null}
          {commentsOpen ? <CommentsSection postId={post.id} /> : null}
        </div>
      </CardContent>
    </Card>
  );
}

function Composer({ view }: { view: CommunityFeedScope }) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const { user } = useAuth();
  const createMutation = useCreateCommunityPost();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [text, setText] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);
  const [videoUrl, setVideoUrl] = useState('');
  const [disaster, setDisaster] = useState(false);

  if (view === 'advice' && user?.role !== 'officer') {
    return (
      <Card className="mb-5">
        <CardContent className="pt-5 text-sm text-muted-foreground">
          {t('community.composer.adviceOnly')}
        </CardContent>
      </Card>
    );
  }

  const handlePhoto = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (file.size > MAX_PHOTO_BYTES) {
      toast({ description: t('community.composer.photoTooLarge'), variant: 'error' });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setPhoto(typeof reader.result === 'string' ? reader.result : null);
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (createMutation.isPending) return;
    const media = photo
      ? { type: 'photo' as const, dataUrl: photo }
      : videoUrl.trim()
        ? { type: 'video' as const, url: videoUrl.trim() }
        : null;
    if (!text.trim() && !media) return;
    try {
      await createMutation.mutateAsync({
        text: text.trim(),
        section: view === 'advice' ? 'officer-advice' : 'general',
        scope: view === 'region' ? 'region' : 'all',
        isDisasterReport: view === 'region' ? disaster : false,
        media,
      });
      toast({ description: t('community.composer.success'), variant: 'success' });
      setText('');
      setPhoto(null);
      setVideoUrl('');
      setDisaster(false);
    } catch {
      toast({ description: t('community.composer.error'), variant: 'error' });
    }
  };

  return (
    <Card className="mb-5 border-s-4 border-s-tab-advice">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2.5 text-base">
          <span className="icon-tile h-8 w-8 bg-tab-advice-soft text-tab-advice ring-1 ring-tab-advice/20">
            <PenLine className="h-4 w-4" aria-hidden="true" />
          </span>
          {t('community.composer.title')}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="flex flex-col gap-3">
          <Textarea
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder={t('community.composer.placeholder')}
            aria-label={t('community.composer.placeholder')}
            maxLength={2000}
            rows={3}
          />

          {photo ? (
            <div className="relative">
              <img src={photo} alt={t('alt.photoPreview')} className="max-h-64 w-full rounded-xl object-cover" />
              <Button
                type="button"
                variant="danger"
                size="sm"
                className="absolute end-2 top-2"
                onClick={() => setPhoto(null)}
                aria-label={t('community.composer.removePhoto')}
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          ) : (
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <div className="flex-1 space-y-2">
                <Label htmlFor="community-video">{t('community.composer.videoLabel')}</Label>
                <Input
                  id="community-video"
                  value={videoUrl}
                  onChange={(event) => setVideoUrl(event.target.value)}
                  placeholder={t('community.composer.videoPlaceholder')}
                  maxLength={2048}
                  inputMode="url"
                />
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handlePhoto}
                aria-hidden="true"
                tabIndex={-1}
              />
              <Button
                type="button"
                variant="outline"
                disabled={Boolean(videoUrl.trim())}
                onClick={() => fileInputRef.current?.click()}
              >
                <ImagePlus className="h-4 w-4" aria-hidden="true" />
                {t('community.composer.addPhoto')}
              </Button>
            </div>
          )}

          {view === 'region' ? (
            <div className="flex items-start justify-between gap-3 rounded-xl bg-muted/60 px-3.5 py-3">
              <div>
                <Label htmlFor="community-disaster" className="font-semibold">
                  {t('community.composer.disaster')}
                </Label>
                <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                  {t('community.composer.disasterHint')}
                </p>
              </div>
              <Switch id="community-disaster" checked={disaster} onCheckedChange={setDisaster} />
            </div>
          ) : null}

          <Button
            type="submit"
            className="self-end"
            disabled={createMutation.isPending || (!text.trim() && !photo && !videoUrl.trim())}
          >
            <Send className="h-4 w-4" aria-hidden="true" />
            {t('community.composer.submit')}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

function Feed({ scope, emptyKey, query }: { scope: CommunityFeedScope; emptyKey: string; query: string }) {
  const { t } = useTranslation();
  const postsQuery = useCommunityPosts(scope, query);
  const posts = postsQuery.data ?? [];

  if (postsQuery.isPending) {
    return <p className="py-8 text-center text-sm text-muted-foreground">{t('community.feed.loading')}</p>;
  }
  if (postsQuery.isError) {
    return <p className="py-8 text-center text-sm text-destructive">{t('community.feed.loadError')}</p>;
  }
  if (posts.length === 0) {
    return (
      <p className="py-8 text-center text-sm text-muted-foreground">
        {t(query ? 'community.feed.emptySearch' : emptyKey)}
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      {posts.map((post) => (
        <PostCard key={post.id} post={post} />
      ))}
    </div>
  );
}

/**
 * Cooperative groups (Round 4 Track D point 9) — minimal section under the
 * feed tabs: create (name + district), join/leave, member count, and one
 * shared plan note editable by the creator. Collapsed by default (A2 rule).
 */
function CoopGroupCard({ group }: { group: CoopGroup }) {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const joinLeave = useJoinLeaveCoopGroup();
  const updatePlan = useUpdateCoopGroupPlan();
  const [planDraft, setPlanDraft] = useState<string | null>(null);

  const onJoinLeave = async () => {
    try {
      await joinLeave.mutateAsync({ groupId: group.id, join: !group.isMember });
    } catch {
      toast({ description: t('community.groups.actionError'), variant: 'error' });
    }
  };

  const onSavePlan = async () => {
    try {
      await updatePlan.mutateAsync({ groupId: group.id, planNote: (planDraft ?? '').trim() });
      setPlanDraft(null);
      toast({ description: t('community.groups.planSaved'), variant: 'success' });
    } catch {
      toast({ description: t('community.groups.actionError'), variant: 'error' });
    }
  };

  return (
    <Card>
      <CardContent className="space-y-3 pt-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="font-semibold leading-tight">{group.name}</p>
            <p className="mt-1 flex flex-wrap items-center gap-x-3 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1">
                <MapPin className="h-3 w-3" aria-hidden="true" />
                {group.district}
              </span>
              <span className="inline-flex items-center gap-1">
                <Users className="h-3 w-3" aria-hidden="true" />
                {t('community.groups.members', { value: formatNumber(group.memberCount, i18n.language) })}
              </span>
              {group.isCreator ? <Badge variant="accent">{t('community.groups.creator')}</Badge> : null}
              {group.isMember && !group.isCreator ? (
                <Badge variant="success">{t('community.groups.joined')}</Badge>
              ) : null}
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            variant={group.isMember ? 'outline' : 'default'}
            disabled={joinLeave.isPending}
            onClick={onJoinLeave}
          >
            {group.isMember ? t('community.groups.leave') : t('community.groups.join')}
          </Button>
        </div>

        <div className="rounded-xl bg-muted/60 px-3.5 py-3">
          <p className="text-xs font-semibold">{t('community.groups.planTitle')}</p>
          {group.isCreator && planDraft !== null ? (
            <div className="mt-2 space-y-2">
              <Textarea
                value={planDraft}
                onChange={(event) => setPlanDraft(event.target.value)}
                placeholder={t('community.groups.planPlaceholder')}
                maxLength={1000}
                rows={3}
              />
              <div className="flex gap-2">
                <Button type="button" size="sm" disabled={updatePlan.isPending} onClick={onSavePlan}>
                  {t('community.groups.planSave')}
                </Button>
                <Button type="button" size="sm" variant="ghost" onClick={() => setPlanDraft(null)}>
                  {t('common.cancel')}
                </Button>
              </div>
            </div>
          ) : (
            <>
              <p className="mt-1 text-sm leading-6 text-muted-foreground">
                {group.planNote || t('community.groups.planEmpty')}
              </p>
              {group.isCreator ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="mt-2"
                  onClick={() => setPlanDraft(group.planNote)}
                >
                  {t('common.edit')}
                </Button>
              ) : null}
            </>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function CoopGroupsSection() {
  const { t } = useTranslation();
  const { toast } = useToast();
  const groupsQuery = useCoopGroups();
  const createGroup = useCreateCoopGroup();
  const [name, setName] = useState('');
  const [district, setDistrict] = useState('');

  const onCreate = async (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim() || createGroup.isPending) return;
    try {
      await createGroup.mutateAsync({
        name: name.trim(),
        district: district.trim() || undefined,
      });
      setName('');
      setDistrict('');
    } catch {
      toast({ description: t('community.groups.createError'), variant: 'error' });
    }
  };

  return (
    <CollapsibleSection
      className="mt-6"
      title={t('community.groups.title')}
      description={t('community.groups.subtitle')}
      icon={<Users className="h-4 w-4 text-muted-foreground" aria-hidden="true" />}
    >
      <form onSubmit={onCreate} className="mb-4 space-y-3 rounded-xl border border-border/70 p-3.5">
        <p className="text-sm font-semibold">{t('community.groups.createTitle')}</p>
        <div className="space-y-2">
          <Label htmlFor="coop-group-name">{t('community.groups.nameLabel')}</Label>
          <Input
            id="coop-group-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder={t('community.groups.namePlaceholder')}
            maxLength={80}
            required
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="coop-group-district">{t('community.groups.districtLabel')}</Label>
          <DistrictSelect
            id="coop-group-district"
            value={district}
            onChange={setDistrict}
            placeholder={t('community.groups.districtPlaceholder')}
          />
        </div>
        <Button type="submit" size="sm" disabled={createGroup.isPending || !name.trim()}>
          {createGroup.isPending ? t('community.groups.creating') : t('community.groups.create')}
        </Button>
      </form>

      {groupsQuery.isPending ? (
        <p className="py-4 text-center text-sm text-muted-foreground">{t('community.groups.loading')}</p>
      ) : groupsQuery.isError ? (
        <p className="py-4 text-center text-sm text-destructive">{t('community.groups.loadError')}</p>
      ) : (groupsQuery.data ?? []).length === 0 ? (
        <p className="py-4 text-center text-sm text-muted-foreground">{t('community.groups.empty')}</p>
      ) : (
        <div className="flex flex-col gap-3">
          {(groupsQuery.data ?? []).map((group) => (
            <CoopGroupCard key={group.id} group={group} />
          ))}
        </div>
      )}
    </CollapsibleSection>
  );
}

export default function CommunityPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  usePageTitle(t('community.title'));
  const [view, setView] = useState<CommunityFeedScope>('all');
  const [searchInput, setSearchInput] = useState('');
  const [query, setQuery] = useState('');

  // Debounce the search box so each keystroke does not hit the API.
  useEffect(() => {
    const timer = setTimeout(() => setQuery(searchInput.trim()), 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  return (
    <div className="mx-auto w-full max-w-3xl">
      <PageHeader title={t('community.title')} description={t('community.subtitle')} icon={UsersRound} iconClassName="bg-tab-impact-soft text-tab-impact ring-tab-impact/30" />

      <div className="relative mb-5">
        <Search
          className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
        <Input
          value={searchInput}
          onChange={(event) => setSearchInput(event.target.value)}
          placeholder={t('community.search.placeholder')}
          aria-label={t('community.search.label')}
          maxLength={100}
          className="ps-9"
        />
      </div>

      <Tabs value={view} onValueChange={(value) => setView(value as CommunityFeedScope)}>
        <TabsList aria-label={t('community.tabs.label')} className="mb-5 flex w-full">
          <TabsTrigger value="all" className="min-h-11 flex-1 gap-2">
            <AccentDot tone="leaf" />
            {t('community.tabs.all')}
          </TabsTrigger>
          <TabsTrigger value="region" className="min-h-11 flex-1 gap-2">
            <AccentDot tone="mustard" />
            {t('community.tabs.region')}
          </TabsTrigger>
          <TabsTrigger value="advice" className="min-h-11 flex-1 gap-2">
            <AccentDot tone="teal" />
            {t('community.tabs.advice')}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="all">
          <Composer view="all" />
          <Feed scope="all" emptyKey="community.feed.emptyAll" query={query} />
        </TabsContent>

        <TabsContent value="region">
          {user?.district ? (
            <>
              <Composer view="region" />
              <Feed scope="region" emptyKey="community.feed.emptyRegion" query={query} />
            </>
          ) : (
            <p className="py-8 text-center text-sm text-muted-foreground">
              {t('community.feed.noDistrict')}
            </p>
          )}
        </TabsContent>

        <TabsContent value="advice">
          <Composer view="advice" />
          <Feed scope="advice" emptyKey="community.feed.emptyAdvice" query={query} />
        </TabsContent>
      </Tabs>

      <CoopGroupsSection />
    </div>
  );
}
