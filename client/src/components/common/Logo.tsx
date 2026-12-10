import { Link } from 'react-router-dom';
import { cn } from '@/lib/utils';

export function LogoMark({
  className,
  tone = 'default',
}: {
  className?: string;
  /** 'onDark' sits on the deep-green banner/sidebar strip. */
  tone?: 'default' | 'onDark';
}) {
  const onDark = tone === 'onDark';
  return (
    <svg
      viewBox="0 0 64 64"
      className={cn('h-9 w-9', className)}
      role="img"
      aria-hidden="true"
      focusable="false"
    >
      <rect
        width="64"
        height="64"
        rx="16"
        className={onDark ? 'fill-banner-foreground/15' : 'fill-primary'}
      />
      <path
        d="M32 49V29"
        className={onDark ? 'stroke-banner-foreground' : 'stroke-primary-foreground'}
        strokeWidth="3.5"
        strokeLinecap="round"
      />
      <path
        d="M32 34c-7 0-12-4-13-11 7-1 12 3 13 11Z"
        fill={onDark ? 'hsl(var(--banner-soft) / 0.55)' : 'hsl(var(--primary) / 0.32)'}
      />
      <path
        d="M32 30c7-1 11-5 11-12-7 0-11 4-11 12Z"
        className={onDark ? 'fill-banner-foreground' : 'fill-primary-foreground'}
        opacity=".82"
      />
      <path d="M32 43c-5 0-9-3-10-8 5 0 9 3 10 8Z" fill="hsl(var(--accent))" />
      <circle
        cx="32"
        cy="20"
        r="2.4"
        className={onDark ? 'fill-banner-foreground' : 'fill-primary-foreground'}
      />
    </svg>
  );
}

export function Logo({
  className,
  compact = false,
  to = '/',
  tone = 'default',
}: {
  className?: string;
  compact?: boolean;
  to?: string;
  tone?: 'default' | 'onDark';
}) {
  const onDark = tone === 'onDark';
  return (
    <Link
      to={to}
      className={cn('group inline-flex min-h-11 items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', className)}
      aria-label="AgroMind Climate Coach"
    >
      <LogoMark tone={tone} className="transition-transform duration-300 group-hover:-rotate-3" />
      {!compact ? (
        <span className="flex flex-col leading-none">
          <span
            className={cn(
              'text-[1.05rem] font-bold tracking-tight',
              onDark ? 'text-banner-foreground' : 'text-foreground',
            )}
          >
            এগ্রোমাইন্ড
          </span>
          <span
            className={cn(
              'mt-0.5 text-[0.62rem] font-semibold uppercase tracking-[0.18em]',
              onDark ? 'text-banner-foreground/70' : 'text-muted-foreground',
            )}
          >
            Climate Coach
          </span>
        </span>
      ) : null}
    </Link>
  );
}
