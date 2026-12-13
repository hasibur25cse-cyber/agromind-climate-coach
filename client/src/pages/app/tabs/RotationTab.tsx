import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Leaf,
  Plus,
  RefreshCw,
  Sprout,
  Trash2,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  EvidenceLabel,
  Farm,
  IrrigationAccess,
  MachineryAccess,
  ReliabilityLabel,
  RotationEvaluation,
  RotationEvidenceCard,
  RotationOutcome,
  RotationPlan,
  RotationPriority,
  RotationScenarioResult,
  RotationScorecard,
  RotationScorecardAxis,
  RotationSequenceItem,
  RotationSuggestion,
} from '@/api/types';
import {
  useCreateRotationPlan,
  useEvaluateRotation,
  useRotationEvaluation,
  useRotationExport,
  useRotationPlans,
  useRotationScenario,
  useSuggestRotation,
} from '@/api/hooks';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Alert } from '@/components/ui/alert';
import { Input, Select } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { CollapsibleSection } from '@/components/common/CollapsibleSection';
import { SearchableSelect } from '@/components/common/SearchableSelect';
import { ErrorState, MotivatingEmpty, StatsSkeleton } from '@/components/common/States';
import { SummaryBanner } from '@/components/common/SummaryBanner';
import { RemoteSensingNote } from '@/components/domain/RemoteSensingNote';
import { CropImage } from '@/components/domain/CropImage';
import { formatDateTime, formatNumber } from '@/lib/utils';
import { useToast } from '@/providers/ToastProvider';

const CROP_KEYS = [
  'rice',
  'wheat',
  'maize',
  'lentil',
  'mungbean',
  'potato',
  'groundnut',
  'soybean',
  'sunflower',
  'tomato',
  'onion',
  'cabbage',
] as const;
const PRIORITIES: RotationPriority[] = ['max_yield', 'save_water', 'improve_soil', 'reduce_cost'];
const IRRIGATION_ACCESS: IrrigationAccess[] = ['full', 'limited', 'rainfed'];
const MACHINERY: MachineryAccess[] = ['available', 'not_available'];

const EVIDENCE_KEY: Record<EvidenceLabel, string> = {
  'NASA observation': 'nasaObservation',
  'NASA-derived model': 'nasaDerivedModel',
  'research/extension source': 'researchSource',
  'farmer-provided': 'farmerProvided',
  assumption: 'assumption',
};

function reliabilityVariant(label: ReliabilityLabel): 'success' | 'warning' | 'danger' {
  if (label === 'high') return 'success';
  if (label === 'medium') return 'warning';
  return 'danger';
}

function outcomeVariant(outcome: RotationOutcome): 'success' | 'warning' | 'danger' {
  if (outcome === 'held') return 'success';
  if (outcome === 'at_risk') return 'warning';
  return 'danger';
}

function monthLabel(month: number, language: string): string {
  return new Intl.DateTimeFormat(language === 'bn' ? 'bn-BD' : 'en-US', {
    month: 'short',
  }).format(new Date(2025, month - 1, 1));
}

function cropLabel(t: (key: string, options?: Record<string, unknown>) => string, cropKey?: string): string {
  if (!cropKey) return '-';
  return t(`rotation.crop.${cropKey}`, { defaultValue: cropKey });
}

function matchCropKey(
  t: (key: string, options?: Record<string, unknown>) => string,
  value: string,
): string | undefined {
  const normalized = value.trim().toLowerCase();
  return CROP_KEYS.find(
    (key) => key === normalized || cropLabel(t, key).trim().toLowerCase() === normalized,
  );
}

function SequenceChips({
  sequence,
  language,
  t,
}: {
  sequence: RotationSequenceItem[];
  language: string;
  t: (key: string, options?: Record<string, unknown>) => string;
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {sequence.map((item, index) => (
        <Badge key={`${item.cropName}-${index}`} variant="outline" className="gap-1.5 py-1 pe-2.5 ps-1">
          <CropImage
            cropKey={item.cropKey}
            cropName={item.cropName}
            alt={cropLabel(t, item.cropKey)}
            className="h-11 w-11 rounded-full ring-1 ring-border"
          />
          {cropLabel(t, item.cropKey)} · {monthLabel(item.startMonth, language)}–
          {monthLabel(item.endMonth, language)}
        </Badge>
      ))}
    </div>
  );
}

function EvidenceCard({ card, t }: { card: RotationEvidenceCard; t: (key: string) => string }) {
  return (
    <div className="rounded-xl border border-border/70 bg-card/55 p-3.5 shadow-xs">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="secondary" className="text-2xs">
          {t(`rotation.evidence.${EVIDENCE_KEY[card.label] ?? 'assumption'}`)}
        </Badge>
        <p className="text-sm font-semibold">{card.title}</p>
      </div>
      <p className="mt-1.5 text-xs leading-5 text-muted-foreground">{card.detail}</p>
      {card.sourceUrl ? (
        <a
          href={card.sourceUrl}
          target="_blank"
          rel="noreferrer"
          className="mt-1.5 inline-block text-xs font-semibold text-primary underline-offset-4 hover:underline"
        >
          {card.sourceName ?? card.sourceUrl}
        </a>
      ) : null}
      {card.localVerificationRisk ? (
        <p className="mt-2 rounded-lg border border-warning/10 bg-warning-soft/50 p-2 text-2xs leading-5 text-muted-foreground">
          {card.localVerificationRisk}
        </p>
      ) : null}
    </div>
  );
}

function DataGapList({ gaps, t }: { gaps: string[]; t: (key: string, options?: Record<string, unknown>) => string }) {
  if (gaps.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-1.5">
      {gaps.map((gap) => (
        <Badge key={gap} variant="outline" className="text-2xs">
          {t(`rotation.dataGap.${gap}`, { defaultValue: gap })}
        </Badge>
      ))}
    </div>
  );
}

function SuggestionCard({
  suggestion,
  onCreate,
  creating,
  language,
  t,
}: {
  suggestion: RotationSuggestion;
  onCreate: (suggestion: RotationSuggestion) => void;
  creating: boolean;
  language: string;
  t: (key: string, options?: Record<string, unknown>) => string;
}) {
  return (
    <div className="premium-card-hover rounded-2xl border border-border/70 border-s-[3px] border-s-primary/35 bg-card/55 p-4 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm font-bold">
              {language === 'bn' && suggestion.nameBn ? suggestion.nameBn : suggestion.name}
            </p>
            {suggestion.baseline ? (
              <Badge variant="secondary">{t('rotation.baseline')}</Badge>
            ) : null}
          </div>
          <div className="mt-2">
            <SequenceChips sequence={suggestion.sequence} language={language} t={t} />
          </div>
        </div>
        <Button size="sm" variant="outline" onClick={() => onCreate(suggestion)} loading={creating}>
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          {t('rotation.createThis')}
        </Button>
      </div>

      <div className="mt-3 flex flex-wrap gap-1.5">
        <Badge variant="outline">{t('rotation.cropsPerYear', { count: suggestion.cropsPerYear })}</Badge>
        <Badge variant="outline">
          {t('rotation.waterDemand')}: {formatNumber(suggestion.waterDemandScore, language)}
        </Badge>
        <Badge variant="outline">
          {t('rotation.soilBenefit')}: {formatNumber(suggestion.soilBenefit, language)}
        </Badge>
        <Badge variant="outline">
          {t('rotation.irrigationDependence')}: {formatNumber(suggestion.irrigationDependence, language)}
        </Badge>
      </div>

      <p className="mt-2 text-xs leading-5 text-muted-foreground">
        {language === 'bn' ? suggestion.rationaleBn : suggestion.rationaleEn}
      </p>

      <div className="mt-3 space-y-2">
        {suggestion.evidence.map((card) => (
        <CollapsibleSection
            key={card.id}
          title={t('rotation.evidenceTitle')}
          className="mt-3 shadow-none"
      >
          <EvidenceCard key={card.id} card={card} t={t        } />
        </CollapsibleSection>
  ))}
      </div>

      {suggestion.dataGaps.length > 0 ? (
        <div className="mt-3">
          <DataGapList gaps={suggestion.dataGaps} t={t} />
        </div>
      ) : null}
    </div>
  );
}

function WaterBudgetTable({ evaluation, language, t }: { evaluation: RotationEvaluation; language: string; t: (key: string) => string }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-sm">
        <thead>
          <tr className="border-b border-border text-start text-xs text-muted-foreground">
            <th className="py-2 pe-3 text-start font-semibold">{t('rotation.cropName')}</th>
            <th className="py-2 pe-3 text-start font-semibold">{t('rotation.months')}</th>
            <th className="py-2 pe-3 text-end font-semibold">{t('rotation.rainfall')}</th>
            <th className="py-2 pe-3 text-end font-semibold">{t('rotation.waterNeed')}</th>
            <th className="py-2 pe-3 text-end font-semibold">{t('rotation.gap')}</th>
            <th className="py-2 pe-3 text-end font-semibold">{t('rotation.coverage')}</th>
            <th className="py-2 text-start font-semibold">Kc</th>
          </tr>
        </thead>
        <tbody>
          {evaluation.waterBudget.map((budget) => (
            <tr key={budget.cropKey} className="border-b border-border/60 align-top">
              <td className="py-2.5 pe-3 font-semibold">
                <span className="flex items-center gap-2">
                  <CropImage
                    cropKey={budget.cropKey}
                    cropName={budget.cropName}
                    alt={budget.cropName}
                    className="h-14 w-14 rounded-lg ring-1 ring-border"
                  />
                  {budget.cropName}
                </span>
              </td>
              <td className="py-2.5 pe-3 text-muted-foreground">
                {budget.growingMonths.map((month) => monthLabel(month, language)).join(', ')}
              </td>
              <td className="py-2.5 pe-3 text-end tabular-nums">{formatNumber(budget.rainfallMm, language)}</td>
              <td className="py-2.5 pe-3 text-end tabular-nums">{formatNumber(budget.waterNeedMm, language)}</td>
              <td className="py-2.5 pe-3 text-end tabular-nums">{formatNumber(budget.gapMm, language)}</td>
              <td className="py-2.5 pe-3 text-end tabular-nums">
                {formatNumber(budget.coverageRatio * 100, language)}%
              </td>
              <td className="py-2.5">
                <span className="text-xs text-muted-foreground">
                  {budget.kcInitial} / {budget.kcMid} / {budget.kcEnd}
                </span>
                {budget.sourceUrl ? (
                  <a
                    href={budget.sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="ms-1 text-xs font-semibold text-primary underline-offset-4 hover:underline"
                  >
                    {t('common.source')}
                  </a>
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Scorecard({ scorecard, language, t }: { scorecard: RotationScorecard; language: string; t: (key: string) => string }) {
  const statusVariant = (axis: RotationScorecardAxis) => {
    if (axis.status === 'insufficient') return 'outline' as const;
    if (axis.status === 'assumption') return 'warning' as const;
    return 'secondary' as const;
  };

  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {scorecard.axes.map((axis) => (
        <div
          key={axis.id}
          className={`relative overflow-hidden rounded-xl border p-3.5 ${
            axis.status === 'assumption'
              ? 'border-warning/20 bg-gradient-to-br from-warning-soft/60 to-card'
              : axis.status === 'insufficient'
                ? 'border-dashed border-border bg-muted/20'
                : 'border-primary/15 bg-gradient-to-br from-primary-soft/50 to-card'
          }`}
        >
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm font-semibold">{t(`rotation.scorecard.axes.${axis.id}`)}</p>
            <Badge variant={statusVariant(axis)} className="text-2xs">
              {t(`rotation.scorecard.status.${axis.status}`)}
            </Badge>
          </div>
          <p className="metric-value mt-2 text-2xl leading-tight">
            {language === 'bn' ? axis.displayBn : axis.displayEn}
          </p>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">
            {language === 'bn' ? axis.detailBn : axis.detailEn}
          </p>
          {axis.sourceUrl ? (
            <a
              href={axis.sourceUrl}
              target="_blank"
              rel="noreferrer"
              className="mt-1 inline-block text-xs font-semibold text-primary underline-offset-4 hover:underline"
            >
              {axis.sourceName}
            </a>
          ) : null}
        </div>
      ))}
    </div>
  );
}

function ScenarioLab({
  farmId,
  plan,
  baseline,
  language,
  t,
}: {
  farmId: string;
  plan: RotationPlan;
  baseline: RotationEvaluation;
  language: string;
  t: (key: string, options?: Record<string, unknown>) => string;
}) {
  const scenario = useRotationScenario(farmId);
  const [rainfall, setRainfall] = useState(0);
  const [temperature, setTemperature] = useState(0);
  const [result, setResult] = useState<RotationScenarioResult | null>(null);

  useEffect(() => {
    setResult(null);
    setRainfall(0);
    setTemperature(0);
  }, [plan.id]);

  const run = () => {
    scenario.mutate(
      { planId: plan.id, input: { rainfallChangePercent: rainfall, temperatureChangeC: temperature } },
      { onSuccess: (data) => setResult(data) },
    );
  };

  const hypothesis = result?.evaluation;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <TrendingUp className="h-4 w-4 text-tab-rotation" aria-hidden="true" />
          {t('rotation.scenario.title')}
        </CardTitle>
        <CardDescription>{t('rotation.scenario.hint')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="scenario-rainfall">{t('rotation.scenario.rainfall')}</Label>
              <span className="text-sm font-semibold tabular-nums">
                {rainfall > 0 ? '+' : ''}
                {rainfall}%
              </span>
            </div>
            <input
              id="scenario-rainfall"
              type="range"
              min={-50}
              max={50}
              step={5}
              value={rainfall}
              onChange={(event) => setRainfall(Number(event.target.value))}
              className="mt-2 w-full accent-primary"
            />
          </div>
          <div>
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="scenario-temperature">{t('rotation.scenario.temperature')}</Label>
              <span className="text-sm font-semibold tabular-nums">
                {temperature > 0 ? '+' : ''}
                {temperature}°C
              </span>
            </div>
            <input
              id="scenario-temperature"
              type="range"
              min={-5}
              max={5}
              step={0.5}
              value={temperature}
              onChange={(event) => setTemperature(Number(event.target.value))}
              className="mt-2 w-full accent-primary"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button onClick={run} loading={scenario.isPending}>
            {t('rotation.scenario.run')}
          </Button>
          <Button
            variant="outline"
            onClick={() => {
              setRainfall(0);
              setTemperature(0);
              setResult(null);
            }}
          >
            {t('rotation.scenario.reset')}
          </Button>
        </div>

        {scenario.isError ? <Alert variant="danger">{t('rotation.scenario.error')}</Alert> : null}

        {result && hypothesis ? (
          <div className="space-y-3">
            <Alert variant="warning">{language === 'bn' ? result.labelBn : result.labelEn}</Alert>
            <div className="grid gap-2 sm:grid-cols-3">
              <div className="rounded-xl border border-border/70 bg-gradient-to-br from-muted/50 to-card p-3">
                <p className="text-2xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">{t('rotation.reliabilityLabel')}</p>
                <p className="metric-value mt-1.5 text-lg">
                  {formatNumber(baseline.reliabilityScore * 100, language)}% →{' '}
                  {formatNumber(hypothesis.reliabilityScore * 100, language)}%
                </p>
              </div>
              <div className="rounded-xl border border-border/70 bg-gradient-to-br from-muted/50 to-card p-3">
                <p className="text-2xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">{t('rotation.waterCoverage')}</p>
                <p className="metric-value mt-1.5 text-lg">
                  {formatNumber(baseline.waterCoverage * 100, language)}% →{' '}
                  {formatNumber(hypothesis.waterCoverage * 100, language)}%
                </p>
              </div>
              <div className="rounded-xl border border-border/70 bg-gradient-to-br from-muted/50 to-card p-3">
                <p className="text-2xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">{t('rotation.scenario.yearsAtRisk')}</p>
                <p className="metric-value mt-1.5 text-lg">
                  {baseline.yearsAtRisk + baseline.yearsFailed} → {hypothesis.yearsAtRisk + hypothesis.yearsFailed}
                </p>
              </div>
            </div>
            <DataGapList gaps={hypothesis.dataGaps} t={t} />
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

function NdviChart({ evaluation, language, t }: { evaluation: RotationEvaluation; language: string; t: (key: string, options?: Record<string, unknown>) => string }) {
  const observations = evaluation.ndvi?.observations ?? [];

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Leaf className="h-4 w-4 text-success" aria-hidden="true" />
          {t('rotation.ndvi')}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-sm text-muted-foreground">
        {evaluation.ndvi?.available ? (
          <>
            <p>
              {t('rotation.ndviSummary', {
                composites: evaluation.ndvi.composites,
                mean: evaluation.ndvi.meanNdvi ?? '—',
                trend: evaluation.ndvi.trend ?? '—',
                start: evaluation.ndvi.startDate ?? '—',
                end: evaluation.ndvi.endDate ?? '—',
              })}
            </p>
            {observations.length > 0 ? (
              <div className="h-56 w-full rounded-xl border border-border/60 bg-card/50 p-2 text-foreground">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={observations} margin={{ top: 8, right: 12, left: -20, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="currentColor" opacity={0.15} />
                    <XAxis
                      dataKey="date"
                      tickFormatter={(value: string) => value.slice(2, 7)}
                      tick={{ fontSize: 11 }}
                      minTickGap={24}
                    />
                    <YAxis domain={[0, 1]} tick={{ fontSize: 11 }} width={40} />
                    <Tooltip
                      labelFormatter={(value) => String(value)}
                      formatter={(value: number) => [formatNumber(value, language), t('rotation.ndviChartValue')]}
                    />
                    <Legend />
                    <Line
                      type="monotone"
                      dataKey="ndvi"
                      name={t('rotation.ndviChartValue')}
                      stroke="#16a34a"
                      strokeWidth={2}
                      dot={{ r: 2 }}
                      connectNulls
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            ) : null}
            <RemoteSensingNote />
          </>
        ) : (
          <>
            <p>{t('rotation.ndviUnavailable')}</p>
            <RemoteSensingNote />
          </>
        )}
      </CardContent>
    </Card>
  );
}

function EvaluationPanel({
  farmId,
  plan,
  evaluation,
  onExport,
  exporting,
  language,
  t,
}: {
  farmId: string;
  plan: RotationPlan;
  evaluation: RotationEvaluation;
  onExport: () => void;
  exporting: boolean;
  language: string;
  t: (key: string, options?: Record<string, unknown>) => string;
}) {
  const reliability = t(`rotation.reliability.${evaluation.reliability}`);
  const confidence = t(`rotation.reliability.${evaluation.confidence}`);

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="premium-card-hover overflow-hidden">
          <div className="h-1 w-full bg-gradient-to-r from-primary/60 to-primary/10" aria-hidden="true" />
          <CardContent className="p-4 pt-3">
            <p className="text-2xs font-semibold uppercase tracking-[0.1em] text-muted-foreground">{t('rotation.reliabilityLabel')}</p>
            <div className="mt-2 flex items-center gap-2">
              <Badge variant={reliabilityVariant(evaluation.reliability)}>{reliability}</Badge>
              <span className="metric-value text-2xl">
                {formatNumber(evaluation.reliabilityScore * 100, language)}%
              </span>
            </div>
          </CardContent>
        </Card>
        <Card className="premium-card-hover overflow-hidden">
          <div className="h-1 w-full bg-gradient-to-r from-accent/60 to-accent/10" aria-hidden="true" />
          <CardContent className="p-4 pt-3">
            <p className="text-2xs font-semibold uppercase tracking-[0.1em] text-muted-foreground">{t('rotation.confidence')}</p>
            <div className="mt-2 flex items-center gap-2">
              <Badge variant={reliabilityVariant(evaluation.confidence)}>{confidence}</Badge>
            </div>
            <p className="mt-1.5 text-xs leading-5 text-muted-foreground">
              {t(`rotation.confidenceReason.${evaluation.confidenceReason}`, {
                defaultValue: evaluation.confidenceReason,
              })}
            </p>
          </CardContent>
        </Card>
        <Card className="premium-card-hover overflow-hidden">
          <div className="h-1 w-full bg-gradient-to-r from-success/60 to-success/10" aria-hidden="true" />
          <CardContent className="p-4 pt-3">
            <p className="text-2xs font-semibold uppercase tracking-[0.1em] text-muted-foreground">{t('rotation.cropYears')}</p>
            <p className="metric-value mt-2 text-2xl">
              {formatNumber(evaluation.yearsEvaluated, language)}
            </p>
            <p className="mt-1 text-xs leading-5 text-muted-foreground">
              {t('rotation.outcomeSummary', {
                held: evaluation.yearsHeld,
                atRisk: evaluation.yearsAtRisk,
                failed: evaluation.yearsFailed,
              })}
            </p>
          </CardContent>
        </Card>
        <Card className="premium-card-hover overflow-hidden">
          <div className="h-1 w-full bg-gradient-to-r from-warning/60 to-warning/10" aria-hidden="true" />
          <CardContent className="p-4 pt-3">
            <p className="text-2xs font-semibold uppercase tracking-[0.1em] text-muted-foreground">{t('rotation.waterCoverage')}</p>
            <p className="metric-value mt-2 text-2xl">
              {formatNumber(evaluation.waterCoverage * 100, language)}%
            </p>
            <p className="mt-1 text-xs leading-5 text-muted-foreground">{t('rotation.waterCoverageHint')}</p>
          </CardContent>
        </Card>
      </div>

      <Alert variant="info">{language === 'bn' ? evaluation.sensitivityNote.textBn : evaluation.sensitivityNote.textEn}</Alert>

      {evaluation.scorecard ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t('rotation.scorecard.title')}</CardTitle>
            <CardDescription>{t('rotation.scorecard.hint')}</CardDescription>
          </CardHeader>
          <CardContent>
            <Scorecard scorecard={evaluation.scorecard} language={language} t={t} />
          </CardContent>
        </Card>
      ) : null}

      <ScenarioLab farmId={farmId} plan={plan} baseline={evaluation} language={language} t={t} />

      <CollapsibleSection title={t('rotation.waterBudget')}>
      <WaterBudgetTable evaluation={evaluation} language={language} t={t} />
      </CollapsibleSection>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <AlertTriangle className="h-4 w-4 text-warning" aria-hidden="true" />
            {t('rotation.stressTest')}
          </CardTitle>
          <CardDescription>{t('rotation.stressTestHint')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {evaluation.cropStress.map((crop) => (
            <details key={crop.cropKey} className="rounded-lg border border-border/70 p-3">
              <summary className="flex cursor-pointer flex-wrap items-center gap-2 text-sm font-semibold">
                <Sprout className="h-4 w-4 text-primary" aria-hidden="true" />
                {crop.cropName}
                <Badge variant="success">{t('rotation.outcome.held')}: {crop.yearsHeld}</Badge>
                <Badge variant="warning">{t('rotation.outcome.at_risk')}: {crop.yearsAtRisk}</Badge>
                <Badge variant="danger">{t('rotation.outcome.failed')}: {crop.yearsFailed}</Badge>
                <span className="text-xs text-muted-foreground">
                  {t('rotation.yearsEvaluated', { count: crop.yearsEvaluated })}
                </span>
              </summary>
              <div className="mt-3 space-y-2">
                {crop.years
                  .filter((year) => year.evaluated && year.alertCount > 0)
                  .slice(-10)
                  .map((year) => (
                    <div key={year.year} className="rounded-md bg-muted/40 p-2">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-semibold">{year.year}</span>
                        <Badge variant={outcomeVariant(year.outcome)}>
                          {t(`rotation.outcome.${year.outcome}`)}
                        </Badge>
                        <span className="text-muted-foreground">
                          {t('rotation.alertsCount', { count: year.alertCount })}
                        </span>
                      </div>
                      <ul className="mt-1.5 space-y-1">
                        {year.alerts.map((alert, index) => (
                          <li key={`${alert.date}-${alert.riskType}-${index}`} className="text-xs text-muted-foreground">
                            {alert.date} · {t(`riskType.${alert.riskType}`, { defaultValue: alert.riskType })} ·{' '}
                            {t(`riskLevel.${alert.level}`, { defaultValue: alert.level })}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                {crop.years.every((year) => !year.evaluated || year.alertCount === 0) ? (
                  <p className="text-xs text-muted-foreground">{t('rotation.noStressAlerts')}</p>
                ) : null}
              </div>
            </details>
          ))}
        </CardContent>
      </Card>

      {evaluation.gapPeriods.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t('rotation.gapPeriods')}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {evaluation.gapPeriods.map((gap) => (
              <div key={gap.cropKey} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span className="font-semibold">{gap.cropName}</span>
                <span className="text-muted-foreground">
                  {gap.months.map((month) => monthLabel(month, language)).join(', ')} ·{' '}
                  {formatNumber(gap.gapMm, language)} mm
                </span>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}

      <NdviChart evaluation={evaluation} language={language} t={t} />

      <CollapsibleSection title={t('rotation.evidenceTitle')}>
      {evaluation.evidenceCards.map((card) => (
        <EvidenceCard key={card.id} card={card} t={t} />
      ))}
      </CollapsibleSection>

      <CollapsibleSection
          title={t('rotation.dataGaps')}
        description={t('rotation.dataGapsHint')}
    >
      <DataGapList gaps={evaluation.dataGaps} t={t} />
      </CollapsibleSection>

      <CollapsibleSection title={t('rotation.sources')}>
      {evaluation.dataSources.map((source) => (
        <div key={`${source.name}-${source.url ?? ''}`} className="text-xs text-muted-foreground">
          {source.url ? (
            <a
              href={source.url}
              target="_blank"
              rel="noreferrer"
              className="font-semibold text-primary underline-offset-4 hover:underline"
            >
              {source.name}
            </a>
          ) : (
            <span className="font-semibold">{source.name}</span>
          )}
          {source.retrievedAt ? ` · ${formatDateTime(String(source.retrievedAt), language)}` : ''}
        </div>
      ))}
      </CollapsibleSection>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          {t('rotation.evaluatedAt', { date: formatDateTime(evaluation.evaluatedAt, language) })}
        </p>
        <Button variant="outline" size="sm" onClick={onExport} loading={exporting}>
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          {t('rotation.exportJson')}
        </Button>
      </div>
    </div>
  );
}

export function RotationTab({ farm }: { farm: Farm }) {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const { toast } = useToast();

  const plansQuery = useRotationPlans(farm.id);
  const suggestMutation = useSuggestRotation(farm.id);
  const createMutation = useCreateRotationPlan(farm.id);
  const evaluateMutation = useEvaluateRotation(farm.id);
  const exportMutation = useRotationExport(farm.id);

  const [priority, setPriority] = useState<RotationPriority>('max_yield');
  const [irrigationAccess, setIrrigationAccess] = useState<IrrigationAccess | ''>('');
  const [machinery, setMachinery] = useState<MachineryAccess | ''>('');
  const [suggestions, setSuggestions] = useState<Awaited<ReturnType<typeof suggestMutation.mutateAsync>> | null>(
    null,
  );

  const [planName, setPlanName] = useState('');
  const [rows, setRows] = useState<RotationSequenceItem[]>([
    { cropName: 'rice', cropKey: 'rice', startMonth: 7, endMonth: 10 },
  ]);

  const [selectedPlanId, setSelectedPlanId] = useState<string | null>(null);
  const [evaluatingPlanId, setEvaluatingPlanId] = useState<string | null>(null);

  const selectedPlan = useMemo(
    () => plansQuery.data?.find((plan) => plan.id === selectedPlanId) ?? null,
    [plansQuery.data, selectedPlanId],
  );
  const evaluationQuery = useRotationEvaluation(
    farm.id,
    selectedPlanId ?? undefined,
    Boolean(selectedPlanId),
  );
  const suggestionCrop = suggestions?.baseline?.sequence[0]?.cropKey;
  const planCrop = plansQuery.data?.[0]?.sequence[0]?.cropKey;
  let rotationSummary = t('summary.rotation.empty');
  if (suggestionCrop) {
    rotationSummary = t('summary.rotation.suggestion', { crop: cropLabel(t, suggestionCrop) });
  } else if (planCrop) {
    rotationSummary = t('summary.rotation.plan', { crop: cropLabel(t, planCrop) });
  }

  const handleSuggest = async () => {
    try {
      const data = await suggestMutation.mutateAsync({
        priority,
        irrigationAccess: irrigationAccess || undefined,
        machinery: machinery || undefined,
      });
      setSuggestions(data);
    } catch {
      toast({ description: t('rotation.suggestError'), variant: 'error' });
    }
  };

  const createFromSuggestion = async (suggestion: RotationSuggestion) => {
    try {
      const created = await createMutation.mutateAsync({
        name: language === 'bn' && suggestion.nameBn ? suggestion.nameBn : suggestion.name,
        sequence: suggestion.sequence,
        priority,
        constraints: {
          irrigationAccess: irrigationAccess || undefined,
          machinery: machinery || undefined,
        },
        origin: 'suggested',
      });
      setSelectedPlanId(created.id);
      toast({ description: t('rotation.createSuccess'), variant: 'success' });
    } catch {
      toast({ description: t('rotation.createError'), variant: 'error' });
    }
  };

  const handleCreatePlan = async () => {
    const name = planName.trim();
    if (!name) {
      toast({ description: t('rotation.nameRequired'), variant: 'error' });
      return;
    }
    const sequence = rows
      .filter((row) => row.cropKey)
      .map((row) => ({
        cropName: cropLabel(t, row.cropKey),
        cropKey: row.cropKey,
        startMonth: row.startMonth,
        endMonth: row.endMonth,
      }));
    if (sequence.length === 0) {
      toast({ description: t('rotation.sequenceRequired'), variant: 'error' });
      return;
    }
    try {
      const created = await createMutation.mutateAsync({
        name,
        sequence,
        priority,
        constraints: {
          irrigationAccess: irrigationAccess || undefined,
          machinery: machinery || undefined,
        },
        origin: 'farmer',
      });
      setPlanName('');
      setRows([{ cropName: 'rice', cropKey: 'rice', startMonth: 7, endMonth: 10 }]);
      setSelectedPlanId(created.id);
      toast({ description: t('rotation.createSuccess'), variant: 'success' });
    } catch {
      toast({ description: t('rotation.createError'), variant: 'error' });
    }
  };

  const handleEvaluate = async (plan: RotationPlan) => {
    setEvaluatingPlanId(plan.id);
    setSelectedPlanId(plan.id);
    try {
      await evaluateMutation.mutateAsync(plan.id);
      toast({ description: t('rotation.evaluateSuccess'), variant: 'success' });
    } catch {
      toast({ description: t('rotation.evaluateError'), variant: 'error' });
    } finally {
      setEvaluatingPlanId(null);
    }
  };

  const handleExport = async (planId: string) => {
    try {
      const data = await exportMutation.mutateAsync(planId);
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `rotation-${planId}.json`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    } catch {
      toast({ description: t('rotation.exportError'), variant: 'error' });
    }
  };

  if (plansQuery.isPending) {
    return (
      <div className="space-y-4">
        <SummaryBanner tone="rotation">{t('summary.rotation.loading')}</SummaryBanner>
        <StatsSkeleton cards={3} />
      </div>
    );
  }

  if (plansQuery.error) {
    return (
        <div className="space-y-4">
          <SummaryBanner tone="rotation">{t('summary.rotation.error')}</SummaryBanner>
        <ErrorState
          error={plansQuery.error}
          title={t('rotation.loadErrorTitle')}
          description={t('rotation.loadErrorBody')}
          onRetry={() => plansQuery.refetch()}
        />
        </div>
    );
  }

  return (
    <div className="space-y-5">
      <SummaryBanner tone="rotation">{rotationSummary}</SummaryBanner>
      <Alert variant="warning" title={t('rotation.bannerTitle')}>
        <p className="font-semibold text-foreground">{t('rotation.bannerBn')}</p>
        <p className="mt-1">{t('rotation.bannerEn')}</p>
      </Alert>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-xl">{t('rotation.title')}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{t('rotation.subtitle')}</p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => plansQuery.refetch()}
          loading={plansQuery.isFetching}
          loadingLabel={t('common.loading')}
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          {t('common.refresh')}
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <TrendingUp className="h-4 w-4 text-primary" aria-hidden="true" />
            {t('rotation.suggestTitle')}
          </CardTitle>
          <CardDescription>{t('rotation.suggestHint')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <Label htmlFor="rotation-priority">{t('rotation.priority')}</Label>
              <Select
                id="rotation-priority"
                value={priority}
                onChange={(event) => setPriority(event.target.value as RotationPriority)}
              >
                {PRIORITIES.map((value) => (
                  <option key={value} value={value}>
                    {t(`rotation.priorityOption.${value}`)}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="rotation-irrigation">{t('rotation.irrigationAccess')}</Label>
              <Select
                id="rotation-irrigation"
                value={irrigationAccess}
                onChange={(event) => setIrrigationAccess(event.target.value as IrrigationAccess | '')}
              >
                <option value="">{t('rotation.notSpecified')}</option>
                {IRRIGATION_ACCESS.map((value) => (
                  <option key={value} value={value}>
                    {t(`rotation.irrigationOption.${value}`)}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="rotation-machinery">{t('rotation.machinery')}</Label>
              <Select
                id="rotation-machinery"
                value={machinery}
                onChange={(event) => setMachinery(event.target.value as MachineryAccess | '')}
              >
                <option value="">{t('rotation.notSpecified')}</option>
                {MACHINERY.map((value) => (
                  <option key={value} value={value}>
                    {t(`rotation.machineryOption.${value}`)}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <Button onClick={handleSuggest} loading={suggestMutation.isPending} loadingLabel={t('common.loading')}>
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            {t('rotation.suggestAction')}
          </Button>

          {suggestions ? (
            <div className="space-y-3">
              <SuggestionCard
                suggestion={suggestions.baseline}
                onCreate={createFromSuggestion}
                creating={createMutation.isPending}
                language={language}
                t={t}
              />
              {suggestions.alternatives.map((suggestion) => (
                <SuggestionCard
                  key={suggestion.id}
                  suggestion={suggestion}
                  onCreate={createFromSuggestion}
                  creating={createMutation.isPending}
                  language={language}
                  t={t}
                />
              ))}
              {suggestions.needsVerification.length > 0 ? (
                <Alert variant="warning" title={t('rotation.needsVerificationTitle')}>
                  <ul className="list-inside list-disc space-y-1">
                    {suggestions.needsVerification.map((item) => (
                      <li key={item.cropKey}>
                        {item.cropName}: {t(`rotation.needsVerificationReason.${item.reason}`, { defaultValue: item.reason })}
                      </li>
                    ))}
                  </ul>
                </Alert>
              ) : null}
              <p className="text-xs text-muted-foreground">
                {language === 'bn' ? suggestions.noteBn : suggestions.noteEn}
              </p>
            </div>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Plus className="h-4 w-4 text-primary" aria-hidden="true" />
            {t('rotation.createTitle')}
          </CardTitle>
          <CardDescription>{t('rotation.createHint')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div>
            <Label htmlFor="rotation-name">{t('rotation.planName')}</Label>
            <Input
              id="rotation-name"
              value={planName}
              onChange={(event) => setPlanName(event.target.value)}
              placeholder={t('rotation.planNamePlaceholder')}
              maxLength={120}
            />
          </div>

          <div className="space-y-2">
            {rows.map((row, index) => (
              <div key={index} className="grid gap-2 sm:grid-cols-[1.2fr_1fr_1fr_auto]">
                <div className="flex min-w-0 items-center gap-2">
                  <CropImage
                    cropKey={row.cropKey}
                    cropName={row.cropName}
                    alt={row.cropKey ? cropLabel(t, row.cropKey) : row.cropName}
                    className="h-14 w-14 rounded-lg ring-1 ring-border"
                  />
                  <SearchableSelect
                    id={`rotation-crop-${index}`}
                    className="min-w-0 flex-1"
                    ariaLabel={t('rotation.cropName')}
                    allowCustom
                    maxLength={120}
                    options={CROP_KEYS.map((cropKey) => ({
                      value: cropLabel(t, cropKey),
                      label: cropLabel(t, cropKey),
                      searchText: cropKey,
                    }))}
                    value={row.cropKey ? cropLabel(t, row.cropKey) : row.cropName}
                    onChange={(cropName) => {
                      const cropKey = matchCropKey(t, cropName);
                      setRows((previous) =>
                        previous.map((item, itemIndex) =>
                          itemIndex === index ? { ...item, cropKey, cropName } : item,
                        ),
                      );
                    }}
                    placeholder={t('rotation.cropNamePlaceholder')}
                  />
                </div>
                <Select
                  aria-label={t('rotation.startMonth')}
                  value={row.startMonth}
                  onChange={(event) => {
                    const startMonth = Number(event.target.value);
                    setRows((previous) =>
                      previous.map((item, itemIndex) =>
                        itemIndex === index ? { ...item, startMonth } : item,
                      ),
                    );
                  }}
                >
                  {Array.from({ length: 12 }, (_, monthIndex) => monthIndex + 1).map((month) => (
                    <option key={month} value={month}>
                      {monthLabel(month, language)}
                    </option>
                  ))}
                </Select>
                <Select
                  aria-label={t('rotation.endMonth')}
                  value={row.endMonth}
                  onChange={(event) => {
                    const endMonth = Number(event.target.value);
                    setRows((previous) =>
                      previous.map((item, itemIndex) =>
                        itemIndex === index ? { ...item, endMonth } : item,
                      ),
                    );
                  }}
                >
                  {Array.from({ length: 12 }, (_, monthIndex) => monthIndex + 1).map((month) => (
                    <option key={month} value={month}>
                      {monthLabel(month, language)}
                    </option>
                  ))}
                </Select>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={t('common.delete')}
                  onClick={() => setRows((previous) => previous.filter((_item, itemIndex) => itemIndex !== index))}
                  disabled={rows.length === 1}
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </Button>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                setRows((previous) => [
                  ...previous,
                  { cropName: 'rice', cropKey: 'rice', startMonth: 7, endMonth: 10 },
                ])
              }
              disabled={rows.length >= 6}
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              {t('rotation.addCrop')}
            </Button>
            <Button onClick={handleCreatePlan} loading={createMutation.isPending} loadingLabel={t('common.saving')}>
              {t('rotation.createAction')}
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Sprout className="h-4 w-4 text-primary" aria-hidden="true" />
            {t('rotation.plansTitle')}
          </CardTitle>
          <CardDescription>{t('rotation.plansHint')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {!plansQuery.data || plansQuery.data.length === 0 ? (
            <MotivatingEmpty title={t('rotation.emptyTitle')} description={t('rotation.emptyBody')} />
          ) : (
            plansQuery.data.map((plan) => {
              const latest = plan.latestEvaluation;
              return (
                <div key={plan.id} className="rounded-xl border border-border/70 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-bold">{plan.name}</p>
                        <Badge variant={plan.origin === 'suggested' ? 'accent' : 'outline'}>
                          {plan.origin === 'suggested' ? t('rotation.suggestedBadge') : t('rotation.farmerBadge')}
                        </Badge>
                        {latest ? (
                          <Badge variant={reliabilityVariant(latest.reliability)}>
                            {t(`rotation.reliability.${latest.reliability}`)}
                          </Badge>
                        ) : (
                          <Badge variant="outline">{t('rotation.notEvaluated')}</Badge>
                        )}
                      </div>
                      <div className="mt-2">
                        <SequenceChips sequence={plan.sequence} language={language} t={t} />
                      </div>
                      {latest ? (
                        <p className="mt-2 text-xs text-muted-foreground">
                          {t('rotation.latestSummary', {
                            date: formatDateTime(latest.evaluatedAt, language),
                            held: latest.yearsHeld,
                            atRisk: latest.yearsAtRisk,
                            failed: latest.yearsFailed,
                          })}
                        </p>
                      ) : null}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        onClick={() => handleEvaluate(plan)}
                        loading={evaluatingPlanId === plan.id}
                        loadingLabel={t('rotation.evaluating')}
                      >
                        {latest ? (
                          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        {latest ? t('rotation.reevaluate') : t('rotation.evaluate')}
                      </Button>
                      {latest ? (
                        <>
                          <Button size="sm" variant="outline" onClick={() => setSelectedPlanId(plan.id)}>
                            {t('rotation.viewEvaluation')}
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => handleExport(plan.id)}
                            loading={exportMutation.isPending}
                          >
                            <Download className="h-3.5 w-3.5" aria-hidden="true" />
                            {t('rotation.export')}
                          </Button>
                        </>
                      ) : null}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </CardContent>
      </Card>

      {selectedPlan ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <TrendingDown className="h-4 w-4 text-accent" aria-hidden="true" />
              {t('rotation.evaluationTitle', { name: selectedPlan.name })}
            </CardTitle>
            <CardDescription>{t('rotation.evaluationHint')}</CardDescription>
          </CardHeader>
          <CardContent>
            {evaluationQuery.isPending ? (
              <StatsSkeleton cards={2} />
            ) : evaluationQuery.error ? (
              <MotivatingEmpty title={t('rotation.noEvaluationTitle')} description={t('rotation.noEvaluationBody')} />
            ) : evaluationQuery.data ? (
              <EvaluationPanel
                farmId={farm.id}
                plan={selectedPlan}
                evaluation={evaluationQuery.data}
                onExport={() => handleExport(selectedPlan.id)}
                exporting={exportMutation.isPending}
                language={language}
                t={t}
              />
            ) : (
              <MotivatingEmpty title={t('rotation.noEvaluationTitle')} description={t('rotation.noEvaluationBody')} />
            )}
          </CardContent>
        </Card>
      ) : null}

      <Alert variant="info" title={t('rotation.regionalTitle')}>
        {t('rotation.regionalBody')}
      </Alert>
    </div>
  );
}
