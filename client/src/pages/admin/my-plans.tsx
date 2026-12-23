import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  ExternalLink,
  FileText,
  ImagePlus,
  Link2,
  PlusCircle,
  Tag,
  Trash2,
  UserRound,
  Video,
  Wallet,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input, Select, Textarea } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PageHeader, EmptyState, ErrorState, ListSkeleton } from '@/components/common/States';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { api } from '@/api/endpoints';
import type { AdminPlan, AdminPlanStatus } from '@/api/types';
import { useToast } from '@/providers/ToastProvider';
import { usePageTitle } from '@/hooks/usePageTitle';
import { getApiErrorMessage } from '@/lib/errors';
import { formatDate, safeImageSrc } from '@/lib/utils';
import { photoToDataUrl } from '@/lib/photoDataUrl';

/**
 * আমার পরিকল্পনা — admin-only private plan gallery (2026-12-16).
 * Write plans with a photo, PDF link, video link, progress, deadline,
 * assignee, tags, cost and research links; list them as a gallery and
 * mark them complete. The API scopes every plan to the signed-in admin.
 */
const STATUS_OPTIONS: AdminPlanStatus[] = ['planned', 'in_progress', 'completed'];
const STATUS_LABEL_KEYS: Record<AdminPlanStatus, string> = {
  planned: 'myPlans.statusPlanned',
  in_progress: 'myPlans.statusInProgress',
  completed: 'myPlans.statusCompleted',
};

function statusVariant(status: AdminPlanStatus): 'warning' | 'secondary' | 'success' {
  if (status === 'completed') return 'success';
  if (status === 'in_progress') return 'secondary';
  return 'warning';
}

function parseResearchLinks(text: string): { label: string; url: string }[] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 10)
    .map((url) => ({ label: '', url }));
}

function PlanCard({ plan }: { plan: AdminPlan }) {
  const { t, i18n } = useTranslation();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['admin', 'my-plans'] });

  const updatePlan = useMutation({
    mutationFn: (input: Parameters<typeof api.admin.updateMyPlan>[1]) =>
      api.admin.updateMyPlan(plan.id, input),
    onSuccess: () => {
      invalidate();
      toast({ description: t('myPlans.updated'), variant: 'success' });
    },
    onError: (error) => toast({ description: getApiErrorMessage(error, t), variant: 'warning' }),
  });
  const deletePlan = useMutation({
    mutationFn: () => api.admin.deleteMyPlan(plan.id),
    onSuccess: () => {
      invalidate();
      toast({ description: t('myPlans.deleted'), variant: 'success' });
    },
    onError: (error) => toast({ description: getApiErrorMessage(error, t), variant: 'warning' }),
  });

  const photoSrc = safeImageSrc(plan.photo?.url ?? plan.photo?.dataUrl);
  const overdue =
    plan.deadline !== null &&
    plan.status !== 'completed' &&
    new Date(plan.deadline).getTime() < Date.now();

  return (
    <Card className="overflow-hidden">
      {photoSrc ? (
        <img src={photoSrc} alt={t('alt.planPhoto', { title: plan.title })} className="h-44 w-full object-cover" loading="lazy" onError={(event) => { event.currentTarget.style.display = 'none'; }} />
      ) : null}
      <CardContent className="space-y-3 pt-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <h2 className="min-w-0 text-base font-semibold">{plan.title}</h2>
          <Badge variant={statusVariant(plan.status)}>{t(STATUS_LABEL_KEYS[plan.status])}</Badge>
        </div>
        {plan.body ? (
          <p className="whitespace-pre-wrap break-words text-sm leading-6 text-muted-foreground">
            {plan.body}
          </p>
        ) : null}

        <div>
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>{t('myPlans.progress')}</span>
            <span className="font-semibold text-foreground">{plan.progressPercent}%</span>
          </div>
          <div
            className="mt-1 h-2 overflow-hidden rounded-full bg-muted"
            role="progressbar"
            aria-valuenow={plan.progressPercent}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={t('myPlans.progress')}
          >
            <div
              className="h-full rounded-full bg-primary transition-all"
              style={{ width: `${plan.progressPercent}%` }}
            />
          </div>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={plan.progressPercent}
            aria-label={t('myPlans.progress')}
            className="mt-2 w-full accent-[hsl(var(--primary))]"
            onChange={(event) =>
              updatePlan.mutate({ progressPercent: Number(event.target.value) })
            }
          />
        </div>

        <ul className="space-y-1 text-xs text-muted-foreground">
          <li className="flex items-center gap-1.5">
            <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
            {t('myPlans.deadline')}:{' '}
            {plan.deadline ? formatDate(plan.deadline, i18n.language) : t('myPlans.noDeadline')}
            {overdue ? <Badge variant="danger">{t('myPlans.overdue')}</Badge> : null}
          </li>
          {plan.assignee ? (
            <li className="flex items-center gap-1.5">
              <UserRound className="h-3.5 w-3.5" aria-hidden="true" />
              {t('myPlans.assignee')}: {plan.assignee}
            </li>
          ) : null}
          {plan.costAmount !== null ? (
            <li className="flex items-center gap-1.5">
              <Wallet className="h-3.5 w-3.5" aria-hidden="true" />
              {t('myPlans.cost')}: {plan.costAmount.toLocaleString(i18n.language)}
            </li>
          ) : null}
          <li>
            {t('myPlans.createdOn', { date: formatDate(plan.createdAt, i18n.language) })}
            {plan.completedAt
              ? ` · ${t('myPlans.completedOn', { date: formatDate(plan.completedAt, i18n.language) })}`
              : ''}
          </li>
        </ul>

        {plan.tags.length > 0 ? (
          <p className="flex flex-wrap items-center gap-1.5">
            <Tag className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
            {plan.tags.map((tag) => (
              <Badge key={tag} variant="outline">
                {tag}
              </Badge>
            ))}
          </p>
        ) : null}

        <div className="flex flex-wrap gap-2">
          {plan.pdfUrl ? (
            <Button asChild variant="outline" size="sm">
              <a href={plan.pdfUrl} target="_blank" rel="noreferrer">
                <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                {t('myPlans.openPdf')}
              </a>
            </Button>
          ) : null}
          {plan.videoUrl ? (
            <Button asChild variant="outline" size="sm">
              <a href={plan.videoUrl} target="_blank" rel="noreferrer">
                <Video className="h-3.5 w-3.5" aria-hidden="true" />
                {t('myPlans.openVideo')}
              </a>
            </Button>
          ) : null}
          {plan.researchLinks.map((link) => (
            <Button key={link.url} asChild variant="ghost" size="sm">
              <a href={link.url} target="_blank" rel="noreferrer" title={link.url} className="break-all">
                <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                {link.label || t('myPlans.researchLinks')}
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
            </Button>
          ))}
        </div>

        <div className="flex flex-wrap items-end gap-2 border-t border-border/70 pt-3">
          <div>
            <Label htmlFor={`plan-status-${plan.id}`}>{t('myPlans.status')}</Label>
            <Select
              id={`plan-status-${plan.id}`}
              className="mt-1.5"
              value={plan.status}
              onChange={(event) =>
                updatePlan.mutate({ status: event.target.value as AdminPlanStatus })
              }
            >
              {STATUS_OPTIONS.map((option) => (
                <option key={option} value={option}>
                  {t(STATUS_LABEL_KEYS[option])}
                </option>
              ))}
            </Select>
          </div>
          {plan.status !== 'completed' ? (
            <Button
              size="sm"
              loading={updatePlan.isPending}
              onClick={() => updatePlan.mutate({ status: 'completed' })}
            >
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              {t('myPlans.markComplete')}
            </Button>
          ) : null}
          <Button
            variant="ghost"
            size="sm"
            loading={deletePlan.isPending}
            onClick={() => setConfirmDelete(true)}
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            {t('myPlans.delete')}
          </Button>
      <ConfirmDialog
        open={confirmDelete}
        title={t('myPlans.deleteConfirm')}
        confirmLabel={t('common.delete')}
        busy={deletePlan.isPending}
        onConfirm={() => deletePlan.mutate()}
        onOpenChange={setConfirmDelete}
      />
        </div>
      </CardContent>
    </Card>
  );
}

export default function AdminMyPlansPage() {
  const { t } = useTranslation();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  usePageTitle(t('myPlans.title'));

  const [filter, setFilter] = useState('');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [status, setStatus] = useState<AdminPlanStatus>('planned');
  const [progress, setProgress] = useState(0);
  const [deadline, setDeadline] = useState('');
  const [assignee, setAssignee] = useState('');
  const [tags, setTags] = useState('');
  const [cost, setCost] = useState('');
  const [pdfUrl, setPdfUrl] = useState('');
  const [videoUrl, setVideoUrl] = useState('');
  const [researchLinks, setResearchLinks] = useState('');
  const [photoDataUrl, setPhotoDataUrl] = useState<string | null>(null);

  const plansQuery = useQuery({
    queryKey: ['admin', 'my-plans', filter],
    queryFn: () => api.admin.myPlans(filter || undefined),
  });
  const plans = plansQuery.data ?? [];

  const createPlan = useMutation({
    mutationFn: () =>
      api.admin.createMyPlan({
        title: title.trim(),
        body: body.trim(),
        status,
        progressPercent: progress,
        deadline: deadline ? new Date(deadline).toISOString() : null,
        assignee: assignee.trim() || null,
        tags: tags.split(',').map((tag) => tag.trim()).filter(Boolean),
        costAmount: cost.trim() ? Number(cost) : null,
        pdfUrl: pdfUrl.trim() || null,
        videoUrl: videoUrl.trim() || null,
        researchLinks: parseResearchLinks(researchLinks),
        photoDataUrl,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'my-plans'] });
      toast({ description: t('myPlans.added'), variant: 'success' });
      setTitle('');
      setBody('');
      setStatus('planned');
      setProgress(0);
      setDeadline('');
      setAssignee('');
      setTags('');
      setCost('');
      setPdfUrl('');
      setVideoUrl('');
      setResearchLinks('');
      setPhotoDataUrl(null);
    },
    onError: (error) => toast({ description: getApiErrorMessage(error, t), variant: 'warning' }),
  });

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (title.trim()) createPlan.mutate();
  };

  const onPhoto = async (file: File | undefined) => {
    if (!file) return;
    try {
      setPhotoDataUrl(await photoToDataUrl(file));
    } catch {
      toast({ description: t('myPlans.photoError'), variant: 'warning' });
    }
  };

  return (
    <>
      <PageHeader
        title={t('myPlans.title')}
        description={t('myPlans.subtitle')}
        actions={
          <Button variant="outline" asChild>
            <Link to="/admin">{t('nav.admin')}</Link>
          </Button>
        }
      />

      <Card className="mb-6">
        <CardContent className="pt-5">
          <h2 className="flex items-center gap-2 text-base font-semibold">
            <PlusCircle className="h-4 w-4 text-primary" aria-hidden="true" />
            {t('myPlans.newTitle')}
          </h2>
          <form onSubmit={onSubmit} className="mt-4 grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Label htmlFor="plan-title">{t('myPlans.planTitle')}</Label>
              <Input
                id="plan-title"
                className="mt-1.5"
                value={title}
                maxLength={200}
                required
                onChange={(event) => setTitle(event.target.value)}
              />
            </div>
            <div className="sm:col-span-2">
              <Label htmlFor="plan-body">{t('myPlans.planBody')}</Label>
              <Textarea
                id="plan-body"
                className="mt-1.5"
                value={body}
                maxLength={10_000}
                rows={4}
                onChange={(event) => setBody(event.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="plan-status">{t('myPlans.status')}</Label>
              <Select
                id="plan-status"
                className="mt-1.5"
                value={status}
                onChange={(event) => setStatus(event.target.value as AdminPlanStatus)}
              >
                {STATUS_OPTIONS.map((option) => (
                  <option key={option} value={option}>
                    {t(STATUS_LABEL_KEYS[option])}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="plan-progress">
                {t('myPlans.progress')}: {progress}%
              </Label>
              <input
                id="plan-progress"
                type="range"
                min={0}
                max={100}
                step={5}
                value={progress}
                className="mt-3 w-full accent-[hsl(var(--primary))]"
                onChange={(event) => setProgress(Number(event.target.value))}
              />
            </div>
            <div>
              <Label htmlFor="plan-deadline">{t('myPlans.deadline')}</Label>
              <Input
                id="plan-deadline"
                type="date"
                className="mt-1.5"
                value={deadline}
                onChange={(event) => setDeadline(event.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="plan-assignee">{t('myPlans.assignee')}</Label>
              <Input
                id="plan-assignee"
                className="mt-1.5"
                value={assignee}
                maxLength={120}
                onChange={(event) => setAssignee(event.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="plan-tags">{t('myPlans.tags')}</Label>
              <Input
                id="plan-tags"
                className="mt-1.5"
                value={tags}
                placeholder={t('myPlans.tagsHint')}
                onChange={(event) => setTags(event.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="plan-cost">{t('myPlans.cost')}</Label>
              <Input
                id="plan-cost"
                type="number"
                min={0}
                className="mt-1.5"
                value={cost}
                onChange={(event) => setCost(event.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="plan-photo">{t('myPlans.photo')}</Label>
              <Input
                id="plan-photo"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="mt-1.5"
                onChange={(event) => onPhoto(event.target.files?.[0])}
              />
              <p className="mt-1 text-xs text-muted-foreground">{t('myPlans.photoHint')}</p>
              {photoDataUrl ? (
                <div className="relative mt-2 w-40">
                  <img src={photoDataUrl} alt={t('alt.photoPreview')} className="h-24 w-40 rounded-xl object-cover" />
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    className="absolute end-1 top-1"
                    onClick={() => setPhotoDataUrl(null)}
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                    {t('myPlans.removePhoto')}
                  </Button>
                </div>
              ) : (
                <ImagePlus className="mt-2 h-5 w-5 text-muted-foreground/60" aria-hidden="true" />
              )}
            </div>
            <div>
              <Label htmlFor="plan-pdf">{t('myPlans.pdfUrl')}</Label>
              <Input
                id="plan-pdf"
                type="url"
                className="mt-1.5"
                value={pdfUrl}
                placeholder={t('myPlans.urlPlaceholder')}
                onChange={(event) => setPdfUrl(event.target.value)}
              />
              <Label htmlFor="plan-video" className="mt-4 block">
                {t('myPlans.videoUrl')}
              </Label>
              <Input
                id="plan-video"
                type="url"
                className="mt-1.5"
                value={videoUrl}
                placeholder={t('myPlans.urlPlaceholder')}
                onChange={(event) => setVideoUrl(event.target.value)}
              />
            </div>
            <div className="sm:col-span-2">
              <Label htmlFor="plan-research">{t('myPlans.researchLinks')}</Label>
              <Textarea
                id="plan-research"
                className="mt-1.5"
                value={researchLinks}
                rows={3}
                placeholder={`${t('myPlans.researchHint')}\nhttps://…`}
                onChange={(event) => setResearchLinks(event.target.value)}
              />
            </div>
            <div className="sm:col-span-2">
              <Button type="submit" loading={createPlan.isPending} disabled={!title.trim()}>
                <PlusCircle className="h-4 w-4" aria-hidden="true" />
                {t('myPlans.add')}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div className="lg:max-w-xs">
          <Label htmlFor="plan-filter">{t('myPlans.status')}</Label>
          <Select
            id="plan-filter"
            className="mt-1.5"
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
          >
            <option value="">{t('myPlans.filterAll')}</option>
            {STATUS_OPTIONS.map((option) => (
              <option key={option} value={option}>
                {t(STATUS_LABEL_KEYS[option])}
              </option>
            ))}
          </Select>
        </div>
        <p className="text-sm text-muted-foreground">{t('myPlans.count', { count: plans.length })}</p>
      </div>

      {plansQuery.error ? (
        <ErrorState error={plansQuery.error} onRetry={() => plansQuery.refetch()} />
      ) : plansQuery.isPending ? (
        <ListSkeleton />
      ) : plans.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title={t('myPlans.emptyTitle')}
          description={t('myPlans.emptyBody')}
        />
      ) : (
        <div className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
          {plans.map((plan) => (
            <PlanCard key={plan.id} plan={plan} />
          ))}
        </div>
      )}
    </>
  );
}
