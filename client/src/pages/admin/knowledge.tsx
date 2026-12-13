import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  BookOpen,
  CheckCircle2,
  Download,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  XCircle,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Select, Textarea } from '@/components/ui/input';
import { Label, FieldHint, RequiredMark } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Alert } from '@/components/ui/alert';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogClose,
} from '@/components/ui/dialog';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { PageHeader, EmptyState, ErrorState , ListSkeleton } from '@/components/common/States';
import { SourceLinkBadge } from '@/components/common/SourceCitation';
import { api } from '@/api/endpoints';
import { useCropCatalog, useKnowledge, queryKeys } from '@/api/hooks';
import { SearchableSelect } from '@/components/common/SearchableSelect';
import { useToast } from '@/providers/ToastProvider';
import { usePageTitle } from '@/hooks/usePageTitle';
import { getApiErrorMessage } from '@/lib/errors';
import {
  downloadJson,
  formatDate,
  safeExternalUrl,
} from '@/lib/utils';
import type {
  KnowledgeChunk,
  KnowledgeSource,
  RiskType,
  SupportedLanguage,
  VerificationStatus,
} from '@/api/types';

interface SourceFormState {
  title: string;
  publisher: string;
  url: string;
  retrievedAt: string;
  license: string;
  language: SupportedLanguage;
}

interface ChunkFormState {
  source: string;
  text: string;
  crop: string;
  topic: string;
  riskTypes: RiskType[];
  cropStage: string;
  language: SupportedLanguage;
  tags: string;
}

const emptyChunkForm = (source = ''): ChunkFormState => ({
  source,
  text: '',
  crop: '',
  topic: '',
  riskTypes: [],
  cropStage: '',
  language: 'bn',
  tags: '',
});

const todayIso = () => {
  const now = new Date();
  const offset = now.getTimezoneOffset();
  return new Date(now.getTime() - offset * 60_000).toISOString().slice(0, 10);
};

function normalizeKnowledge(data: ReturnType<typeof useKnowledge>['data']): {
  sources: KnowledgeSource[];
  chunks: KnowledgeChunk[];
} {
  if (!data) return { sources: [], chunks: [] };
  if (Array.isArray(data)) {
    return {
      sources: data.filter((item): item is KnowledgeSource => 'url' in item && 'publisher' in item),
      chunks: data.filter((item): item is KnowledgeChunk => 'text' in item),
    };
  }
  return { sources: data.sources, chunks: data.chunks };
}

export default function AdminKnowledgePage() {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [addOpen, setAddOpen] = useState(false);
  const [chunkOpen, setChunkOpen] = useState(false);
  const [chunkForm, setChunkForm] = useState<ChunkFormState>(emptyChunkForm());
  const [chunkError, setChunkError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [form, setForm] = useState<SourceFormState>({
    title: '',
    publisher: '',
    url: '',
    retrievedAt: todayIso(),
    license: '',
    language: 'bn',
  });
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; label: string } | null>(null);
  usePageTitle(t('admin.knowledgeTitle'));

  const knowledgeQuery = useKnowledge();
  const cropCatalog = useCropCatalog();
  const knowledge = normalizeKnowledge(knowledgeQuery.data);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    const matches = (text: string) => text.toLowerCase().includes(query);
    const sourceMatches = (source: KnowledgeSource) =>
      (status === 'all' || source.status === status) &&
      (!query || matches(source.title) || matches(source.publisher));
    const chunkMatches = (chunk: KnowledgeChunk) =>
      (status === 'all' || chunk.status === status) &&
      (!query || matches(chunk.text) || matches(chunk.topic) || matches(chunk.crop) || chunk.tags.some(matches));
    return {
      sources: knowledge.sources.filter(sourceMatches),
      chunks: knowledge.chunks.filter(chunkMatches),
    };
  }, [knowledge, search, status]);

  const updateStatus = useMutation({
    mutationFn: ({ id, next }: { id: string; next: VerificationStatus }) =>
      api.admin.updateKnowledge(id, { status: next }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.knowledge });
      toast({ description: t('admin.updateSuccess'), variant: 'success' });
    },
    onError: (error) => toast({ description: getApiErrorMessage(error, t), variant: 'warning' }),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.admin.deleteKnowledge(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.knowledge });
      setDeleteTarget(null);
      toast({ description: t('admin.deleteSuccess'), variant: 'success' });
    },
    onError: (error) => toast({ description: getApiErrorMessage(error, t), variant: 'warning' }),
  });

  const createSource = useMutation({
    mutationFn: (values: SourceFormState) =>
      api.admin.createKnowledge({
        kind: 'source',
        title: values.title.trim(),
        publisher: values.publisher.trim(),
        url: values.url.trim(),
        retrievedAt: values.retrievedAt,
        ...(values.license.trim() ? { license: values.license.trim() } : {}),
        language: values.language,
        status: 'needs_verification',
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.knowledge });
      toast({ description: t('admin.createdSuccess'), variant: 'success' });
      setAddOpen(false);
      setForm({ title: '', publisher: '', url: '', retrievedAt: todayIso(), license: '', language: 'bn' });
      setFormError(null);
    },
    onError: (error) => setFormError(getApiErrorMessage(error, t)),
  });

  const createChunk = useMutation({
    mutationFn: (values: ChunkFormState) =>
      api.admin.createKnowledge({
        kind: 'chunk',
        source: values.source,
        text: values.text.trim(),
        language: values.language,
        crop: values.crop.trim(),
        topic: values.topic.trim(),
        riskTypes: values.riskTypes,
        ...(values.cropStage ? { cropStage: values.cropStage } : {}),
        status: 'needs_verification',
        tags: values.tags
          .split(',')
          .map((tag) => tag.trim())
          .filter(Boolean),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.knowledge });
      toast({ description: t('admin.chunkCreatedSuccess'), variant: 'success' });
      setChunkOpen(false);
      setChunkForm(emptyChunkForm());
      setChunkError(null);
    },
    onError: (error) => setChunkError(getApiErrorMessage(error, t)),
  });

  const filteredCount = filtered.sources.length + filtered.chunks.length;

  const submitSource = () => {
    const errors: string[] = [];
    if (!form.title.trim()) errors.push(t('validation.required'));
    if (!form.publisher.trim()) errors.push(t('validation.required'));
    const safeUrl = safeExternalUrl(form.url);
    if (!safeUrl) errors.push(t('validation.url'));
    if (!form.retrievedAt || new Date(form.retrievedAt) > new Date()) errors.push(t('validation.date'));
    if (errors.length > 0) {
      setFormError(errors[0]);
      return;
    }
    setFormError(null);
    createSource.mutate(form);
  };

  const submitChunk = () => {
    const errors: string[] = [];
    if (!chunkForm.source) errors.push(t('validation.required'));
    if (!chunkForm.text.trim()) errors.push(t('validation.required'));
    if (!chunkForm.crop.trim()) errors.push(t('validation.required'));
    if (!chunkForm.topic.trim()) errors.push(t('validation.required'));
    if (errors.length > 0) {
      setChunkError(errors[0]);
      return;
    }
    setChunkError(null);
    createChunk.mutate(chunkForm);
  };

  const exportJson = () => {
    downloadJson(`agromind-knowledge-${new Date().toISOString().slice(0, 10)}.json`, {
      exportedAt: new Date().toISOString(),
      filters: { search, status },
      sources: filtered.sources,
      chunks: filtered.chunks,
    });
    toast({ description: t('common.copied'), variant: 'success' });
  };

  const chunkSourceLabel = (source: KnowledgeChunk['source']) =>
    typeof source === 'string' ? source : source.title ?? source.id ?? source._id ?? '—';

  const renderStatus = (value: VerificationStatus) =>
    value === 'verified' ? (
      <Badge variant="success" className="gap-1">
        <ShieldCheck className="h-3 w-3" aria-hidden="true" />
        {t('admin.verifiedBadge')}
      </Badge>
    ) : (
      <Badge variant="warning" className="gap-1">
        <XCircle className="h-3 w-3" aria-hidden="true" />
        {t('admin.needsVerificationBadge')}
      </Badge>
    );

  return (
    <>
      <PageHeader title={t('admin.knowledgeTitle')} description={t('admin.knowledgeSubtitle')} />

      <div>
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 className="text-xl">{t('admin.knowledgeTitle')}</h2>
              <p className="mt-1 text-sm text-muted-foreground">{t('admin.knowledgeSubtitle')}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={exportJson} disabled={filteredCount === 0}>
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                JSON
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setChunkForm(emptyChunkForm(knowledge.sources[0]?.id ?? ''));
                  setChunkError(null);
                  setChunkOpen(true);
                }}
                disabled={knowledge.sources.length === 0}
                title={knowledge.sources.length === 0 ? t('admin.noSourcesForChunk') : undefined}
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                {t('admin.addChunk')}
              </Button>
              <Button size="sm" onClick={() => setAddOpen(true)}>
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                {t('admin.addSource')}
              </Button>
            </div>
          </div>

          <div className="mb-4 grid gap-3 sm:grid-cols-2">
            <div className="relative">
              <Label htmlFor="knowledge-search" className="sr-only">
                {t('common.search')}
              </Label>
              <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <Input
                id="knowledge-search"
                className="ps-9"
                placeholder={t('admin.searchPlaceholder')}
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="knowledge-status" className="sr-only">
                {t('admin.filterStatus')}
              </Label>
              <Select id="knowledge-status" value={status} onChange={(event) => setStatus(event.target.value)}>
                <option value="all">{t('admin.allStatuses')}</option>
                <option value="verified">{t('verification.verified')}</option>
                <option value="needs_verification">{t('verification.needs_verification')}</option>
              </Select>
            </div>
          </div>

          {knowledgeQuery.error ? (
            <ErrorState error={knowledgeQuery.error} onRetry={() => knowledgeQuery.refetch()} />
          ) : knowledgeQuery.isPending ? (
            <ListSkeleton />
          ) : filteredCount === 0 ? (
            <EmptyState
              icon={BookOpen}
              title={t('admin.emptyTitle')}
              description={t('admin.emptyBody')}
              action={
                <Button onClick={() => setAddOpen(true)}>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  {t('admin.addSource')}
                </Button>
              }
            />
          ) : (
            <div className="space-y-5">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">{t('admin.sourceType')}</CardTitle>
                </CardHeader>
                <CardContent className="pt-0">
                  {filtered.sources.length === 0 ? (
                    <p className="text-sm text-muted-foreground">{t('common.noResults')}</p>
                  ) : (
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>{t('admin.sourceColumn')}</TableHead>
                          <TableHead>{t('admin.publisherColumn')}</TableHead>
                          <TableHead>{t('admin.statusColumn')}</TableHead>
                          <TableHead>{t('admin.retrievedColumn')}</TableHead>
                          <TableHead className="text-end">{t('admin.actionsColumn')}</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {filtered.sources.map((source) => (
                          <TableRow key={source.id}>
                            <TableCell className="max-w-[26ch]">
                              <p className="truncate font-semibold" title={source.title}>{source.title}</p>
                              <p className="text-2xs text-muted-foreground">{source.language === 'bn' ? 'বাংলা' : 'English'}</p>
                            </TableCell>
                            <TableCell className="text-xs">{source.publisher}</TableCell>
                            <TableCell>{renderStatus(source.status)}</TableCell>
                            <TableCell className="text-xs">{formatDate(source.retrievedAt, i18n.language)}</TableCell>
                            <TableCell>
                              <div className="flex items-center justify-end gap-1">
                                <SourceLinkBadge url={source.url} />
                                <Button
                                  variant="ghost"
                                  size="icon-sm"
                                  aria-label={source.status === 'verified' ? t('admin.unverify') : t('admin.verify')}
                                  title={source.status === 'verified' ? t('admin.unverify') : t('admin.verify')}
                                  onClick={() =>
                                    updateStatus.mutate({
                                      id: source.id,
                                      next: source.status === 'verified' ? 'needs_verification' : 'verified',
                                    })
                                  }
                                >
                                  {source.status === 'verified' ? (
                                    <XCircle className="h-4 w-4" aria-hidden="true" />
                                  ) : (
                                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                                  )}
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon-sm"
                                  className="text-destructive"
                                  aria-label={t('common.delete')}
                                  onClick={() => setDeleteTarget({ id: source.id, label: source.title })}
                                >
                                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                                </Button>
                              </div>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="text-base">{t('admin.chunkType')}</CardTitle>
                </CardHeader>
                <CardContent className="pt-0">
                  {filtered.chunks.length === 0 ? (
                    <p className="text-sm text-muted-foreground">{t('common.noResults')}</p>
                  ) : (
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>{t('admin.chunkColumn')}</TableHead>
                          <TableHead>{t('admin.cropColumn')}</TableHead>
                          <TableHead>{t('admin.topicColumn')}</TableHead>
                          <TableHead>{t('admin.statusColumn')}</TableHead>
                          <TableHead className="text-end">{t('admin.actionsColumn')}</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {filtered.chunks.map((chunk) => (
                          <TableRow key={chunk.id}>
                            <TableCell className="max-w-[36ch]">
                              <p className="line-clamp-2 text-xs leading-6" title={chunk.text}>{chunk.text}</p>
                              <p className="mt-1 text-2xs text-muted-foreground">
                                {chunkSourceLabel(chunk.source)} · {chunk.language === 'bn' ? 'বাংলা' : 'English'}
                              </p>
                            </TableCell>
                            <TableCell className="text-xs">{chunk.crop}</TableCell>
                            <TableCell className="text-xs">{chunk.topic}</TableCell>
                            <TableCell>{renderStatus(chunk.status)}</TableCell>
                            <TableCell>
                              <div className="flex items-center justify-end gap-1">
                                <Button
                                  variant="ghost"
                                  size="icon-sm"
                                  aria-label={chunk.status === 'verified' ? t('admin.unverify') : t('admin.verify')}
                                  title={chunk.status === 'verified' ? t('admin.unverify') : t('admin.verify')}
                                  onClick={() =>
                                    updateStatus.mutate({
                                      id: chunk.id,
                                      next: chunk.status === 'verified' ? 'needs_verification' : 'verified',
                                    })
                                  }
                                >
                                  {chunk.status === 'verified' ? (
                                    <XCircle className="h-4 w-4" aria-hidden="true" />
                                  ) : (
                                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                                  )}
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon-sm"
                                  className="text-destructive"
                                  aria-label={t('common.delete')}
                                  onClick={() => setDeleteTarget({ id: chunk.id, label: chunk.topic })}
                                >
                                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                                </Button>
                              </div>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  )}
                </CardContent>
              </Card>
            </div>
          )}
      </div>

      <Dialog open={addOpen} onOpenChange={(open) => { setAddOpen(open); if (!open) setFormError(null); }}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{t('admin.createTitle')}</DialogTitle>
            <DialogDescription>{t('admin.createBody')}</DialogDescription>
          </DialogHeader>
          {formError ? (
            <Alert variant="warning" title={t('errors.genericTitle')}>{formError}</Alert>
          ) : null}
          <div className="space-y-4">
            <div>
              <Label htmlFor="source-title">{t('admin.titleLabel')}<RequiredMark /></Label>
              <Input
                id="source-title"
                className="mt-1.5"
                value={form.title}
                onChange={(event) => setForm((current) => ({ ...current, title: event.target.value }))}
              />
            </div>
            <div>
              <Label htmlFor="source-publisher">{t('admin.publisherLabel')}<RequiredMark /></Label>
              <Input
                id="source-publisher"
                className="mt-1.5"
                value={form.publisher}
                onChange={(event) => setForm((current) => ({ ...current, publisher: event.target.value }))}
              />
            </div>
            <div>
              <Label htmlFor="source-url">{t('admin.urlLabel')}<RequiredMark /></Label>
              <Input
                id="source-url"
                type="url"
                inputMode="url"
                placeholder="https://"
                className="mt-1.5"
                value={form.url}
                onChange={(event) => setForm((current) => ({ ...current, url: event.target.value }))}
              />
              <FieldHint>{t('common.opensInNewTab')}</FieldHint>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="source-retrieved">{t('admin.retrievedAtLabel')}<RequiredMark /></Label>
                <Input
                  id="source-retrieved"
                  type="date"
                  max={todayIso()}
                  className="mt-1.5"
                  value={form.retrievedAt}
                  onChange={(event) => setForm((current) => ({ ...current, retrievedAt: event.target.value }))}
                />
              </div>
              <div>
                <Label htmlFor="source-language">{t('admin.languageLabel')}</Label>
                <Select
                  id="source-language"
                  className="mt-1.5"
                  value={form.language}
                  onChange={(event) => setForm((current) => ({ ...current, language: event.target.value as SupportedLanguage }))}
                >
                  <option value="bn">বাংলা</option>
                  <option value="en">English</option>
                </Select>
              </div>
            </div>
            <div>
              <Label htmlFor="source-license">{t('admin.licenseLabel')}</Label>
              <Input
                id="source-license"
                className="mt-1.5"
                value={form.license}
                onChange={(event) => setForm((current) => ({ ...current, license: event.target.value }))}
              />
            </div>
            <p className="text-xs text-muted-foreground">{t('admin.createBody')}</p>
          </div>
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline">{t('common.cancel')}</Button>
            </DialogClose>
            <Button onClick={submitSource} loading={createSource.isPending} loadingLabel={t('common.saving')}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              {t('admin.saveSource')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={chunkOpen}
        onOpenChange={(open) => {
          setChunkOpen(open);
          if (!open) setChunkError(null);
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{t('admin.chunkCreateTitle')}</DialogTitle>
            <DialogDescription>{t('admin.chunkCreateBody')}</DialogDescription>
          </DialogHeader>
          {chunkError ? (
            <Alert variant="warning" title={t('errors.genericTitle')}>{chunkError}</Alert>
          ) : null}
          {knowledge.sources.length === 0 ? (
            <Alert variant="info" title={t('admin.noSourcesForChunk')} />
          ) : null}
          <div className="space-y-4">
            <div>
              <Label htmlFor="chunk-source">{t('admin.sourceLabel')}<RequiredMark /></Label>
              <SearchableSelect
                id="chunk-source"
                className="mt-1.5"
                value={chunkForm.source}
                onChange={(source) => setChunkForm((current) => ({ ...current, source }))}
                options={knowledge.sources.map((source) => ({
                  value: source.id,
                  label: `${source.title} — ${source.publisher}`,
                }))}
                placeholder={t('admin.selectSource')}
                emptyOptionLabel={t('admin.selectSource')}
              />
            </div>
            <div>
              <Label htmlFor="chunk-text">{t('admin.chunkTextLabel')}<RequiredMark /></Label>
              <Textarea
                id="chunk-text"
                className="mt-1.5"
                rows={5}
                value={chunkForm.text}
                onChange={(event) => setChunkForm((current) => ({ ...current, text: event.target.value }))}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="chunk-crop">{t('common.crop')}<RequiredMark /></Label>
                <SearchableSelect
                  id="chunk-crop"
                  className="mt-1.5"
                  allowCustom
                  value={chunkForm.crop}
                  onChange={(crop) => setChunkForm((current) => ({ ...current, crop }))}
                  options={(cropCatalog.data ?? []).map((crop) => ({
                    value: crop.key,
                    label: i18n.language === 'en' ? crop.nameEn : crop.nameBn,
                    searchText: `${crop.key} ${crop.nameEn} ${crop.nameBn}`,
                  }))}
                />
              </div>
              <div>
                <Label htmlFor="chunk-topic">{t('admin.topicLabel')}<RequiredMark /></Label>
                <Input
                  id="chunk-topic"
                  className="mt-1.5"
                  value={chunkForm.topic}
                  onChange={(event) => setChunkForm((current) => ({ ...current, topic: event.target.value }))}
                />
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="chunk-language">{t('admin.languageLabel')}</Label>
                <Select
                  id="chunk-language"
                  className="mt-1.5"
                  value={chunkForm.language}
                  onChange={(event) => setChunkForm((current) => ({ ...current, language: event.target.value as SupportedLanguage }))}
                >
                  <option value="bn">বাংলা</option>
                  <option value="en">English</option>
                </Select>
              </div>
              <div>
                <Label htmlFor="chunk-stage">{t('admin.cropStageLabel')}</Label>
                <Select
                  id="chunk-stage"
                  className="mt-1.5"
                  value={chunkForm.cropStage}
                  onChange={(event) => setChunkForm((current) => ({ ...current, cropStage: event.target.value }))}
                >
                  <option value="">{t('admin.optionalStage')}</option>
                  {(['sowing', 'vegetative', 'flowering', 'ripening', 'harvest'] as const).map((stage) => (
                    <option key={stage} value={stage}>{t(`cropStage.${stage}`)}</option>
                  ))}
                </Select>
              </div>
            </div>
            <fieldset>
              <legend className="text-sm font-semibold">{t('admin.riskTypesLabel')}</legend>
              <p className="mt-0.5 text-xs text-muted-foreground">{t('admin.riskTypeHint')}</p>
              <div className="mt-2 flex flex-wrap gap-3">
                {(['heat', 'heavy_rain', 'drought', 'cold_wave'] as const).map((riskType) => (
                  <label key={riskType} className="inline-flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      className="h-4 w-4 rounded border-border"
                      checked={chunkForm.riskTypes.includes(riskType)}
                      onChange={(event) =>
                        setChunkForm((current) => ({
                          ...current,
                          riskTypes: event.target.checked
                            ? [...current.riskTypes, riskType]
                            : current.riskTypes.filter((value) => value !== riskType),
                        }))
                      }
                    />
                    {t(`riskType.${riskType}`)}
                  </label>
                ))}
              </div>
              <p className="mt-2 text-2xs leading-5 text-muted-foreground">{t('aboutAi.cycloneRoadmap')}</p>
            </fieldset>
            <div>
              <Label htmlFor="chunk-tags">{t('admin.tagsLabel')}</Label>
              <Input
                id="chunk-tags"
                className="mt-1.5"
                value={chunkForm.tags}
                onChange={(event) => setChunkForm((current) => ({ ...current, tags: event.target.value }))}
              />
              <FieldHint>{t('common.optional')}</FieldHint>
            </div>
            <p className="text-xs text-muted-foreground">{t('admin.chunkCreateBody')}</p>
          </div>
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline">{t('common.cancel')}</Button>
            </DialogClose>
            <Button
              onClick={submitChunk}
              loading={createChunk.isPending}
              loadingLabel={t('common.saving')}
              disabled={knowledge.sources.length === 0}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              {t('admin.saveChunk')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(deleteTarget)} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('admin.deleteConfirmTitle')}</DialogTitle>
            <DialogDescription>{t('admin.deleteConfirmBody')}</DialogDescription>
          </DialogHeader>
          {deleteTarget ? <p className="rounded-lg bg-muted/60 p-3 text-sm font-semibold">{deleteTarget.label}</p> : null}
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteTarget(null)}>
              {t('common.cancel')}
            </Button>
            <Button
              variant="danger"
              onClick={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
              loading={deleteMutation.isPending}
              loadingLabel={t('common.saving')}
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              {t('common.delete')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
