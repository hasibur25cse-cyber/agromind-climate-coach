import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDown, X } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { useDistricts } from '@/api/hooks';
import {
  districtLabel,
  findDistrict,
  localizedDistrictName,
  resolveDistrictLang,
  sortDistrictsByName,
  sortUpazilasByName,
  upazilaLabel,
} from '@/lib/districts';
import { cn } from '@/lib/utils';

/**
 * Shared searchable select (audit issue 28), extracted from the marketplace
 * district picker (fixes-26, issue 18) so every long list site-wide behaves
 * the same: type to filter, tap/click or arrow-key + Enter to choose, Esc to
 * close, an optional clear (×) button. The stored value is always the
 * option's canonical `value`; only the label is shown, so labels can stay
 * language-pure while `searchText` lets typing in either language filter.
 */

export interface SearchableOption {
  value: string;
  label: string;
  /** Extra text matched while typing (e.g. the other language's name). */
  searchText?: string;
}

export interface SearchableSelectProps {
  id: string;
  value: string;
  onChange: (value: string) => void;
  options: SearchableOption[];
  placeholder?: string;
  ariaLabel?: string;
  ariaInvalid?: boolean;
  disabled?: boolean;
  className?: string;
  inputClassName?: string;
  /** Show a × button that resets the value to '' (default true). */
  allowClear?: boolean;
  /**
   * Free-text mode (former datalist fields): typing updates the value
   * directly and picking a suggestion just completes it, so custom entries
   * the form already accepted keep working.
   */
  allowCustom?: boolean;
  /** Label for the leading '' option (e.g. "All districts"); omit to hide. */
  emptyOptionLabel?: string;
  onBlur?: () => void;
  name?: string;
  maxLength?: number;
}

export function SearchableSelect({
  id,
  value,
  onChange,
  options,
  placeholder,
  ariaLabel,
  ariaInvalid,
  disabled = false,
  className,
  inputClassName,
  allowClear = true,
  allowCustom = false,
  emptyOptionLabel,
  onBlur,
  name,
  maxLength,
}: SearchableSelectProps) {
  const { t } = useTranslation();
  const [query, setQuery] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(0);
  const listRef = useRef<HTMLUListElement>(null);

  const selected = options.find((option) => option.value === value);
  const displayValue = query ?? selected?.label ?? (allowCustom ? value : '');

  const filtered = useMemo(() => {
    const needle = (query ?? '').trim().toLowerCase();
    if (!needle) return options;
    return options.filter(
      (option) =>
        option.label.toLowerCase().includes(needle) ||
        (option.searchText ?? '').toLowerCase().includes(needle),
    );
  }, [options, query]);

  // The '' (all/none) row participates in keyboard navigation too.
  const rows: SearchableOption[] = useMemo(
    () =>
      emptyOptionLabel !== undefined
        ? [{ value: '', label: emptyOptionLabel }, ...filtered]
        : filtered,
    [emptyOptionLabel, filtered],
  );

  useEffect(() => {
    setHighlight(0);
  }, [query, open]);

  useEffect(() => {
    const row = listRef.current?.querySelector(`[data-row="${highlight}"]`);
    if (row && typeof row.scrollIntoView === 'function') {
      row.scrollIntoView({ block: 'nearest' });
    }
  }, [highlight, open]);

  const choose = (next: string) => {
    onChange(next);
    setQuery(null);
    setOpen(false);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!open) {
        setOpen(true);
        return;
      }
      setHighlight((current) =>
        rows.length === 0
          ? 0
          : (current + (event.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length,
      );
    } else if (event.key === 'Enter' && open && rows[highlight]) {
      // Only swallow Enter when it actually picks a row, so a closed
      // combobox still submits its form as before.
      event.preventDefault();
      choose(rows[highlight].value);
    } else if (event.key === 'Escape' && open) {
      event.preventDefault();
      setOpen(false);
      setQuery(null);
    }
  };

  const showClear = allowClear && !disabled && (value !== '' || (query ?? '') !== '');

  return (
    <div className={cn('relative', className)}>
      <Input
        id={id}
        name={name}
        value={displayValue}
        placeholder={placeholder}
        autoComplete="off"
        role="combobox"
        aria-expanded={open}
        aria-controls={`${id}-options`}
        aria-activedescendant={open && rows[highlight] ? `${id}-option-${highlight}` : undefined}
        aria-label={ariaLabel}
        aria-invalid={ariaInvalid || undefined}
        disabled={disabled}
        maxLength={maxLength}
        className={cn('pe-16', inputClassName)}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onChange={(event) => {
          setQuery(event.target.value);
          setOpen(true);
          if (allowCustom) onChange(event.target.value);
        }}
        onKeyDown={handleKeyDown}
        onBlur={() => {
          // Keep the chosen value; discard an unfinished search text.
          // The delay lets a tap on an option land first (options also
          // preventDefault on mousedown).
          window.setTimeout(() => {
            setOpen(false);
            setQuery(null);
            onBlur?.();
          }, 150);
        }}
      />
      <span className="pointer-events-none absolute end-2 top-1/2 flex -translate-y-1/2 items-center gap-0.5 text-muted-foreground">
        {showClear ? (
          <button
            type="button"
            aria-label={t('common.clearSelection')}
            className="pointer-events-auto flex h-8 w-8 items-center justify-center rounded-md hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              choose('');
            }}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        ) : null}
        <ChevronDown className="h-4 w-4" aria-hidden="true" />
      </span>
      {open && !disabled ? (
        <ul
          ref={listRef}
          id={`${id}-options`}
          role="listbox"
          className="absolute z-30 mt-1 max-h-56 w-full min-w-44 overflow-auto rounded-xl border border-border bg-card p-1 shadow-lg"
        >
          {rows.map((option, index) => (
            <li key={`${option.value}-${index}`}>
              <button
                type="button"
                id={`${id}-option-${index}`}
                data-row={index}
                role="option"
                aria-selected={value === option.value}
                className={cn(
                  'min-h-11 w-full rounded-lg px-3 text-start text-sm hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  index === highlight && 'bg-muted',
                  option.value === '' && 'font-semibold',
                )}
                onMouseDown={(event) => event.preventDefault()}
                onMouseEnter={() => setHighlight(index)}
                onClick={() => choose(option.value)}
              >
                {option.label}
              </button>
            </li>
          ))}
          {rows.length === 0 ? (
            <li className="px-3 py-2 text-sm text-muted-foreground">{t('common.noResults')}</li>
          ) : null}
        </ul>
      ) : null}
    </div>
  );
}

/**
 * Searchable dropdown over all 64 districts. Typing filters by Bangla or
 * English name in either UI language; the stored value is always the
 * canonical English district name, the label shown is language-pure.
 * `allowAll` adds a leading "all districts" row (value '').
 */
export function DistrictSelect({
  id,
  value,
  onChange,
  allowAll = false,
  placeholder,
  ariaLabel,
  ariaInvalid,
  disabled,
  className,
  inputClassName,
  allowClear,
  onBlur,
  name,
}: {
  id: string;
  value: string;
  onChange: (district: string) => void;
  allowAll?: boolean;
  placeholder?: string;
  ariaLabel?: string;
  ariaInvalid?: boolean;
  disabled?: boolean;
  className?: string;
  inputClassName?: string;
  allowClear?: boolean;
  onBlur?: () => void;
  name?: string;
}) {
  const { t, i18n } = useTranslation();
  const lang = resolveDistrictLang(i18n.language);
  const districtsQuery = useDistricts();
  const districts = useMemo(
    () => sortDistrictsByName(districtsQuery.data?.districts ?? [], lang),
    [districtsQuery.data, lang],
  );
  const options = useMemo<SearchableOption[]>(
    () =>
      districts.map((district) => ({
        value: district.district,
        label: districtLabel(district, lang),
        searchText: `${district.district} ${district.districtBn}`,
      })),
    [districts, lang],
  );
  // A stored Bangla/legacy name still displays (and clears) correctly even
  // though the canonical value differs in spelling.
  const canonical = findDistrict(districts, value)?.district ?? value;
  const displayOptions = useMemo(() => {
    if (!value || options.some((option) => option.value === canonical)) return options;
    return [
      { value: canonical, label: localizedDistrictName(districts, value, lang) },
      ...options,
    ];
  }, [options, value, canonical, districts, lang]);

  return (
    <SearchableSelect
      id={id}
      name={name}
      value={canonical}
      onChange={onChange}
      options={displayOptions}
      placeholder={placeholder ?? t('common.districtSearchPlaceholder')}
      ariaLabel={ariaLabel}
      ariaInvalid={ariaInvalid}
      disabled={disabled ?? districtsQuery.isLoading}
      className={className}
      inputClassName={inputClassName}
      allowClear={allowClear}
      emptyOptionLabel={allowAll ? t('marketplace.filter.allDistricts') : undefined}
      onBlur={onBlur}
    />
  );
}

/**
 * Searchable upazila dropdown, dependent on the chosen district (its
 * upazilas only). Stored value is the canonical English upazila name.
 */
export function UpazilaSelect({
  id,
  district,
  value,
  onChange,
  placeholder,
  ariaInvalid,
  className,
  inputClassName,
  onBlur,
  name,
}: {
  id: string;
  district: string;
  value: string;
  onChange: (upazila: string) => void;
  placeholder?: string;
  ariaInvalid?: boolean;
  className?: string;
  inputClassName?: string;
  onBlur?: () => void;
  name?: string;
}) {
  const { t, i18n } = useTranslation();
  const lang = resolveDistrictLang(i18n.language);
  const districtsQuery = useDistricts();
  const districts = districtsQuery.data?.districts ?? [];
  const selectedDistrict = findDistrict(districts, district);
  const options = useMemo<SearchableOption[]>(
    () =>
      sortUpazilasByName(selectedDistrict?.upazilas ?? [], lang).map((upazila) => ({
        value: upazila.name,
        label: upazilaLabel(upazila, lang),
        searchText: `${upazila.name} ${upazila.nameBn}`,
      })),
    [selectedDistrict, lang],
  );
  const canonical =
    options.find(
      (option) =>
        option.value.toLowerCase() === value.trim().toLowerCase() || option.label === value.trim(),
    )?.value ?? value;
  const displayOptions =
    value && !options.some((option) => option.value === canonical)
      ? [{ value: canonical, label: value.trim() }, ...options]
      : options;

  return (
    <SearchableSelect
      id={id}
      name={name}
      value={canonical}
      onChange={onChange}
      options={displayOptions}
      placeholder={placeholder ?? t('common.upazilaSearchPlaceholder')}
      ariaInvalid={ariaInvalid}
      disabled={!selectedDistrict}
      className={className}
      inputClassName={inputClassName}
      onBlur={onBlur}
    />
  );
}
