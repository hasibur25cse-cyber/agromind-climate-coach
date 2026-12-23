import { useState, type FormEvent } from 'react';
import { CropStageBadge } from '@/components/domain/CropStageBadge';
import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeft,
  Bug,
  CalendarDays,
  ClipboardList,
  CloudSun,
  Lightbulb,
  Plus,
  Ruler,
  Sprout,
  Trash2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input, Select, Textarea } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ErrorState, InlineSkeleton, PageHeader, PageSkeleton } from '@/components/common/States';
import { RiskBadge } from '@/components/common/RiskBadge';
import { useAddCropCareLog, useCropCareLog, useDeleteCropCareLog, useFarm, useRisk } from '@/api/hooks';
import type { CareLogType, RiskItem } from '@/api/types';
import { usePageTitle } from '@/hooks/usePageTitle';
import { useToast } from '@/providers/ToastProvider';
import { daysUntil, formatDate, formatNumber } from '@/lib/utils';
import { cropEntryId } from '@/lib/crops';
import { cropImagePath } from '@/components/domain/CropImage';
import { countdownText } from './MyCropsSections';

const CARE_TYPES: CareLogType[] = ['fertilizer', 'irrigation', 'pesticide', 'observation', 'other'];

/** Local-date yyyy-mm-dd for a date input (today by default). */
function todayInputValue(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function diseaseNoteKey(risks: RiskItem[], stage?: string | null): string {
  const heavyRain = risks.find((risk) => risk.riskType === 'heavy_rain');
  if (heavyRain && (heavyRain.level === 'moderate' || heavyRain.level === 'high')) {
    return 'cropDetail.disease.heavyRain';
  }
  const heat = risks.find((risk) => risk.riskType === 'heat');
  if (heat && heat.level === 'high') return 'cropDetail.disease.heat';
  const drought = risks.find((risk) => risk.riskType === 'drought');
  if (drought && drought.level === 'high') return 'cropDetail.disease.drought';
  if (stage === 'flowering' || stage === 'ripening') return 'cropDetail.disease.sensitiveStage';
  return 'cropDetail.disease.low';
}

export default function CropDetailPage() {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const { farmId, cropId } = useParams();
  const farmQuery = useFarm(farmId);
  const farm = farmQuery.data;
  const entry = farm?.crops?.find((candidate) => cropEntryId(candidate) === cropId);
  usePageTitle(entry?.name ?? t('cropDetail.title'));
  const riskQuery = useRisk(farmId, { enabled: Boolean(farmId) });
  const risks = riskQuery.data?.risks ?? [];
  const careLogQuery = useCropCareLog(farmId, cropId);
  const addCareLog = useAddCropCareLog(farmId ?? '', cropId ?? '');
  const deleteCareLog = useDeleteCropCareLog(farmId ?? '', cropId ?? '');
  const [careType, setCareType] = useState<CareLogType>('fertilizer');
  const [careDate, setCareDate] = useState(todayInputValue());
  const [careNote, setCareNote] = useState('');

  if (farmQuery.isPending) return <PageSkeleton />;

  if (farmQuery.isError || !farm || !entry) {
    return (
      <div className="space-y-4">
        <Link to={farmId ? `/app/farms/${farmId}` : '/app'} className="link-strong inline-flex items-center gap-1 text-sm">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          {t('cropDetail.backToFarm')}
        </Link>
        <ErrorState title={t('cropDetail.notFoundTitle')} description={t('cropDetail.notFoundBody')} />
      </div>
    );
  }

  const notableRisks = risks.filter((risk) => risk.level === 'moderate' || risk.level === 'high');
  const highRisks = risks.filter((risk) => risk.level === 'high');
  const topHighRisk =
    highRisks.length > 0
      ? highRisks.reduce((top, risk) => ((risk.score ?? 0) > (top.score ?? 0) ? risk : top))
      : undefined;

  const recommendations: string[] = [];
  const taskDays = entry.nextTask ? daysUntil(entry.nextTask.date) : null;
  if (entry.nextTask && taskDays !== null) {
    const task = t(`cropTask.${entry.nextTask.type}`);
    if (taskDays < 0) {
      recommendations.push(t('cropDetail.reco.taskOverdue', { task, value: formatNumber(-taskDays, i18n.language) }));
    } else if (taskDays === 0) {
      recommendations.push(t('cropDetail.reco.taskToday', { task }));
    } else if (taskDays <= 3) {
      recommendations.push(t('cropDetail.reco.taskSoon', { task, value: formatNumber(taskDays, i18n.language) }));
    } else {
      recommendations.push(
        t('cropDetail.reco.taskPlanned', { task, date: formatDate(entry.nextTask.date, i18n.language) }),
      );
    }
  } else {
    recommendations.push(t('cropDetail.reco.noTask'));
  }
  if (topHighRisk) {
    recommendations.push(
      t('cropDetail.reco.highRiskCaution', { risk: t(`riskType.${topHighRisk.riskType}`) }),
    );
  }
  if (entry.stage) {
    recommendations.push(t(`cropDetail.stageTip.${entry.stage}`));
  }

  const harvestDays = daysUntil(entry.expectedHarvestDate);
  const harvestText = harvestDays !== null ? countdownText(t, harvestDays, i18n.language) : null;
  const cropBanner = cropImagePath(null, entry.name);

  const submitCareLog = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    try {
      await addCareLog.mutateAsync({
        type: careType,
        date: careDate,
        note: careNote.trim() ? careNote.trim() : undefined,
      });
      toast({ description: t('cropDetail.careAdded'), variant: 'success' });
      setCareNote('');
      setCareDate(todayInputValue());
    } catch {
      toast({ description: t('errors.server'), variant: 'error' });
    }
  };

  const handleDeleteCareLog = async (logId: string) => {
    if (!logId) return;
    try {
      await deleteCareLog.mutateAsync(logId);
    } catch {
      toast({ description: t('errors.server'), variant: 'error' });
    }
  };

  return (
    <div className="space-y-5">
      <Link to={`/app/farms/${farm.id}`} className="link-strong inline-flex items-center gap-1 text-sm">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        {t('cropDetail.backToFarm')}
      </Link>
      {cropBanner ? (
        <img
          src={cropBanner}
          alt={entry.name}
          className="h-40 w-full rounded-2xl object-cover shadow-sm sm:h-52"
        />
      ) : null}
      <PageHeader
        title={entry.name}
        description={t('cropDetail.subtitle', { farm: farm.name })}
        eyebrow={entry.variety ?? undefined}
      />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="flex items-center gap-3 p-4">
            <span className="icon-tile h-10 w-10 shrink-0 bg-tab-advice-soft text-tab-advice ring-1 ring-tab-advice/15">
              <Sprout className="h-5 w-5" aria-hidden="true" />
            </span>
            <span>
              <span className="block text-xs text-muted-foreground">{t('farm.crops.stage')}</span>
              <span className="mt-1 block">
                <CropStageBadge stage={entry.stage} />
              </span>
            </span>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center gap-3 p-4">
            <span className="icon-tile h-10 w-10 shrink-0 bg-tab-rotation-soft text-tab-rotation ring-1 ring-tab-rotation/15">
              <Ruler className="h-5 w-5" aria-hidden="true" />
            </span>
            <span>
              <span className="block text-xs text-muted-foreground">{t('farm.crops.area')}</span>
              <span className="block text-sm font-bold">
                {entry.areaValue !== undefined && entry.areaValue !== null
                  ? `${formatNumber(entry.areaValue, i18n.language, { maximumFractionDigits: 10 })} ${t(`units.${entry.areaUnit ?? 'decimal'}`)}`
                  : t('common.notAvailable')}
              </span>
            </span>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center gap-3 p-4">
            <span className="icon-tile h-10 w-10 shrink-0 bg-tab-risk-soft text-tab-risk ring-1 ring-tab-risk/15">
              <CalendarDays className="h-5 w-5" aria-hidden="true" />
            </span>
            <span>
              <span className="block text-xs text-muted-foreground">{t('common.plantingDate')}</span>
              <span className="block text-sm font-bold">
                {entry.plantingDate ? formatDate(entry.plantingDate, i18n.language) : t('common.notAvailable')}
              </span>
            </span>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center gap-3 p-4">
            <span className="icon-tile h-10 w-10 shrink-0 bg-tab-fertilizer-soft text-tab-fertilizer ring-1 ring-tab-fertilizer/15">
              <CalendarDays className="h-5 w-5" aria-hidden="true" />
            </span>
            <span>
              <span className="block text-xs text-muted-foreground">{t('myCrops.harvest')}</span>
              <span className="block text-sm font-bold">{harvestText ?? t('common.notAvailable')}</span>
            </span>
          </CardContent>
        </Card>
      </div>
      <p className="text-2xs text-muted-foreground">{t('myCrops.disclaimer')}</p>
      {entry.nextTask ? (
        <Card>
          <CardHeader>
            <CardTitle>{t('myCrops.nextTask', { task: t(`cropTask.${entry.nextTask.type}`) })}</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm font-semibold">
              {taskDays !== null ? countdownText(t, taskDays, i18n.language) ?? t('common.notAvailable') : t('common.notAvailable')}
            </p>
            {entry.nextTask.note ? (
              <p className="mt-1 text-sm text-muted-foreground">{entry.nextTask.note}</p>
            ) : null}
            <p className="mt-2 text-xs text-muted-foreground">{t('extras.reminderHint')}</p>
          </CardContent>
        </Card>
      ) : null}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <CloudSun className="h-5 w-5" aria-hidden="true" />
            {t('cropDetail.alertsTitle')}
          </CardTitle>
        </CardHeader>
        <CardContent>
          {riskQuery.isPending ? (
            <InlineSkeleton lines={3} />
          ) : notableRisks.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t('cropDetail.alertsNone')}</p>
          ) : (
            <ul className="space-y-3">
              {notableRisks.map((risk) => (
                <li key={risk.riskType} className="flex items-start gap-3">
                  <RiskBadge level={risk.level} />
                  <div>
                    <p className="text-sm font-bold">{t(`riskType.${risk.riskType}`)}</p>
                    <p className="text-sm text-muted-foreground">{t(`cropDetail.prep.${risk.riskType}`)}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 text-2xs text-muted-foreground">{t('myCrops.disclaimer')}</p>
        </CardContent>
      </Card>
      <div className="grid gap-3 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Bug className="h-5 w-5" aria-hidden="true" />
              {t('cropDetail.diseaseTitle')}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm">{t(diseaseNoteKey(risks, entry.stage))}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Lightbulb className="h-5 w-5" aria-hidden="true" />
              {t('cropDetail.recoTitle')}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="list-disc space-y-1.5 ps-5 text-sm">
              {recommendations.map((recommendation, index) => (
                <li key={index}>{recommendation}</li>
              ))}
            </ul>
            <p className="mt-3 text-2xs text-muted-foreground">{t('myCrops.disclaimer')}</p>
          </CardContent>
        </Card>
      </div>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ClipboardList className="h-5 w-5" aria-hidden="true" />
            {t('cropDetail.careTitle')}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <form className="mb-4 grid gap-3 sm:grid-cols-[1fr_1fr_2fr_auto] sm:items-end" onSubmit={submitCareLog}>
            <div>
              <Label htmlFor="care-type">{t('cropDetail.careType')}</Label>
              <Select
                id="care-type"
                value={careType}
                onChange={(event) => setCareType(event.target.value as CareLogType)}
              >
                {CARE_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {t(`careType.${type}`)}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="care-date">{t('cropDetail.careDate')}</Label>
              <Input id="care-date" type="date" value={careDate} onChange={(event) => setCareDate(event.target.value)} />
            </div>
            <div>
              <Label htmlFor="care-note">{t('cropDetail.careNote')}</Label>
              <Textarea
                id="care-note"
                placeholder={t('cropDetail.careNotePlaceholder')}
                value={careNote}
                onChange={(event) => setCareNote(event.target.value)}
              />
            </div>
            <Button type="submit" loading={addCareLog.isPending} loadingLabel={t('common.saving')}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              {t('cropDetail.careAdd')}
            </Button>
          </form>
          {careLogQuery.isPending ? (
            <InlineSkeleton lines={3} />
          ) : careLogQuery.isError ? (
            <p className="text-sm text-muted-foreground">{t('cropDetail.careLoadError')}</p>
          ) : (careLogQuery.data ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">{t('cropDetail.careEmpty')}</p>
          ) : (
            <ul className="space-y-2">
              {(careLogQuery.data ?? []).map((log) => (
                <li
                  key={log.id ?? log._id ?? log.createdAt}
                  className="flex items-start gap-3 rounded-xl border border-border/70 bg-card px-3 py-2"
                >
                  <Badge variant="secondary" className="mt-0.5 shrink-0">
                    {t(`careType.${log.type}`)}
                  </Badge>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs text-muted-foreground">{formatDate(log.date, i18n.language)}</p>
                    {log.note ? <p className="text-sm">{log.note}</p> : null}
                  </div>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={t('common.delete')}
                    onClick={() => handleDeleteCareLog(log.id ?? log._id ?? '')}
                    loading={deleteCareLog.isPending}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
