import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Scale } from 'lucide-react';
import { useCropYield } from '@/api/hooks';
import { estimateYield, type LandUnit } from '@/lib/yieldEstimate';
import { formatDate, formatNumber } from '@/lib/utils';

/**
 * Yield estimator (plan 2, track ৩): land amount × verified BBS national
 * average yield (2024-25), shown as an indicative ±band range in maund
 * and tonnes. Expected income appears only when the server sends a dated
 * board price for the same produce form. Hides silently when the crop has
 * no verified yield figure (e.g. paddy) or the request fails.
 */
export function YieldEstimator({ cropKey }: { cropKey: string | null }) {
  const { t, i18n } = useTranslation();
  const bn = i18n.language !== 'en';
  const [amount, setAmount] = useState('33');
  const [unit, setUnit] = useState<LandUnit>('decimal');
  const [variantKey, setVariantKey] = useState<string | null>(null);

  const query = useCropYield(cropKey);
  const info = query.data ?? null;

  const variant = useMemo(() => {
    if (!info?.available) return null;
    return (
      info.variants.find((v) => v.variantKey === variantKey) ?? info.variants[0] ?? null
    );
  }, [info, variantKey]);

  const estimate = useMemo(() => {
    if (!info || !variant) return null;
    return estimateYield({
      kgPerAcre: variant.kgPerAcre,
      bandPercent: info.bandPercent,
      amount: Number(amount),
      unit,
      pricePerKg: info.incomePrice
        ? { low: info.incomePrice.low, high: info.incomePrice.high }
        : null,
    });
  }, [info, variant, amount, unit]);

  if (!cropKey) return null;
  if (query.isPending) {
    return (
      <section aria-label={t('yield.title')} aria-busy="true" className="rounded-2xl border border-border/80 bg-card p-4 shadow-xs">
        <div className="h-20 animate-pulse rounded-xl bg-muted" aria-hidden="true" />
        <span className="sr-only">{t('common.loading')}</span>
      </section>
    );
  }
  if (!info?.available || !variant) return null;
  const amountInvalid = amount.trim() !== '' && !(Number(amount) > 0);

  const fmt = (value: number, digits = 0): string =>
    formatNumber(value, i18n.language, {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    });

  const inputClass =
    'min-h-11 rounded-lg border border-border bg-background px-3 text-sm text-foreground';

  return (
    <section
      aria-label={t('yield.title')}
      className="rounded-2xl border border-border/80 bg-card p-4 shadow-xs"
    >
      <div className="flex items-center gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-primary/10">
          <Scale className="h-5 w-5 text-primary" aria-hidden="true" />
        </span>
        <h3 className="text-sm font-semibold">{t('yield.title')}</h3>
      </div>

      <div className="mt-3 flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          {t('yield.landAmount')}
          <input
            type="number"
            inputMode="decimal"
            min="0"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className={`${inputClass} w-28`}
          />
        </label>
        <select
          aria-label={t('yield.unit')}
          value={unit}
          onChange={(e) => setUnit(e.target.value as LandUnit)}
          className={inputClass}
        >
          <option value="decimal">{t('yield.unitDecimal')}</option>
          <option value="bigha">{t('yield.unitBigha')}</option>
          <option value="acre">{t('yield.unitAcre')}</option>
        </select>
        {info.variants.length > 1 ? (
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">
            {t('yield.variant')}
            <select
              value={variant.variantKey ?? ''}
              onChange={(e) => setVariantKey(e.target.value)}
              className={inputClass}
            >
              {info.variants.map((v) => (
                <option key={v.variantKey ?? v.nameEn} value={v.variantKey ?? ''}>
                  {bn ? v.nameBn : v.nameEn}
                </option>
              ))}
            </select>
          </label>
        ) : null}
      </div>

      <p className="mt-1.5 text-xs text-muted-foreground">{t('yield.unitNote')}</p>

      {amountInvalid ? (
        <p role="alert" className="mt-2 text-xs font-medium text-destructive">{t('yield.amountInvalid')}</p>
      ) : null}
      {estimate ? (
        <div className="mt-3 space-y-1">
          <p className="text-base font-semibold">
            {t('yield.resultMaund', {
              low: fmt(estimate.maundLow, estimate.maundHigh < 10 ? 1 : 0),
              high: fmt(estimate.maundHigh, estimate.maundHigh < 10 ? 1 : 0),
            })}{' '}
            <span className="text-sm font-normal text-muted-foreground">
              {t('yield.resultTon', {
                low: fmt(estimate.tonLow, 2),
                high: fmt(estimate.tonHigh, 2),
              })}
            </span>
          </p>
          {estimate.incomeLow != null && estimate.incomeHigh != null && info.incomePrice ? (
            <>
              <p className="text-sm font-medium text-primary">
                {t('yield.income', {
                  low: fmt(Math.round(estimate.incomeLow)),
                  high: fmt(Math.round(estimate.incomeHigh)),
                })}
              </p>
              <p className="text-xs text-muted-foreground">
                {t('yield.incomePriceNote', {
                  date: formatDate(info.incomePrice.priceDate, i18n.language),
                  low: fmt(info.incomePrice.low),
                  high: fmt(info.incomePrice.high),
                })}
              </p>
            </>
          ) : null}
        </div>
      ) : null}

      {info.formNote ? (
        <p className="mt-2 text-xs text-muted-foreground">
          {bn ? info.formNote.bn : info.formNote.en}
        </p>
      ) : null}
      <p className="mt-1 text-xs leading-5 text-muted-foreground">
        {t('yield.source', { year: info.sourceYear })}
      </p>
      <p className="mt-1 text-xs font-medium text-muted-foreground">{t('yield.disclaimer')}</p>
    </section>
  );
}
