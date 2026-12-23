import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

export function formatNumber(
  value: number | null | undefined,
  language: string,
  options?: Intl.NumberFormatOptions,
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  try {
    return new Intl.NumberFormat(language === 'en' ? 'en-BD' : 'bn-BD', options).format(value);
  } catch {
    return String(value);
  }
}

export function formatDate(
  value: string | Date | null | undefined,
  language: string,
  options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'long', year: 'numeric' },
): string {
  if (!value) return '—';
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return '—';
  try {
    return new Intl.DateTimeFormat(language === 'en' ? 'en-GB' : 'bn-BD', options).format(date);
  } catch {
    return date.toISOString();
  }
}

/** Display-only grouping for Bangladeshi mobile numbers:
 * `01712345678` -> `01712-345678`, `+8801712345678` -> `+880 1712-345678`.
 * Anything else is returned unchanged; `tel:` links keep the raw number. */
export function formatPhone(value: string | null | undefined): string {
  if (!value) return '';
  const trimmed = value.trim();
  const local = /^(01\d{3})(\d{6})$/.exec(trimmed);
  if (local) return `${local[1]}-${local[2]}`;
  const intl = /^\+880(1\d{3})(\d{6})$/.exec(trimmed);
  if (intl) return `+880 ${intl[1]}-${intl[2]}`;
  return trimmed;
}

export function daysUntil(dateLike?: string | Date | null): number | null {
  if (!dateLike) return null;
  const target = typeof dateLike === 'string' ? new Date(dateLike) : dateLike;
  if (Number.isNaN(target.getTime())) return null;
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  return Math.round((startOfDay(target).getTime() - startOfDay(new Date()).getTime()) / 86400000);
}

export function formatDateTime(value: string | Date | null | undefined, language: string): string {
  return formatDate(value, language, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function relativeTime(
  value: string | Date | null | undefined,
  language: string,
  t: (key: string, options?: Record<string, unknown>) => string,
): string {
  if (!value) return t('common.naValue');
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return t('common.naValue');
  const diffMs = date.getTime() - Date.now();
  const abs = Math.abs(diffMs);
  const rtf = new Intl.RelativeTimeFormat(language === 'en' ? 'en' : 'bn', { numeric: 'auto' });
  const divisions: [number, Intl.RelativeTimeFormatUnit][] = [
    [1000 * 60 * 60 * 24 * 30, 'month'],
    [1000 * 60 * 60 * 24 * 7, 'week'],
    [1000 * 60 * 60 * 24, 'day'],
    [1000 * 60 * 60, 'hour'],
    [1000 * 60, 'minute'],
  ];
  for (const [amount, unit] of divisions) {
    if (abs >= amount) {
      try {
        return rtf.format(Math.round(diffMs / amount), unit);
      } catch {
        return formatDateTime(date, language);
      }
    }
  }
  return t('common.justNow');
}

export function daysSince(value: string | Date | null | undefined): number | null {
  if (!value) return null;
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return null;
  return Math.floor((Date.now() - date.getTime()) / 86_400_000);
}

export function initials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('');
}

export function escapeCsv(value: unknown): string {
  const text = value === null || value === undefined ? '' : String(value);
  if (/[",\n\r]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

export function downloadCsv(filename: string, rows: Array<Record<string, unknown>>, columns: string[]): void {
  const header = columns.map(escapeCsv).join(',');
  const body = rows.map((row) => columns.map((column) => escapeCsv(row[column])).join(',')).join('\r\n');
  const blob = new Blob([`\uFEFF${header}\r\n${body}`], { type: 'text/csv;charset=utf-8;' });
  downloadBlob(filename, blob);
}

export function downloadJson(filename: string, data: unknown): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8' });
  downloadBlob(filename, blob);
}

export function downloadBlob(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/** Internal app path only (single leading slash) — for server-supplied
 * links (bell notifications, saved items) so a poisoned record can never
 * navigate the user off-site or to a javascript: URL. */
export function safeInternalPath(value: string | undefined | null): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  return /^\/(?!\/)/.test(trimmed) ? trimmed : null;
}

export function safeExternalUrl(value: string | undefined | null): string | null {
  if (!value) return null;
  try {
    const url = new URL(value, window.location.origin);
    if (url.protocol === 'https:' || url.protocol === 'http:') return url.toString();
  } catch {
    return null;
  }
  return null;
}

/**
 * Safe <img src> for user-supplied media: an http(s) URL (presigned
 * object-storage link) or a raster-image data URL. Anything else
 * (javascript:, data:text/html, data:image/svg+xml with script) is
 * dropped, so a legacy/poisoned record cannot inject markup.
 */
export function safeImageSrc(value: string | undefined | null): string | null {
  if (!value) return null;
  if (/^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=\s]+$/.test(value)) return value;
  return safeExternalUrl(value);
}
