import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  Beaker,
  CheckCircle2,
  Clock,
  FlaskConical,
  Info,
  ShieldAlert,
  SprayCan,
  Sprout,
  XCircle,
} from 'lucide-react';
import type {
  Farm,
  FertilizerApplicationMethod,
  FertilizerCompatibilityResult,
  FertilizerCompatibilityStatus,
  FertilizerCropGuidance,
  FertilizerDoseSeason,
  FertilizerFieldCondition,
  FertilizerProduct,
  FertilizerSoilLevel,
  LccEstablishment,
  LccReadingResult,
} from '@/api/types';
import {
  useCheckFertilizerCompatibility,
  useCheckLcc,
  useFertilizerDosage,
  useFertilizerProducts,
} from '@/api/hooks';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Input, Select } from '@/components/ui/input';
import { CollapsibleSection } from '@/components/common/CollapsibleSection';
import { FertilizerImage } from '@/components/domain/FertilizerImage';
import { ErrorState, StatsSkeleton } from '@/components/common/States';
import { SummaryBanner } from '@/components/common/SummaryBanner';
import { formatDateTime } from '@/lib/utils';
import { getApiErrorMessage } from '@/lib/errors';
import { useToast } from '@/providers/ToastProvider';

const FIELD_CONDITIONS: FertilizerFieldCondition[] = ['dry', 'standing_water', 'rain_expected'];
const APPLICATION_METHODS: FertilizerApplicationMethod[] = ['broadcast', 'banded', 'starter'];
const MAX_PRODUCTS = 4;
const MAX_CUSTOM_PRODUCTS = 3;
const SOIL_LEVELS: FertilizerSoilLevel[] = ['optimum', 'medium', 'low', 'very_low'];
const SEASONS: FertilizerDoseSeason[] = ['boro', 'aus', 'aman'];

function currentRiceSeason(): FertilizerDoseSeason {
  const month = new Date().getMonth();
  if (month <= 4) return 'boro';
  if (month <= 7) return 'aus';
  return 'aman';
}

function statusVariant(status: FertilizerCompatibilityStatus): 'success' | 'warning' | 'danger' | 'riskUnknown' {
  if (status === 'compatible') return 'success';
  if (status === 'caution') return 'warning';
  if (status === 'incompatible') return 'danger';
  return 'riskUnknown';
}

function statusIcon(status: FertilizerCompatibilityStatus) {
  if (status === 'compatible') return CheckCircle2;
  if (status === 'caution') return AlertTriangle;
  if (status === 'incompatible') return XCircle;
  return Info;
}

function productName(product: FertilizerProduct, language: string): string {
  return language === 'bn' ? product.nameBn : product.name;
}

function CropGuidanceCard({
  guidance,
  language,
  t,
}: {
  guidance: FertilizerCropGuidance[];
  language: string;
  t: (key: string, options?: Record<string, unknown>) => string;
}) {
  if (guidance.length === 0) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Sprout className="h-4 w-4 text-tab-fertilizer" aria-hidden="true" />
          {t('fertilizer.cropGuidanceTitle')}
        </CardTitle>
        <CardDescription>{t('fertilizer.cropGuidanceHint')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {guidance.map((item) => (
          <div key={item.ruleId} className="rounded-xl border border-border/70 bg-card/55 p-3.5 shadow-xs">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={statusVariant(item.status)}>
                {t(`fertilizer.status.${item.status}`)}
              </Badge>
              <p className="text-sm font-bold">
                {language === 'bn' ? item.cropNameBn : item.cropName}
              </p>
            </div>
            <p className="mt-2 text-sm font-semibold">
              {language === 'bn' ? item.titleBn : item.titleEn}
            </p>
            <p className="mt-1 text-xs leading-5 text-muted-foreground">
              {language === 'bn' ? item.explanationBn : item.explanationEn}
            </p>
            {item.quote ? (
              <blockquote className="mt-2 rounded-e-lg border-s-2 border-primary/25 bg-muted/25 py-1.5 pe-2 ps-3 text-xs italic text-muted-foreground">
                “{item.quote}”
              </blockquote>
            ) : null}
            <a
              href={item.source.url}
              target="_blank"
              rel="noreferrer"
              className="mt-2 inline-block text-xs font-semibold text-primary underline-offset-4 hover:underline"
            >
              {item.source.publisher}
            </a>
            {item.localVerificationRisk ? (
              <p className="mt-2 rounded-lg border border-warning/10 bg-warning-soft/50 p-2 text-2xs leading-5 text-muted-foreground">
                {item.localVerificationRisk}
              </p>
            ) : null}
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

function ResultPanel({
  result,
  language,
  t,
}: {
  result: FertilizerCompatibilityResult;
  language: string;
  t: (key: string, options?: Record<string, unknown>) => string;
}) {
  const StatusIcon = statusIcon(result.status);

  return (
    <div className="space-y-4" aria-live="polite">
      <Card className="overflow-hidden border-primary/20">
        <div className="h-1 w-full bg-gradient-to-r from-primary/60 via-accent/40 to-warning/40" aria-hidden="true" />
        <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="icon-tile h-11 w-11 bg-tab-fertilizer-soft text-tab-fertilizer ring-1 ring-tab-fertilizer/15">
              <StatusIcon className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <p className="text-2xs font-semibold uppercase tracking-[0.1em] text-muted-foreground">
                {t('fertilizer.resultTitle')}
              </p>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <Badge variant={statusVariant(result.status)}>
                  {t(`fertilizer.status.${result.status}`)}
                </Badge>
                <p className="text-sm font-semibold">
                  {t(`fertilizer.statusSummary.${result.status}`)}
                </p>
              </div>
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            {t('fertilizer.evaluatedAt', {
              date: formatDateTime(result.evaluatedAt, language),
            })}
          </p>
        </CardContent>
      </Card>

      {result.unknownPairs > 0 ? (
        <Alert variant="warning" title={t('fertilizer.unknownPairsTitle')}>
          {t('fertilizer.unknownPairsBody', { count: result.unknownPairs })}
        </Alert>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Beaker className="h-4 w-4 text-primary" aria-hidden="true" />
            {t('fertilizer.pairsTitle')}
          </CardTitle>
          <CardDescription>{t('fertilizer.pairsHint')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {result.pairs.map((pair) => (
            <div
              key={pair.productIds.join('-')}
              className="rounded-xl border border-border/70 bg-card/55 p-3.5 shadow-xs"
            >
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={statusVariant(pair.status)}>
                  {t(`fertilizer.status.${pair.status}`)}
                </Badge>
                <p className="text-sm font-bold">
                  {language === 'bn' ? pair.productNamesBn.join(' + ') : pair.productNames.join(' + ')}
                </p>
              </div>
              <p className="mt-2 text-sm font-semibold">
                {pair.status === 'unknown'
                  ? t('fertilizer.unknownPairTitle')
                  : language === 'bn'
                    ? pair.titleBn
                    : pair.titleEn}
              </p>
              <p className="mt-1 text-xs leading-5 text-muted-foreground">
                {language === 'bn' ? pair.explanationBn : pair.explanationEn}
              </p>
              {pair.quote ? (
                <blockquote className="mt-2 rounded-e-lg border-s-2 border-primary/25 bg-muted/25 py-1.5 pe-2 ps-3 text-xs italic text-muted-foreground">
                  “{pair.quote}”
                </blockquote>
              ) : null}
              {pair.source ? (
                <a
                  href={pair.source.url}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-2 inline-block text-xs font-semibold text-primary underline-offset-4 hover:underline"
                >
                  {pair.source.publisher}
                </a>
              ) : null}
              {pair.localVerificationRisk ? (
                <p className="mt-2 rounded-lg border border-warning/10 bg-warning-soft/50 p-2 text-2xs leading-5 text-muted-foreground">
                  {pair.localVerificationRisk}
                </p>
              ) : null}
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Sprout className="h-4 w-4 text-accent" aria-hidden="true" />
            {t('fertilizer.applicationTitle')}
          </CardTitle>
          <CardDescription>{t('fertilizer.applicationHint')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {result.applicationCautions.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {t('fertilizer.noApplicationCautions')}
            </p>
          ) : (
            result.applicationCautions.map((caution) => (
              <div
                key={caution.ruleId}
                className="rounded-xl border border-border/70 bg-card/55 p-3.5 shadow-xs"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant={statusVariant(caution.status)}>
                    {t(`fertilizer.status.${caution.status}`)}
                  </Badge>
                  <p className="text-sm font-bold">
                    {language === 'bn' ? caution.productNameBn : caution.productName}
                  </p>
                </div>
                <p className="mt-2 text-sm font-semibold">
                  {language === 'bn' ? caution.titleBn : caution.titleEn}
                </p>
                <p className="mt-1 text-xs leading-5 text-muted-foreground">
                  {language === 'bn' ? caution.explanationBn : caution.explanationEn}
                </p>
                {caution.quote ? (
                  <blockquote className="mt-2 rounded-e-lg border-s-2 border-primary/25 bg-muted/25 py-1.5 pe-2 ps-3 text-xs italic text-muted-foreground">
                    “{caution.quote}”
                  </blockquote>
                ) : null}
                <a
                  href={caution.source.url}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-2 inline-block text-xs font-semibold text-primary underline-offset-4 hover:underline"
                >
                  {caution.source.publisher}
                </a>
                {caution.localVerificationRisk ? (
                  <p className="mt-2 rounded-lg border border-warning/10 bg-warning-soft/50 p-2 text-2xs leading-5 text-muted-foreground">
                    {caution.localVerificationRisk}
                  </p>
                ) : null}
              </div>
            ))
          )}
        </CardContent>
      </Card>

      <CollapsibleSection title={t('fertilizer.sourcesTitle')}>
          {result.sources.map((source) => (
            <div key={source.id} className="text-xs text-muted-foreground">
              <a
                href={source.url}
                target="_blank"
                rel="noreferrer"
                className="font-semibold text-primary underline-offset-4 hover:underline"
              >
                {source.title}
              </a>
              <span className="ms-2">{source.publisher}</span>
            </div>
          ))}
      </CollapsibleSection>

      <Alert variant="info" title={t('fertilizer.disclaimerTitle')}>
        {language === 'bn' ? result.disclaimer.bn : result.disclaimer.en}
      </Alert>
    </div>
  );
}

function LccSection({
  farmId,
  language,
  t,
}: {
  farmId: string;
  language: string;
  t: (key: string, options?: Record<string, unknown>) => string;
}) {
  const lccMutation = useCheckLcc(farmId);
  const [averageReading, setAverageReading] = useState('');
  const [establishment, setEstablishment] = useState<LccEstablishment>('transplanted');
  const [growthStage, setGrowthStage] = useState('tillering');
  const [result, setResult] = useState<LccReadingResult | null>(null);

  const run = async () => {
    const parsed = Number(averageReading);
    if (!Number.isFinite(parsed) || parsed < 1 || parsed > 5) return;
    try {
      setResult(await lccMutation.mutateAsync({ averageReading: parsed, establishment, growthStage }));
    } catch {
      setResult(null);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Beaker className="h-4 w-4 text-success" aria-hidden="true" />
          {t('fertilizer.lcc.title')}
        </CardTitle>
        <CardDescription>{t('fertilizer.lcc.hint')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <Alert variant="info">{t('fertilizer.lcc.cardRequired')}</Alert>

        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <Label htmlFor="lcc-reading">{t('fertilizer.lcc.reading')}</Label>
            <Input
              id="lcc-reading"
              type="number"
              min={1}
              max={5}
              step={0.5}
              value={averageReading}
              onChange={(event) => setAverageReading(event.target.value)}
              placeholder="1–5"
            />
          </div>
          <div>
            <Label htmlFor="lcc-establishment">{t('fertilizer.lcc.establishment')}</Label>
            <Select
              id="lcc-establishment"
              value={establishment}
              onChange={(event) => setEstablishment(event.target.value as LccEstablishment)}
            >
              <option value="transplanted">{t('fertilizer.lcc.transplanted')}</option>
              <option value="direct_seeded">{t('fertilizer.lcc.directSeeded')}</option>
            </Select>
          </div>
          <div>
            <Label htmlFor="lcc-stage">{t('fertilizer.lcc.growthStage')}</Label>
            <Select
              id="lcc-stage"
              value={growthStage}
              onChange={(event) => setGrowthStage(event.target.value)}
            >
              <option value="tillering">{t('fertilizer.lcc.tillering')}</option>
              <option value="panicle_initiation">{t('fertilizer.lcc.panicleInitiation')}</option>
              <option value="flowering">{t('fertilizer.lcc.flowering')}</option>
            </Select>
          </div>
        </div>

        <Button
          onClick={run}
          loading={lccMutation.isPending}
          disabled={!averageReading}
          variant="outline"
        >
          {t('fertilizer.lcc.interpret')}
        </Button>

        {result ? (
          <div className="space-y-2 rounded-xl border border-border/70 bg-card/55 p-3.5 shadow-xs">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={result.status === 'within_critical' ? 'warning' : 'secondary'}>
                {t(`fertilizer.lcc.status.${result.status}`)}
              </Badge>
              <p className="text-sm font-bold">{language === 'bn' ? result.titleBn : result.titleEn}</p>
            </div>
            <p className="text-xs leading-5 text-muted-foreground">
              {language === 'bn' ? result.guidanceBn : result.guidanceEn}
            </p>
            <p className="text-xs text-muted-foreground">
              {t('fertilizer.lcc.range', { min: result.criticalRange.min, max: result.criticalRange.max })}
            </p>
            <a
              href={result.sourceUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-block text-xs font-semibold text-primary underline-offset-4 hover:underline"
            >
              {result.sourceName}
            </a>
            <p className="text-2xs leading-4 text-muted-foreground">
              {language === 'bn' ? result.disclaimerBn : result.disclaimerEn}
            </p>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

const GUIDANCE_TIMING_KEYS = ['timingNoMidday', 'timingBestTime', 'timingRain', 'timingUrea'];
const GUIDANCE_PRECAUTION_KEYS = [
  'precautionLeaves',
  'precautionWash',
  'precautionStorage',
  'precautionMixing',
];
const GUIDANCE_SPRAY_KEYS = [
  'sprayProtection',
  'sprayWind',
  'sprayMidday',
  'sprayPeople',
  'sprayNoEat',
  'sprayWashAfter',
  'sprayContainers',
];

function GuidanceGroup({
  icon: Icon,
  titleKey,
  itemKeys,
  t,
}: {
  icon: typeof Clock;
  titleKey: string;
  itemKeys: string[];
  t: (key: string, options?: Record<string, unknown>) => string;
}) {
  return (
    <div>
      <p className="flex items-center gap-1.5 text-sm font-semibold">
        <Icon className="h-4 w-4 text-tab-fertilizer" aria-hidden="true" />
        {t(titleKey)}
      </p>
      <ul className="mt-1.5 list-disc space-y-1 ps-5 text-xs leading-5 text-muted-foreground">
        {itemKeys.map((key) => (
          <li key={key}>{t(`fertilizer.guidance.${key}`)}</li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Round 2 (point 10): general FRG/BARC-style timing and safety guidance for
 * fertilizer application and spraying, kept in ONE collapsible block inside
 * the FRG 2024 dose section (A2 rule — collapsed by default).
 */
function FertilizerGuidance({
  t,
}: {
  t: (key: string, options?: Record<string, unknown>) => string;
}) {
  return (
    <CollapsibleSection
      title={t('fertilizer.guidance.title')}
      description={t('fertilizer.guidance.hint')}
      icon={<ShieldAlert className="h-4 w-4 shrink-0 text-tab-fertilizer" aria-hidden="true" />}
    >
      <div className="space-y-4">
        <GuidanceGroup
          icon={Clock}
          titleKey="fertilizer.guidance.timingTitle"
          itemKeys={GUIDANCE_TIMING_KEYS}
          t={t}
        />
        <GuidanceGroup
          icon={ShieldAlert}
          titleKey="fertilizer.guidance.precautionsTitle"
          itemKeys={GUIDANCE_PRECAUTION_KEYS}
          t={t}
        />
        <GuidanceGroup
          icon={SprayCan}
          titleKey="fertilizer.guidance.sprayingTitle"
          itemKeys={GUIDANCE_SPRAY_KEYS}
          t={t}
        />
      </div>
    </CollapsibleSection>
  );
}

function DosageSection({ farmId, language, t }: {
  farmId: string;
  language: 'bn' | 'en';
  t: (key: string, options?: Record<string, unknown>) => string;
}) {
  const [soilLevel, setSoilLevel] = useState<FertilizerSoilLevel | ''>('');
  const [season, setSeason] = useState<FertilizerDoseSeason>(currentRiceSeason());
  const dosageQuery = useFertilizerDosage(farmId, soilLevel || undefined, season);
  const result = dosageQuery.data;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Sprout className="h-4 w-4 text-success" aria-hidden="true" />
          {t('fertilizer.dose.title')}
        </CardTitle>
        <CardDescription>{t('fertilizer.dose.hint')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <Alert variant="warning">
          <p className="text-sm leading-6">{t('fertilizer.dose.soilTestNote')}</p>
        </Alert>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <Label htmlFor="dose-soil-level">{t('fertilizer.dose.soilLevel')}</Label>
            <Select
              id="dose-soil-level"
              value={soilLevel}
              onChange={(event) => setSoilLevel(event.target.value as FertilizerSoilLevel | '')}
            >
              <option value="">{t('fertilizer.dose.selectSoilLevel')}</option>
              {SOIL_LEVELS.map((level) => (
                <option key={level} value={level}>
                  {t(`fertilizer.dose.soil.${level}`)}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="dose-season">{t('fertilizer.dose.season')}</Label>
            <Select
              id="dose-season"
              value={season}
              onChange={(event) => setSeason(event.target.value as FertilizerDoseSeason)}
            >
              {SEASONS.map((value) => (
                <option key={value} value={value}>
                  {t(`fertilizer.dose.seasonName.${value}`)}
                </option>
              ))}
            </Select>
            <p className="mt-1 text-xs text-muted-foreground">{t('fertilizer.dose.seasonHint')}</p>
          </div>
        </div>

        {!soilLevel ? (
          <p className="text-xs text-muted-foreground">{t('fertilizer.dose.selectSoilHint')}</p>
        ) : dosageQuery.isPending ? (
          <StatsSkeleton cards={2} />
        ) : dosageQuery.error ? (
          <ErrorState
            error={dosageQuery.error}
            title={t('fertilizer.loadErrorTitle')}
            onRetry={() => dosageQuery.refetch()}
          />
        ) : result && !result.available ? (
          <Alert variant="info">
            {result.reason === 'CROP_DOSE_NOT_AVAILABLE'
              ? t('fertilizer.dose.notAvailable')
              : t('fertilizer.dose.unavailable')}
          </Alert>
        ) : result ? (
          <div className="space-y-3 rounded-xl border border-border/70 bg-card/55 p-3.5">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="secondary">{t(`fertilizer.dose.soil.${result.soilLevel}`)}</Badge>
              {result.season ? (
                <Badge variant="outline">{t(`fertilizer.dose.seasonName.${result.season}`)}</Badge>
              ) : null}
              <p className="text-sm font-bold">
                {language === 'bn' ? result.cropNameBn : result.cropNameEn}
              </p>
            </div>
            <p className="text-xs text-muted-foreground">
              {language === 'bn' ? result.yieldGoalBn : result.yieldGoalEn}
            </p>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[320px] text-sm">
                <thead>
                  <tr className="border-b border-border/70 text-left text-xs text-muted-foreground">
                    <th className="py-1.5 pr-2">{t('fertilizer.dose.nutrient')}</th>
                    <th className="py-1.5">{t('fertilizer.dose.kgPerHa')}</th>
                  </tr>
                </thead>
                <tbody>
                  {Object.entries(result.nutrientTargets?.nutrients ?? {}).map(([nutrient, range]) => (
                    <tr key={nutrient} className="border-b border-border/40 last:border-0">
                      <td className="py-1.5 pr-2 font-semibold">{nutrient}</td>
                      <td className="py-1.5">
                        {range.min === range.max ? range.min : `${range.min}–${range.max}`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="space-y-1">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {t('fertilizer.dose.productEquivalent')}
              </p>
              {result.productEquivalents?.map((item) => (
                <p key={item.productId} className="flex items-center gap-2 text-xs">
                  <FertilizerImage
                    productId={item.productId}
                    alt={language === 'bn' ? item.productNameBn : item.productName}
                    className="h-8 w-8 rounded-lg"
                  />
                  <span>
                    <span className="font-semibold">
                      {language === 'bn' ? item.productNameBn : item.productName}
                    </span>{' '}
                    {item.minKgPerHa === item.maxKgPerHa
                      ? `${item.minKgPerHa} kg/ha`
                      : `${item.minKgPerHa}–${item.maxKgPerHa} kg/ha`}
                  </span>
                </p>
              ))}
            </div>

            {result.stages?.length ? (
              <div className="space-y-1 border-t border-border/60 pt-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {t('fertilizer.dose.stages')}
                </p>
                {result.stages.map((stage) => (
                  <p key={stage.stageEn} className="text-xs leading-5">
                    <span className="font-semibold">{language === 'bn' ? stage.stageBn : stage.stageEn}</span>
                    {' — '}
                    {language === 'bn' ? stage.timingBn : stage.timingEn}
                  </p>
                ))}
              </div>
            ) : null}

            {result.warnings?.length ? (
              <Alert variant="warning" title={t('fertilizer.dose.doNotUseTitle')}>
                <ul className="list-disc space-y-1 ps-5">
                  {result.warnings.map((warning) => (
                    <li key={warning.textEn}>
                      {language === 'bn' ? warning.textBn : warning.textEn}{' '}
                      <span className="text-xs text-muted-foreground">
                        ({t('fertilizer.dose.doNotUseSource', { page: warning.page })})
                      </span>
                    </li>
                  ))}
                </ul>
              </Alert>
            ) : null}

            {result.source ? (
              <a
                href={result.source.url}
                target="_blank"
                rel="noreferrer"
                className="inline-block text-xs font-semibold text-primary underline-offset-4 hover:underline"
              >
                {result.source.title}
              </a>
            ) : null}
            <p className="text-2xs leading-4 text-muted-foreground">
              {language === 'bn' ? result.disclaimer.bn : result.disclaimer.en}
            </p>
          </div>
        ) : null}

        <FertilizerGuidance t={t} />
      </CardContent>
    </Card>
  );
}

export function FertilizerTab({ farm }: { farm: Farm }) {
  const { t, i18n } = useTranslation();
  const language = i18n.language === 'bn' ? 'bn' : 'en';
  const { toast } = useToast();
  const productsQuery = useFertilizerProducts(farm.id);
  const checkMutation = useCheckFertilizerCompatibility(farm.id);

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [customProductNames, setCustomProductNames] = useState<string[]>([]);
  const [customProductDraft, setCustomProductDraft] = useState('');
  const [fieldCondition, setFieldCondition] = useState<FertilizerFieldCondition | ''>('');
  const [applicationMethod, setApplicationMethod] = useState<FertilizerApplicationMethod | ''>('');
  const [result, setResult] = useState<FertilizerCompatibilityResult | null>(null);

  const products = useMemo(() => productsQuery.data?.products ?? [], [productsQuery.data]);
  const cropGuidance = productsQuery.data?.cropGuidance ?? [];
  const firstGuidance = cropGuidance[0];
  let fertilizerSummary = t('summary.fertilizer.empty');
  if (result) {
    fertilizerSummary = t('summary.fertilizer.result', { summary: t(`fertilizer.statusSummary.${result.status}`) });
  } else if (firstGuidance) {
    fertilizerSummary = t('summary.fertilizer.guidance', { title: language === 'bn' ? firstGuidance.titleBn : firstGuidance.titleEn });
  }

  const toggleProduct = (productId: string) => {
    setResult(null);
    setSelectedIds((previous) => {
      if (previous.includes(productId)) return previous.filter((id) => id !== productId);
      if (previous.length >= MAX_PRODUCTS) {
        toast({ description: t('fertilizer.maxReached', { count: MAX_PRODUCTS }), variant: 'warning' });
        return previous;
      }
      return [...previous, productId];
    });
  };

  const addCustomProduct = () => {
    const name = customProductDraft.trim();
    if (!name) return;
    if (customProductNames.length >= MAX_CUSTOM_PRODUCTS) {
      toast({
        description: t('fertilizer.custom.maxReached', { count: MAX_CUSTOM_PRODUCTS }),
        variant: 'warning',
      });
      return;
    }
    if (customProductNames.some((item) => item.toLowerCase() === name.toLowerCase())) {
      return;
    }
    setResult(null);
    setCustomProductNames((previous) => [...previous, name]);
    setCustomProductDraft('');
  };

  const removeCustomProduct = (name: string) => {
    setResult(null);
    setCustomProductNames((previous) => previous.filter((item) => item !== name));
  };

  const handleCheck = async () => {
    if (selectedIds.length + customProductNames.length < 2) {
      toast({ description: t('fertilizer.selectAtLeastTwo'), variant: 'warning' });
      return;
    }

    try {
      const data = await checkMutation.mutateAsync({
        productIds: selectedIds,
        customProductNames,
        fieldCondition: fieldCondition || undefined,
        applicationMethod: applicationMethod || undefined,
      });
      setResult(data);
    } catch (error) {
      toast({ description: getApiErrorMessage(error, t), variant: 'error' });
    }
  };

  if (productsQuery.isPending) {
    return (
      <div className="space-y-4">
        <SummaryBanner tone="fertilizer">{t('summary.fertilizer.loading')}</SummaryBanner>
        <StatsSkeleton cards={3} />
      </div>
      );
  }

  if (productsQuery.error) {
    return (
      <div className="space-y-4">
        <SummaryBanner tone="fertilizer">{t('summary.fertilizer.error')}</SummaryBanner>
        <ErrorState
          error={productsQuery.error}
          title={t('fertilizer.loadErrorTitle')}
          description={t('fertilizer.loadErrorBody')}
          onRetry={() => productsQuery.refetch()}
        />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <SummaryBanner tone="fertilizer">{fertilizerSummary}</SummaryBanner>
      <Alert variant="warning" title={t('fertilizer.bannerTitle')}>
        <p className="font-semibold text-foreground">{t('fertilizer.bannerBn')}</p>
        <p className="mt-1">{t('fertilizer.bannerEn')}</p>
      </Alert>

      <div className="rounded-2xl border border-border/70 bg-gradient-to-br from-card to-sand/35 p-5 shadow-xs">
        <h2 className="flex items-center gap-2.5 text-2xl">
          <span className="icon-tile h-9 w-9 bg-primary-soft text-primary ring-1 ring-primary/10">
            <FlaskConical className="h-4 w-4" aria-hidden="true" />
          </span>
          {t('fertilizer.title')}
        </h2>
        <p className="mt-2 text-sm leading-7 text-muted-foreground">{t('fertilizer.subtitle')}</p>
      </div>

      <CropGuidanceCard guidance={cropGuidance} language={language} t={t} />

      <LccSection farmId={farm.id} language={language} t={t} />

      <DosageSection farmId={farm.id} language={language} t={t} />

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <ShieldAlert className="h-4 w-4 text-primary" aria-hidden="true" />
            {t('fertilizer.productsTitle')}
          </CardTitle>
          <CardDescription>{t('fertilizer.productsHint')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <fieldset>
            <legend className="sr-only">{t('fertilizer.productsTitle')}</legend>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {products.map((product) => {
                const checked = selectedIds.includes(product.id);
                return (
                  <label
                    key={product.id}
                    className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 shadow-xs transition-all ${
                      checked
                        ? 'border-primary/40 bg-primary-soft/50 ring-1 ring-primary/15'
                        : 'border-border/70 bg-card hover:border-primary/25 hover:bg-card/80'
                    }`}
                  >
                    <Checkbox
                      checked={checked}
                      onChange={() => toggleProduct(product.id)}
                      aria-label={productName(product, language)}
                    />
                    <FertilizerImage
                      productId={product.id}
                      alt={productName(product, language)}
                      className="h-12 w-12"
                    />
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold">
                        {productName(product, language)}
                      </span>
                      <span className="mt-0.5 block text-xs text-muted-foreground">
                        {product.formula}
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>

          <div className="space-y-2 rounded-xl border border-dashed border-border/80 p-3">
            <Label htmlFor="custom-fertilizer">{t('fertilizer.custom.label')}</Label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input
                id="custom-fertilizer"
                value={customProductDraft}
                onChange={(event) => setCustomProductDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    addCustomProduct();
                  }
                }}
                maxLength={80}
                placeholder={t('fertilizer.custom.placeholder')}
              />
              <Button
                type="button"
                variant="outline"
                onClick={addCustomProduct}
                disabled={!customProductDraft.trim()}
              >
                {t('fertilizer.custom.add')}
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">{t('fertilizer.custom.hint')}</p>
            {customProductNames.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {customProductNames.map((name) => (
                  <Badge key={name} variant="outline" className="gap-1.5">
                    {name}
                    <button
                      type="button"
                      onClick={() => removeCustomProduct(name)}
                      className="rounded-full text-muted-foreground hover:text-foreground"
                      aria-label={t('fertilizer.custom.remove', { name })}
                    >
                      <XCircle className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </Badge>
                ))}
              </div>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>
              {t('fertilizer.selectedCount', {
                count: selectedIds.length + customProductNames.length,
              })}
            </span>
            <span>{t('fertilizer.maxProducts', { count: MAX_PRODUCTS })}</span>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="fertilizer-field-condition">{t('fertilizer.fieldCondition')}</Label>
              <Select
                id="fertilizer-field-condition"
                value={fieldCondition}
                onChange={(event) => {
                  setResult(null);
                  setFieldCondition(event.target.value as FertilizerFieldCondition | '');
                }}
              >
                <option value="">{t('fertilizer.notSpecified')}</option>
                {FIELD_CONDITIONS.map((condition) => (
                  <option key={condition} value={condition}>
                    {t(`fertilizer.condition.${condition}`)}
                  </option>
                ))}
              </Select>
              <p className="mt-1 text-xs text-muted-foreground">
                {t('fertilizer.fieldConditionHint')}
              </p>
            </div>
            <div>
              <Label htmlFor="fertilizer-application-method">{t('fertilizer.applicationMethod')}</Label>
              <Select
                id="fertilizer-application-method"
                value={applicationMethod}
                onChange={(event) => {
                  setResult(null);
                  setApplicationMethod(event.target.value as FertilizerApplicationMethod | '');
                }}
              >
                <option value="">{t('fertilizer.notSpecified')}</option>
                {APPLICATION_METHODS.map((method) => (
                  <option key={method} value={method}>
                    {t(`fertilizer.method.${method}`)}
                  </option>
                ))}
              </Select>
              <p className="mt-1 text-xs text-muted-foreground">
                {t('fertilizer.applicationMethodHint')}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              onClick={handleCheck}
              loading={checkMutation.isPending}
              loadingLabel={t('common.loading')}
            >
              <FlaskConical className="h-4 w-4" aria-hidden="true" />
              {t('fertilizer.checkAction')}
            </Button>
            <p className="text-xs text-muted-foreground">{t('fertilizer.checkHint')}</p>
          </div>
        </CardContent>
      </Card>

      {result ? (
        <ResultPanel result={result} language={language} t={t} />
      ) : (
        <Alert variant="info" title={t('fertilizer.noResultTitle')}>
          {t('fertilizer.noResultBody')}
        </Alert>
      )}
    </div>
  );
}
