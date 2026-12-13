import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlaskConical, Landmark, Leaf } from 'lucide-react';
import { CollapsibleSection } from '@/components/common/CollapsibleSection';
import { EmptyState, ErrorState, InlineSkeleton } from '@/components/common/States';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  useCreditReadiness,
  useSustainability,
  useUpdateSustainabilityPractices,
} from '@/api/hooks';
import type { Farm, ScoreComponent, SustainabilityPractice } from '@/api/types';
import { useToast } from '@/providers/ToastProvider';
import { formatDate, formatNumber } from '@/lib/utils';

/**
 * Round-4 Track A farm cards (credit-readiness, soil health,
 * carbon/sustainability). All three are collapsed by default (A2 rule) and
 * fetch only when expanded. Scores are transparent estimates computed
 * server-side from the farmer's own records — the component breakdown is
 * always shown, and the disclaimers (not a loan decision / not carbon
 * credits) are part of the card, not fine print elsewhere.
 */

export const SUSTAINABILITY_PRACTICES: SustainabilityPractice[] = [
  'organic_manure',
  'crop_rotation',
  'reduced_tillage',
  'tree_planting',
  'cover_crops',
  'integrated_pest_management',
];

function ScoreHeader({
  score,
  maxScore,
  bandLabel,
  language,
  outOfLabel,
}: {
  score: number;
  maxScore: number;
  bandLabel: string;
  language: string;
  outOfLabel: string;
}) {
  const percent = maxScore > 0 ? Math.min(100, (score / maxScore) * 100) : 0;
  return (
    <div className="mb-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="text-2xl font-bold">{formatNumber(score, language)}</span>
        <span className="text-sm text-muted-foreground">{outOfLabel}</span>
        <Badge variant="outline" className="border-primary/30 bg-primary-soft text-primary">
          {bandLabel}
        </Badge>
      </div>
      <div
        className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-muted"
        role="img"
        aria-label={outOfLabel}
      >
        <div className="h-full rounded-full bg-primary" style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}

function ComponentRows({
  components,
  namespace,
  language,
}: {
  components: ScoreComponent[];
  namespace: 'credit' | 'sustainability';
  language: string;
}) {
  const { t } = useTranslation();
  return (
    <ul className="divide-y divide-border/60">
      {components.map((component) => {
        const detail = Object.fromEntries(
          Object.entries(component.detail).map(([key, value]) => [
            key,
            formatNumber(value, language, { maximumFractionDigits: 2 }),
          ]),
        );
        const percent =
          component.maxPoints > 0 ? (component.points / component.maxPoints) * 100 : 0;
        return (
          <li key={component.key} className="py-2.5">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <span className="text-sm font-semibold">
                {t(`${namespace}.component.${component.key}`)}
              </span>
              <span className="text-xs text-muted-foreground">
                {t(`${namespace}.points`, {
                  points: formatNumber(component.points, language),
                  max: formatNumber(component.maxPoints, language),
                })}
              </span>
            </div>
            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-muted" aria-hidden="true">
              <div className="h-full rounded-full bg-primary/70" style={{ width: `${percent}%` }} />
            </div>
            <p className="mt-1 text-xs leading-5 text-muted-foreground">
              {t(`${namespace}.detail.${component.key}`, detail)}
            </p>
          </li>
        );
      })}
    </ul>
  );
}

export function FarmCreditCard({ farmId }: { farmId: string }) {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const [open, setOpen] = useState(false);
  const query = useCreditReadiness(farmId, open);
  const data = query.data;

  return (
    <CollapsibleSection
      className="mb-5"
      title={t('credit.title')}
      description={t('credit.subtitle')}
      icon={
        <span className="icon-tile h-9 w-9 shrink-0 bg-primary-soft text-primary ring-1 ring-primary/15">
          <Landmark className="h-4 w-4" aria-hidden="true" />
        </span>
      }
      onOpenChange={setOpen}
    >
      {query.isPending ? (
        <InlineSkeleton lines={4} />
      ) : query.error || !data ? (
        <ErrorState compact error={query.error} title={t('credit.errorTitle')} onRetry={() => query.refetch()} />
      ) : (
        <>
          <ScoreHeader
            score={data.score}
            maxScore={data.maxScore}
            bandLabel={t(`credit.band.${data.band}`)}
            language={language}
            outOfLabel={t('credit.outOf', {
              score: formatNumber(data.score, language),
              max: formatNumber(data.maxScore, language),
            })}
          />
          <ComponentRows components={data.components} namespace="credit" language={language} />
          <p className="mt-3 text-xs leading-6 text-muted-foreground">{t('credit.howToImprove')}</p>
          <p className="mt-1 text-xs font-medium leading-6">{t('credit.disclaimer')}</p>
          <p className="mt-1 text-xs text-muted-foreground">
            {t('credit.computedOn', { date: formatDate(data.computedAt, language) })}
          </p>
        </>
      )}
    </CollapsibleSection>
  );
}

/** Definitional pH reading only — no invented agronomic thresholds. */
export function soilPhHintKey(ph: number): 'phAcidic' | 'phNeutral' | 'phAlkaline' {
  if (ph < 7) return 'phAcidic';
  if (ph > 7) return 'phAlkaline';
  return 'phNeutral';
}

export function FarmSoilCard({ farm }: { farm: Farm }) {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const soilTest = farm.soilTest;
  const values: Array<{ label: string; value: number | undefined }> = [
    { label: t('wizard.soilTest.ph'), value: soilTest?.ph },
    { label: t('wizard.soilTest.organicMatter'), value: soilTest?.organicMatterPercent },
    { label: t('wizard.soilTest.nitrogen'), value: soilTest?.nitrogenPpm },
    { label: t('wizard.soilTest.phosphorus'), value: soilTest?.phosphorusPpm },
    { label: t('wizard.soilTest.potassium'), value: soilTest?.potassiumPpm },
  ];
  const present = values.filter((row) => row.value !== undefined && row.value !== null);

  return (
    <CollapsibleSection
      className="mb-5"
      title={t('soilHealth.title')}
      description={t('soilHealth.subtitle')}
      icon={
        <span className="icon-tile h-9 w-9 shrink-0 bg-clay-soft text-clay ring-1 ring-clay/20">
          <FlaskConical className="h-4 w-4" aria-hidden="true" />
        </span>
      }
    >
      {present.length === 0 ? (
        <EmptyState compact icon={FlaskConical} title={t('soilHealth.title')} description={t('soilHealth.empty')} />
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            {present.map((row) => (
              <div key={row.label} className="rounded-xl bg-muted/50 px-3 py-2.5">
                <dt className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground">
                  {row.label}
                </dt>
                <dd className="mt-0.5 text-base font-bold">
                  {formatNumber(row.value, language, { maximumFractionDigits: 2 })}
                </dd>
              </div>
            ))}
          </dl>
          <div className="mt-3 space-y-1 text-xs leading-6 text-muted-foreground">
            {soilTest?.testedAt ? (
              <p>{t('soilHealth.testedOn', { date: formatDate(soilTest.testedAt, language) })}</p>
            ) : null}
            {soilTest?.sourceNote ? (
              <p>{t('soilHealth.sourceNote', { note: soilTest.sourceNote })}</p>
            ) : null}
            {soilTest?.ph !== undefined && soilTest?.ph !== null ? (
              <p>{t(`soilHealth.${soilPhHintKey(soilTest.ph)}`)}</p>
            ) : null}
            <p>{t('soilHealth.nutrientHint')}</p>
            {present.length < values.length ? <p>{t('soilHealth.missingHint')}</p> : null}
            <p>{t('soilHealth.retestHint')}</p>
            <p className="font-medium text-foreground/80">{t('soilHealth.sourceLabel')}</p>
          </div>
        </>
      )}
    </CollapsibleSection>
  );
}

export function FarmSustainabilityCard({
  farmId,
  canWrite,
}: {
  farmId: string;
  canWrite: boolean;
}) {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const query = useSustainability(farmId, open);
  const updatePractices = useUpdateSustainabilityPractices(farmId);
  const data = query.data;
  const [selected, setSelected] = useState<SustainabilityPractice[]>([]);

  useEffect(() => {
    if (data) setSelected(data.practices);
  }, [data]);

  const dirty =
    data !== undefined &&
    (selected.length !== data.practices.length ||
      selected.some((practice) => !data.practices.includes(practice)));

  const toggle = (practice: SustainabilityPractice, checked: boolean) =>
    setSelected((previous) =>
      checked ? [...previous, practice] : previous.filter((item) => item !== practice),
    );

  const save = async () => {
    try {
      await updatePractices.mutateAsync(selected);
      toast({ description: t('sustainability.saved'), variant: 'success' });
    } catch {
      toast({ description: t('sustainability.saveError'), variant: 'error' });
    }
  };

  return (
    <CollapsibleSection
      className="mb-5"
      title={t('sustainability.title')}
      description={t('sustainability.subtitle')}
      icon={
        <span className="icon-tile h-9 w-9 shrink-0 bg-primary-soft text-primary ring-1 ring-primary/15">
          <Leaf className="h-4 w-4" aria-hidden="true" />
        </span>
      }
      onOpenChange={setOpen}
    >
      {query.isPending ? (
        <InlineSkeleton lines={4} />
      ) : query.error || !data ? (
        <ErrorState
          compact
          error={query.error}
          title={t('sustainability.errorTitle')}
          onRetry={() => query.refetch()}
        />
      ) : (
        <>
          <ScoreHeader
            score={data.score}
            maxScore={data.maxScore}
            bandLabel={t(`sustainability.band.${data.band}`)}
            language={language}
            outOfLabel={t('sustainability.outOf', {
              score: formatNumber(data.score, language),
              max: formatNumber(data.maxScore, language),
            })}
          />
          <ComponentRows
            components={data.components}
            namespace="sustainability"
            language={language}
          />
          {!data.ndvi.available ? (
            <p className="mt-2 text-xs leading-6 text-muted-foreground">
              {t('sustainability.ndviMissing', {
                max: formatNumber(data.maxScore, language),
              })}
            </p>
          ) : (
            <p className="mt-2 text-xs text-muted-foreground">
              {t('sustainability.sourceLine', {
                source: data.ndvi.sourceName,
                date: formatDate(data.ndvi.retrievedAt, language),
              })}
            </p>
          )}

          <p className="mt-4 text-sm font-semibold">{t('sustainability.practicesTitle')}</p>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {SUSTAINABILITY_PRACTICES.map((practice) => (
              <Checkbox
                key={practice}
                label={t(`sustainability.practice.${practice}`)}
                checked={selected.includes(practice)}
                disabled={!canWrite}
                onChange={(event) => toggle(practice, event.target.checked)}
              />
            ))}
          </div>
          {canWrite ? (
            <Button
              className="mt-3 min-h-11"
              onClick={save}
              disabled={!dirty}
              loading={updatePractices.isPending}
              loadingLabel={t('common.saving')}
            >
              {t('sustainability.save')}
            </Button>
          ) : (
            <p className="mt-2 text-xs text-muted-foreground">
              {t('sustainability.readOnlyNote')}
            </p>
          )}
          <p className="mt-3 text-xs font-medium leading-6">{t('sustainability.disclaimer')}</p>
        </>
      )}
    </CollapsibleSection>
  );
}
