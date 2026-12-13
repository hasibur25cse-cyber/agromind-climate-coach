import { useMemo, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDown, NotebookText, Trash2 } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { EmptyState, ErrorState, InlineSkeleton } from '@/components/common/States';
import { accentToneClasses, type AccentTone } from '@/components/common/AccentTile';
import { useAddLedgerEntry, useDeleteLedgerEntry, useFarmLedger } from '@/api/hooks';
import type {
  LedgerCategory,
  LedgerEntryType,
  LedgerExpenseCategory,
  LedgerIncomeCategory,
} from '@/api/types';
import { cn, formatDate, formatNumber } from '@/lib/utils';

export const LEDGER_EXPENSE_CATEGORIES: LedgerExpenseCategory[] = [
  'land_preparation',
  'ploughing',
  'seed',
  'fertilizer',
  'pesticide',
  'irrigation',
  'labour',
  'transport',
  'land_rent',
  'other',
];

export const LEDGER_INCOME_CATEGORIES: LedgerIncomeCategory[] = ['sale', 'straw_sale', 'other'];

/** Earthy accent per category, matching the approved tile language. */
export const LEDGER_CATEGORY_TONES: Record<LedgerCategory, AccentTone> = {
  land_preparation: 'brown',
  ploughing: 'terracotta',
  seed: 'leaf',
  fertilizer: 'mustard',
  pesticide: 'terracotta',
  labour: 'brown',
  irrigation: 'teal',
  transport: 'brown',
  land_rent: 'mustard',
  sale: 'leaf',
  straw_sale: 'mustard',
  other: 'mustard',
};

function todayInputValue(): string {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 10);
}

/**
 * Farm expense–income ledger (খরচ-আয় হিসাব). Collapsed by default (A2
 * rule); figures are only what the farmer entered — totals are plain sums
 * of those entries, never estimated. Officers/admins see it read-only;
 * only the owning farmer (canWrite) gets the form and delete buttons.
 */
export function FarmLedgerCard({
  farmId,
  canWrite,
  crops = [],
}: {
  farmId: string;
  canWrite: boolean;
  /** The farm's crop names, offered in the simple crop picker. */
  crops?: string[];
}) {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const [open, setOpen] = useState(false);
  const ledgerQuery = useFarmLedger(farmId, open);
  const addEntry = useAddLedgerEntry(farmId);
  const deleteEntry = useDeleteLedgerEntry(farmId);

  const [type, setType] = useState<LedgerEntryType>('expense');
  const [category, setCategory] = useState<LedgerCategory>('seed');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(todayInputValue);
  const [note, setNote] = useState('');
  const [cropKey, setCropKey] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const data = ledgerQuery.data;
  const categories = type === 'expense' ? LEDGER_EXPENSE_CATEGORIES : LEDGER_INCOME_CATEGORIES;

  const expenseBars = useMemo(() => {
    if (!data) return [];
    const rows = LEDGER_EXPENSE_CATEGORIES.map((key) => ({
      key,
      amount: data.summary.expenseByCategory[key] ?? 0,
    })).filter((row) => row.amount > 0);
    const max = Math.max(...rows.map((row) => row.amount), 0);
    return rows.map((row) => ({ ...row, percent: max > 0 ? (row.amount / max) * 100 : 0 }));
  }, [data]);

  const incomeBars = useMemo(() => {
    if (!data) return [];
    const rows = LEDGER_INCOME_CATEGORIES.map((key) => ({
      key,
      amount: data.summary.incomeByCategory[key] ?? 0,
    })).filter((row) => row.amount > 0);
    const max = Math.max(...rows.map((row) => row.amount), 0);
    return rows.map((row) => ({ ...row, percent: max > 0 ? (row.amount / max) * 100 : 0 }));
  }, [data]);

  const money = (value: number) =>
    t('ledger.taka', { value: formatNumber(value, language, { maximumFractionDigits: 2 }) });

  function switchType(next: LedgerEntryType) {
    setType(next);
    setCategory(next === 'expense' ? 'seed' : 'sale');
    setFormError(null);
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const amountTk = Number(amount);
    if (!Number.isFinite(amountTk) || amountTk <= 0) {
      setFormError(t('ledger.amountInvalid'));
      return;
    }
    setFormError(null);
    try {
      await addEntry.mutateAsync({
        type,
        category,
        amountTk,
        date: date || undefined,
        cropKey: cropKey.trim() || undefined,
        note: note.trim() || undefined,
      });
      setAmount('');
      setNote('');
      setDate(todayInputValue());
    } catch {
      setFormError(t('ledger.saveError'));
    }
  }

  return (
    <Card className="mb-5 overflow-hidden border-primary/25">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className="flex min-h-11 w-full items-center gap-3 bg-gradient-to-r from-primary-soft/60 to-card px-4 py-3 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="icon-tile h-9 w-9 shrink-0 bg-primary-soft text-primary ring-1 ring-primary/15">
          <NotebookText className="h-4 w-4" aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold">{t('ledger.title')}</span>
          <span className="block text-xs leading-5 text-muted-foreground">{t('ledger.subtitle')}</span>
        </span>
        <ChevronDown
          className={`h-5 w-5 shrink-0 text-muted-foreground transition-transform ${open ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>

      {open ? (
        <CardContent className="px-4 py-4">
          {ledgerQuery.isPending ? (
            <InlineSkeleton lines={4} />
          ) : ledgerQuery.error ? (
            <ErrorState
              compact
              error={ledgerQuery.error}
              title={t('ledger.loadError')}
              onRetry={() => ledgerQuery.refetch()}
            />
          ) : data ? (
            <div className="space-y-4">
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-xl border border-border/80 bg-card px-2 py-3">
                  <p className="text-xs text-muted-foreground">{t('ledger.totalExpense')}</p>
                  <p className="mt-1 text-sm font-bold sm:text-base">{money(data.summary.totalExpense)}</p>
                </div>
                <div className="rounded-xl border border-border/80 bg-card px-2 py-3">
                  <p className="text-xs text-muted-foreground">{t('ledger.totalIncome')}</p>
                  <p className="mt-1 text-sm font-bold sm:text-base">{money(data.summary.totalIncome)}</p>
                </div>
                <div className="rounded-xl border border-border/80 bg-card px-2 py-3">
                  <p className="text-xs text-muted-foreground">
                    {t('ledger.net')}
                    {data.summary.entryCount > 0
                      ? ` (${t(data.summary.net >= 0 ? 'ledger.profit' : 'ledger.loss')})`
                      : ''}
                  </p>
                  <p
                    className={cn(
                      'mt-1 text-sm font-bold sm:text-base',
                      data.summary.net < 0 ? 'text-destructive' : 'text-primary',
                    )}
                  >
                    {money(data.summary.net)}
                  </p>
                </div>
              </div>

              {expenseBars.length > 0 ? (
                <div>
                  <p className="mb-2 text-xs font-semibold text-muted-foreground">
                    {t('ledger.byCategory')}
                  </p>
                  <ul className="space-y-1.5">
                    {expenseBars.map((row) => (
                      <li key={row.key} className="flex items-center gap-2 text-xs">
                        <span className="w-20 shrink-0">{t(`ledger.categories.${row.key}`)}</span>
                        <span className="h-2.5 flex-1 overflow-hidden rounded-full bg-muted">
                          <span
                            className={cn('block h-full rounded-full ring-1', accentToneClasses(LEDGER_CATEGORY_TONES[row.key]))}
                            style={{ width: `${row.percent}%` }}
                          />
                        </span>
                        <span className="w-24 shrink-0 text-end font-medium">{money(row.amount)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {incomeBars.length > 0 ? (
                <div>
                  <p className="mb-2 text-xs font-semibold text-muted-foreground">
                    {t('ledger.incomeByCategory')}
                  </p>
                  <ul className="space-y-1.5">
                    {incomeBars.map((row) => (
                      <li key={row.key} className="flex items-center gap-2 text-xs">
                        <span className="w-20 shrink-0">{t(`ledger.categories.${row.key}`)}</span>
                        <span className="h-2.5 flex-1 overflow-hidden rounded-full bg-muted">
                          <span
                            className={cn('block h-full rounded-full ring-1', accentToneClasses(LEDGER_CATEGORY_TONES[row.key]))}
                            style={{ width: `${row.percent}%` }}
                          />
                        </span>
                        <span className="w-24 shrink-0 text-end font-medium">{money(row.amount)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {(data.summary.byCrop ?? []).length > 0 ? (
                <div>
                  <p className="mb-2 text-xs font-semibold text-muted-foreground">
                    {t('ledger.byCrop')}
                  </p>
                  <ul className="space-y-1.5">
                    {(data.summary.byCrop ?? []).map((crop) => (
                      <li
                        key={crop.cropKey}
                        className="flex flex-wrap items-center gap-x-3 gap-y-0.5 rounded-xl border border-border/70 px-3 py-2 text-xs"
                      >
                        <span className="font-semibold">{crop.cropKey}</span>
                        <span className="text-muted-foreground">
                          {t('ledger.cropExpense')}: {money(crop.totalExpense)}
                        </span>
                        <span className="text-muted-foreground">
                          {t('ledger.cropIncome')}: {money(crop.totalIncome)}
                        </span>
                        <span className={cn('font-bold', crop.net < 0 ? 'text-destructive' : 'text-primary')}>
                          {t('ledger.cropNet')}: {money(crop.net)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {canWrite ? (
                <form onSubmit={onSubmit} className="space-y-3 rounded-xl border border-border/80 bg-card/70 p-3">
                  <p className="text-sm font-semibold">{t('ledger.addEntry')}</p>
                  <div className="grid grid-cols-2 gap-2" role="group" aria-label={t('ledger.addEntry')}>
                    {(['expense', 'income'] as LedgerEntryType[]).map((option) => (
                      <button
                        key={option}
                        type="button"
                        aria-pressed={type === option}
                        onClick={() => switchType(option)}
                        className={cn(
                          'min-h-11 rounded-xl px-3 text-sm font-semibold ring-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                          type === option
                            ? accentToneClasses(option === 'expense' ? 'terracotta' : 'leaf')
                            : 'bg-card text-muted-foreground ring-border hover:text-foreground',
                        )}
                      >
                        {t(`ledger.${option}`)}
                      </button>
                    ))}
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="ledger-category">{t('ledger.category')}</Label>
                      <select
                        id="ledger-category"
                        value={category}
                        onChange={(event) => setCategory(event.target.value as LedgerCategory)}
                        className="min-h-11 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {categories.map((key) => (
                          <option key={key} value={key}>
                            {t(`ledger.categories.${key}`)}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="ledger-crop">{t('ledger.crop')}</Label>
                      <select
                        id="ledger-crop"
                        value={cropKey}
                        onChange={(event) => setCropKey(event.target.value)}
                        className="min-h-11 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <option value="">{t('ledger.allCrops')}</option>
                        {crops.map((crop) => (
                          <option key={crop} value={crop}>
                            {crop}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="ledger-amount">{t('ledger.amount')}</Label>
                      <Input
                        id="ledger-amount"
                        inputMode="decimal"
                        type="number"
                        min="0"
                        step="any"
                        value={amount}
                        onChange={(event) => setAmount(event.target.value)}
                        placeholder={t('ledger.amountPlaceholder')}
                        className="min-h-11"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="ledger-date">{t('ledger.date')}</Label>
                      <Input
                        id="ledger-date"
                        type="date"
                        value={date}
                        onChange={(event) => setDate(event.target.value)}
                        className="min-h-11"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="ledger-note">{t('ledger.note')}</Label>
                      <Input
                        id="ledger-note"
                        value={note}
                        onChange={(event) => setNote(event.target.value)}
                        placeholder={t('ledger.notePlaceholder')}
                        maxLength={500}
                        className="min-h-11"
                      />
                    </div>
                  </div>
                  {formError ? (
                    <p role="alert" className="text-xs font-medium text-destructive">
                      {formError}
                    </p>
                  ) : null}
                  <Button type="submit" className="min-h-11 w-full sm:w-auto" disabled={addEntry.isPending}>
                    {addEntry.isPending ? t('ledger.saving') : t('ledger.save')}
                  </Button>
                </form>
              ) : null}

              {data.entries.length === 0 ? (
                <EmptyState compact icon={NotebookText} title={t('ledger.empty')} />
              ) : (
                <ul className="divide-y divide-border/70">
                  {data.entries.map((entry) => (
                    <li key={entry.id} className="flex items-center gap-3 py-2.5">
                      <span
                        className={cn(
                          'shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ring-1',
                          accentToneClasses(LEDGER_CATEGORY_TONES[entry.category]),
                        )}
                      >
                        {t(`ledger.categories.${entry.category}`)}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm">
                          {entry.note || t(`ledger.${entry.type}`)}
                        </span>
                        <span className="block text-xs text-muted-foreground">
                          {formatDate(entry.date, language, {
                            day: 'numeric',
                            month: 'short',
                            year: 'numeric',
                          })}
                          {entry.cropKey ? ` · ${entry.cropKey}` : ''}
                        </span>
                      </span>
                      <span
                        className={cn(
                          'shrink-0 text-sm font-bold',
                          entry.type === 'income' ? 'text-primary' : 'text-foreground',
                        )}
                      >
                        {entry.type === 'income' ? '+' : '−'}
                        {money(entry.amountTk)}
                      </span>
                      {canWrite ? (
                        <button
                          type="button"
                          aria-label={t('ledger.deleteEntry')}
                          onClick={() => deleteEntry.mutate(entry.id)}
                          disabled={deleteEntry.isPending}
                          className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : null}
        </CardContent>
      ) : null}
    </Card>
  );
}
