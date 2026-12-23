import { useEffect, useState, type ChangeEvent } from 'react';
import { CropStageBadge } from '@/components/domain/CropStageBadge';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Archive, CalendarDays, History, Pencil, Phone, Plus, Sprout, User } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogClose,
} from '@/components/ui/dialog';
import { Input, Select } from '@/components/ui/input';
import { Label, FieldError } from '@/components/ui/label';
import { CollapsibleSection } from '@/components/common/CollapsibleSection';
import { CropImage } from '@/components/domain/CropImage';
import { useArchiveCrop, useCropCatalog, useUpdateFarm } from '@/api/hooks';
import { SearchableSelect } from '@/components/common/SearchableSelect';
import type { CropStage, CropTaskType, Farm, FarmCropEntry, FarmCropInput } from '@/api/types';
import { useToast } from '@/providers/ToastProvider';
import { cn, daysUntil, formatDate, formatNumber, formatPhone } from '@/lib/utils';
import { cropEntryId, displayCrops } from '@/lib/crops';
import { countdownText } from './MyCropsSections';

const STAGES: CropStage[] = ['sowing', 'vegetative', 'flowering', 'ripening', 'harvest'];
const TASK_TYPES = ['irrigation', 'fertilizer', 'pesticide', 'observation', 'other'] as const;

interface CropFormState {
  name: string;
  variety: string;
  areaValue: string;
  areaUnit: 'decimal' | 'bigha';
  plantingDate: string;
  stage: string;
  expectedHarvestDate: string;
  nextTaskType: string;
  nextTaskDate: string;
  nextTaskNote: string;
}

const EMPTY_FORM: CropFormState = {
  name: '',
  variety: '',
  areaValue: '',
  areaUnit: 'decimal',
  plantingDate: '',
  stage: '',
  expectedHarvestDate: '',
  nextTaskType: '',
  nextTaskDate: '',
  nextTaskNote: '',
};

function toFormState(entry: FarmCropEntry): CropFormState {
  return {
    name: entry.name,
    variety: entry.variety ?? '',
    areaValue: entry.areaValue === undefined || entry.areaValue === null ? '' : String(entry.areaValue),
    areaUnit: entry.areaUnit ?? 'decimal',
    plantingDate: entry.plantingDate ? String(entry.plantingDate).slice(0, 10) : '',
    stage: entry.stage ?? '',
    expectedHarvestDate: entry.expectedHarvestDate ? String(entry.expectedHarvestDate).slice(0, 10) : '',
    nextTaskType: entry.nextTask?.type ?? '',
    nextTaskDate: entry.nextTask?.date ? String(entry.nextTask.date).slice(0, 10) : '',
    nextTaskNote: entry.nextTask?.note ?? '',
  };
}

function toInput(state: CropFormState, existing?: FarmCropEntry): FarmCropInput {
  const input: FarmCropInput = {
    ...(existing?.id ? { id: existing.id } : {}),
    ...(existing?._id ? { _id: existing._id } : {}),
    name: state.name.trim(),
    areaUnit: state.areaUnit,
  };
  if (state.variety.trim()) input.variety = state.variety.trim();
  const area = Number(state.areaValue);
  if (state.areaValue.trim() !== '' && !Number.isNaN(area)) input.areaValue = area;
  if (state.plantingDate) input.plantingDate = state.plantingDate;
  if (state.stage) input.stage = state.stage as CropStage;
  if (state.expectedHarvestDate) input.expectedHarvestDate = state.expectedHarvestDate;
  if (state.nextTaskType && state.nextTaskDate) {
    input.nextTask = {
      type: state.nextTaskType as CropTaskType,
      date: state.nextTaskDate,
      ...(state.nextTaskNote.trim() ? { note: state.nextTaskNote.trim() } : {}),
    };
  }
  return input;
}

/** Stored (non-legacy) crop entries as update payloads, in stored order. */
function allInputs(farm: Farm): FarmCropInput[] {
  return displayCrops(farm)
    .filter((display) => !display.legacy)
    .map((display) => toInput(toFormState(display.entry), display.entry));
}

function CropEditorDialog({
  open,
  onOpenChange,
  farm,
  entry,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  farm: Farm;
  entry: FarmCropEntry | null;
}) {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const updateFarm = useUpdateFarm(farm.id);
  const cropsQuery = useCropCatalog();
  const [values, setValues] = useState<CropFormState>(entry ? toFormState(entry) : EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setValues(entry ? toFormState(entry) : EMPTY_FORM);
  }, [entry, open]);

  const set =
    <K extends keyof CropFormState>(key: K) =>
    (event: ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
      setValues((previous) => ({ ...previous, [key]: event.target.value as CropFormState[K] }));

  const save = async () => {
    const area = Number(values.areaValue);
    if (values.areaValue.trim() !== '' && !(area > 0)) {
      setFormError(t('validation.positiveNumber'));
      return;
    }
    if (values.plantingDate && values.expectedHarvestDate && values.expectedHarvestDate < values.plantingDate) {
      setFormError(t('farm.crops.harvestBeforePlanting'));
      return;
    }
    if (Boolean(values.nextTaskType) !== Boolean(values.nextTaskDate)) {
      setFormError(t('farm.crops.nextTaskPair'));
      return;
    }
    setFormError(null);
    const input = toInput(values, entry ?? undefined);
    const stored = allInputs(farm);
    const editedId = entry ? cropEntryId(entry) : null;
    const crops = entry
      ? stored.map((other) =>
          (other.id ?? other._id ?? null) === editedId && editedId !== null ? input : other,
        )
      : [...stored, input];
    // If the edited entry could not be matched (no stored id), append instead of silently dropping the edit.
    const finalCrops = entry && !crops.includes(input) ? [...stored, input] : crops;
    try {
      await updateFarm.mutateAsync({ crops: finalCrops });
      toast({ description: t('farm.crops.saved'), variant: 'success' });
      onOpenChange(false);
    } catch {
      toast({ description: t('errors.server'), variant: 'error' });
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{entry ? t('farm.crops.editTitle') : t('farm.crops.add')}</DialogTitle>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <Label htmlFor="crop-name">{t('farm.crops.name')}</Label>
            <SearchableSelect
              id="crop-name"
              value={values.name}
              allowCustom
              placeholder={t('wizard.cropPlaceholder')}
              options={(cropsQuery.data ?? []).map((crop) => {
                const label = i18n.language === 'en' ? crop.nameEn : crop.nameBn;
                return {
                  value: label,
                  label,
                  searchText: `${crop.nameEn} ${crop.nameBn} ${(crop.aliases ?? []).join(' ')}`,
                };
              })}
              onChange={(name) => setValues((previous) => ({ ...previous, name }))}
            />
          </div>
          <div>
            <Label htmlFor="crop-variety">{t('farm.crops.variety')}</Label>
            <Input id="crop-variety" value={values.variety} onChange={set('variety')} />
          </div>
          <div>
            <Label htmlFor="crop-area">{t('farm.crops.area')}</Label>
            <div className="flex gap-2">
              <Input
                id="crop-area"
                type="number"
                min="0"
                step="any"
                value={values.areaValue}
                onChange={set('areaValue')}
              />
              <Select id="crop-area-unit" value={values.areaUnit} onChange={set('areaUnit')}>
                <option value="decimal">{t('units.decimal')}</option>
                <option value="bigha">{t('units.bigha')}</option>
              </Select>
            </div>
          </div>
          <div>
            <Label htmlFor="crop-planting-date">{t('common.plantingDate')}</Label>
            <Input id="crop-planting-date" type="date" value={values.plantingDate} onChange={set('plantingDate')} />
          </div>
          <div>
            <Label htmlFor="crop-stage">{t('farm.crops.stage')}</Label>
            <Select id="crop-stage" value={values.stage} onChange={set('stage')}>
              <option value="">{t('common.notAvailable')}</option>
              {STAGES.map((stage) => (
                <option key={stage} value={stage}>
                  {t(`cropStage.${stage}`)}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="crop-expected-harvest">{t('farm.crops.expectedHarvest')}</Label>
            <Input
              id="crop-expected-harvest"
              type="date"
              value={values.expectedHarvestDate}
              onChange={set('expectedHarvestDate')}
            />
          </div>
          <div>
            <Label htmlFor="crop-next-task-type">{t('farm.crops.nextTaskType')}</Label>
            <Select id="crop-next-task-type" value={values.nextTaskType} onChange={set('nextTaskType')}>
              <option value="">{t('common.notAvailable')}</option>
              {TASK_TYPES.map((type) => (
                <option key={type} value={type}>
                  {t(`cropTask.${type}`)}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="crop-next-task-date">{t('farm.crops.nextTaskDate')}</Label>
            <Input id="crop-next-task-date" type="date" value={values.nextTaskDate} onChange={set('nextTaskDate')} />
          </div>
          <div className="sm:col-span-2">
            <Label htmlFor="crop-next-task-note">{t('farm.crops.nextTaskNote')}</Label>
            <Input id="crop-next-task-note" value={values.nextTaskNote} onChange={set('nextTaskNote')} />
          </div>
        </div>
        {formError ? <FieldError>{formError}</FieldError> : null}
        {!values.name.trim() ? (
          <p className="text-xs text-muted-foreground">{t('farm.crops.nameRequired')}</p>
        ) : null}
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">{t('common.cancel')}</Button>
          </DialogClose>
          <Button
            onClick={save}
            loading={updateFarm.isPending}
            loadingLabel={t('common.saving')}
            disabled={!values.name.trim()}
          >
            {t('common.save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function OwnerDialog({
  open,
  onOpenChange,
  farm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  farm: Farm;
}) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const updateFarm = useUpdateFarm(farm.id);
  const [values, setValues] = useState({ name: farm.ownerName ?? '', phone: farm.ownerPhone ?? '' });

  useEffect(() => {
    if (!open) return;
    setValues({ name: farm.ownerName ?? '', phone: farm.ownerPhone ?? '' });
  }, [farm, open]);

  const set = (key: 'name' | 'phone') => (event: ChangeEvent<HTMLInputElement>) =>
    setValues((previous) => ({ ...previous, [key]: event.target.value }));

  const [phoneError, setPhoneError] = useState<string | null>(null);
  const save = async () => {
    if (values.phone.trim() && !/^01[3-9]\d{8}$/.test(values.phone.trim())) {
      setPhoneError(t('validation.phone'));
      return;
    }
    setPhoneError(null);
    try {
      await updateFarm.mutateAsync({
        ownerName: values.name.trim() ? values.name.trim() : undefined,
        ownerPhone: values.phone.trim() ? values.phone.trim() : undefined,
      });
      toast({ description: t('farm.owner.saved'), variant: 'success' });
      onOpenChange(false);
    } catch {
      toast({ description: t('errors.server'), variant: 'error' });
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('farm.owner.editTitle')}</DialogTitle>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <Label htmlFor="owner-name">{t('farm.owner.name')}</Label>
            <Input id="owner-name" value={values.name} onChange={set('name')} />
          </div>
          <div>
            <Label htmlFor="owner-phone">{t('farm.owner.phone')}</Label>
            <Input id="owner-phone" type="tel" inputMode="tel" aria-invalid={Boolean(phoneError)} value={values.phone} onChange={set('phone')} />
            {phoneError ? <FieldError>{phoneError}</FieldError> : null}
          </div>
        </div>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">{t('common.cancel')}</Button>
          </DialogClose>
          <Button onClick={save} loading={updateFarm.isPending} loadingLabel={t('common.saving')}>
            {t('common.save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ArchiveDialog({
  open,
  onOpenChange,
  farm,
  entry,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  farm: Farm;
  entry: FarmCropEntry | null;
}) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const archiveCrop = useArchiveCrop(farm.id);

  const confirm = async () => {
    const cropId = entry ? cropEntryId(entry) : null;
    if (!cropId) return;
    try {
      await archiveCrop.mutateAsync(cropId);
      toast({ description: t('farm.crops.archived'), variant: 'success' });
      onOpenChange(false);
    } catch {
      toast({ description: t('errors.server'), variant: 'error' });
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('farm.crops.archiveTitle')}</DialogTitle>
          <DialogDescription>{t('farm.crops.archiveBody')}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">{t('common.cancel')}</Button>
          </DialogClose>
          <Button variant="danger" onClick={confirm} loading={archiveCrop.isPending} loadingLabel={t('common.saving')}>
            {t('farm.crops.archive')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function FarmCropsSection({ farm }: { farm: Farm }) {
  const { t, i18n } = useTranslation();
  const [editorEntry, setEditorEntry] = useState<FarmCropEntry | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [ownerOpen, setOwnerOpen] = useState(false);
  const [archiveEntry, setArchiveEntry] = useState<FarmCropEntry | null>(null);
  const crops = displayCrops(farm);

  const openEditor = (entry: FarmCropEntry | null) => {
    setEditorEntry(entry);
    setEditorOpen(true);
  };

  return (
    <section aria-labelledby="farm-crops" className="mb-5">
      <div className="mb-3 flex items-center gap-2">
        <span className="icon-tile h-9 w-9 bg-primary-soft text-primary ring-1 ring-primary/15">
          <Sprout className="h-4 w-4" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="farm-crops" className="text-xl">
            {t('farm.crops.title')}
          </h2>
        </div>
        <Button onClick={() => openEditor(null)}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          {t('farm.crops.add')}
        </Button>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-border/80 bg-card px-4 py-3 text-sm shadow-xs">
        <span className="flex items-center gap-1.5">
          <User className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          <span className="text-muted-foreground">{t('farm.owner.name')}</span>
          <span className="font-semibold">{farm.ownerName ?? t('common.notAvailable')}</span>
        </span>
        <span className="flex items-center gap-1.5">
          <Phone className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          <span className="text-muted-foreground">{t('farm.owner.phone')}</span>
          <span className="font-semibold">
            {farm.ownerPhone ? formatPhone(farm.ownerPhone) : t('common.notAvailable')}
          </span>
        </span>
        <Button variant="ghost" size="sm" onClick={() => setOwnerOpen(true)}>
          <Pencil className="h-4 w-4" aria-hidden="true" />
          {t('common.edit')}
        </Button>
      </div>

      {crops.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border bg-card/60 px-4 py-3 text-sm text-muted-foreground">
          {t('farm.crops.empty')}
        </p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {crops.map((display, index) => {
            const entry = display.entry;
            const id = display.id;
            const taskDays = daysUntil(entry.nextTask?.date);
            const harvestDays = daysUntil(entry.expectedHarvestDate);
            const taskText = countdownText(t, taskDays, i18n.language);
            const body = (
              <>
                <div className="flex items-start gap-3">
                  <CropImage cropName={entry.name} alt={entry.name} className="h-11 w-11" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-base font-bold">
                      {entry.name}
                      {entry.variety ? (
                        <span className="ms-1.5 text-xs font-semibold text-muted-foreground">({entry.variety})</span>
                      ) : null}
                    </p>
                    <p className="truncate text-xs text-muted-foreground" title={farm.name}>{farm.name}</p>
                  </div>
                  {entry.stage ? <CropStageBadge stage={entry.stage} className="shrink-0" /> : null}
                  {display.legacy ? (
                    <Badge variant="secondary" className="shrink-0">
                      {t('farm.crops.legacyBadge')}
                    </Badge>
                  ) : null}
                </div>
                <dl className="mt-3 space-y-1.5 text-sm">
                  {entry.areaValue !== undefined && entry.areaValue !== null ? (
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-muted-foreground">{t('farm.crops.area')}</dt>
                      <dd className="font-semibold">
                        {formatNumber(entry.areaValue, i18n.language, { maximumFractionDigits: 10 })}{' '}
                        {t(`units.${entry.areaUnit ?? 'decimal'}`)}
                      </dd>
                    </div>
                  ) : null}
                  {entry.plantingDate ? (
                    <div className="flex items-center justify-between gap-2">
                      <dt className="flex items-center gap-1 text-muted-foreground">
                        <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
                        {t('common.plantingDate')}
                      </dt>
                      <dd className="font-semibold">{formatDate(entry.plantingDate, i18n.language)}</dd>
                    </div>
                  ) : null}
                  {entry.nextTask ? (
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-muted-foreground">
                        {t('myCrops.nextTask', { task: t(`cropTask.${entry.nextTask.type}`) })}
                      </dt>
                      <dd
                        className={cn(
                          'font-semibold',
                          taskDays !== null && taskDays < 0 ? 'text-danger' : undefined,
                        )}
                      >
                        {taskText ?? t('common.notAvailable')}
                      </dd>
                    </div>
                  ) : null}
                  {harvestDays !== null ? (
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-muted-foreground">{t('myCrops.harvest')}</dt>
                      <dd className="font-semibold">
                        {harvestDays < 0
                          ? t('myCrops.overdueBy', { value: formatNumber(-harvestDays, i18n.language) })
                          : harvestDays === 0
                            ? t('myCrops.dueToday')
                            : t('myCrops.harvestIn', { value: formatNumber(harvestDays, i18n.language) })}
                      </dd>
                    </div>
                  ) : null}
                </dl>
                <p className="mt-2 text-2xs text-muted-foreground">{t('myCrops.disclaimer')}</p>
              </>
            );
            return (
              <Card key={id ?? `${entry.name}-${index}`}>
                <CardContent className="p-4">
                  {id ? (
                    <Link to={`/app/farms/${farm.id}/crops/${id}`} className="block">
                      {body}
                    </Link>
                  ) : (
                    body
                  )}
                  {display.legacy ? null : (
                    <div className="mt-3 flex gap-2">
                      <Button variant="outline" size="sm" onClick={() => openEditor(entry)}>
                        <Pencil className="h-4 w-4" aria-hidden="true" />
                        {t('common.edit')}
                      </Button>
                      <Button variant="outline" size="sm" onClick={() => setArchiveEntry(entry)}>
                        <Archive className="h-4 w-4" aria-hidden="true" />
                        {t('farm.crops.archive')}
                      </Button>
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {farm.cropHistory && farm.cropHistory.length > 0 ? (
        <div className="mt-4">
          <CollapsibleSection
            title={t('farm.history.title')}
            icon={<History className="h-4 w-4" aria-hidden="true" />}
          >
            <ul className="space-y-2">
              {farm.cropHistory.map((archived, index) => (
                <li
                  key={`${archived.name}-${archived.year}-${index}`}
                  className="rounded-xl border border-border/70 bg-card px-3 py-2 text-sm"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold">
                      {archived.name}
                      {archived.variety ? (
                        <span className="ms-1.5 text-xs font-semibold text-muted-foreground">({archived.variety})</span>
                      ) : null}
                    </span>
                    <span className="text-muted-foreground">
                      {t('farm.history.seasonLabel')}: {t(`season.${archived.season}`)} ·{' '}
                      {formatNumber(archived.year, i18n.language, { useGrouping: false })}
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                    {archived.areaValue !== undefined && archived.areaValue !== null ? (
                      <span>
                        {t('farm.crops.area')}:{' '}
                        {formatNumber(archived.areaValue, i18n.language, {
                          maximumFractionDigits: 10,
                        })}{' '}
                        {t(`units.${archived.areaUnit ?? 'decimal'}`)}
                      </span>
                    ) : null}
                    {archived.plantingDate ? (
                      <span>
                        {t('common.plantingDate')}: {formatDate(archived.plantingDate, i18n.language)}
                      </span>
                    ) : null}
                    <span>
                      {t('farm.history.harvestedOn')}: {formatDate(archived.harvestDate, i18n.language)}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          </CollapsibleSection>
        </div>
      ) : null}

      <CropEditorDialog open={editorOpen} onOpenChange={setEditorOpen} farm={farm} entry={editorEntry} />
      <OwnerDialog open={ownerOpen} onOpenChange={setOwnerOpen} farm={farm} />
      <ArchiveDialog
        open={archiveEntry !== null}
        onOpenChange={(open) => {
          if (!open) setArchiveEntry(null);
        }}
        farm={farm}
        entry={archiveEntry}
      />
    </section>
  );
}
