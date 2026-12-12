import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { AccentDot } from '@/components/common/AccentTile';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  BadgeCheck,
  ExternalLink,
  ImagePlus,
  MapPin,
  MessageCircle,
  Pin,
  Search,
  Send,
  Trash2,
} from 'lucide-react';
import { PageHeader } from '@/components/common/States';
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
  useCommunityPosts,
  useCreateCommunityPost,
  useSetIncentiveStatus,
  useTogglePinPost,
} from '@/api/hooks';
import type { CommunityAuthor, CommunityFeedScope, CommunityPost, UserRole } from '@/api/types';
import { useAuth } from '@/providers/AuthProvider';
import { useToast } from '@/providers/ToastProvider';
import { usePageTitle } from '@/hooks/usePageTitle';

/** Mirrors the server-side photo cap (~2 MB of decoded image data). */
const MAX_PHOTO_BYTES = 2 * 1024 * 1024;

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
                <p className="whitespace-pre-line text-sm leading-relaxed">{comment.text}</p>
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
  const { t } = useTranslation();
  const { toast } = useToast();
  const { user } = useAuth();
  const [commentsOpen, setCommentsOpen] = useState(false);
  const incentiveMutation = useSetIncentiveStatus();
  const pinMutation = useTogglePinPost();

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

  const handlePin = async () => {
    try {
      await pinMutation.mutateAsync(post.id);
    } catch {
      toast({ description: t('community.post.pinError'), variant: 'error' });
    }
  };

  return (
    <Card>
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

        {post.text ? <p className="whitespace-pre-line text-sm leading-relaxed">{post.text}</p> : null}

        {post.media?.type === 'photo' && (post.media.url || post.media.dataUrl) ? (
          <img
            src={post.media.url ?? post.media.dataUrl}
            alt=""
            className="max-h-96 w-full rounded-xl object-cover"
            loading="lazy"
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
              <a href={post.media.url} target="_blank" rel="noreferrer">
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
              {t('community.post.commentCount', { count: post.commentCount })}
            </Button>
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
    <Card className="mb-5">
      <CardHeader className="pb-3">
        <CardTitle className="text-base">{t('community.composer.title')}</CardTitle>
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
              <img src={photo} alt="" className="max-h-64 w-full rounded-xl object-cover" />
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
      <PageHeader title={t('community.title')} description={t('community.subtitle')} />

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
    </div>
  );
}
