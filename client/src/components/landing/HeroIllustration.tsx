import { cn } from '@/lib/utils';

export function HeroIllustration({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 560 460"
      className={cn('h-auto w-full', className)}
      role="img"
      aria-label="মাঠ, আকাশ ও তথ্যরেখার একটি অলংকরণ"
    >
      <defs>
        <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="hsl(var(--accent) / 0.18)" />
          <stop offset="62%" stopColor="hsl(var(--background))" />
          <stop offset="100%" stopColor="hsl(var(--sand))" />
        </linearGradient>
        <linearGradient id="field" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="hsl(var(--primary) / 0.28)" />
          <stop offset="100%" stopColor="hsl(var(--primary) / 0.55)" />
        </linearGradient>
        <linearGradient id="fieldLight" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="hsl(var(--primary) / 0.4)" />
          <stop offset="100%" stopColor="hsl(var(--primary) / 0.16)" />
        </linearGradient>
        <radialGradient id="sun" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="hsl(var(--warning) / 0.72)" />
          <stop offset="70%" stopColor="hsl(var(--warning) / 0.22)" />
          <stop offset="100%" stopColor="hsl(var(--warning) / 0)" />
        </radialGradient>
        <pattern id="rows" width="26" height="18" patternUnits="userSpaceOnUse" patternTransform="rotate(-8)">
          <path d="M0 9h26" stroke="hsl(var(--primary-foreground) / 0.25)" strokeWidth="2" />
        </pattern>
      </defs>

      <rect width="560" height="460" rx="32" fill="url(#sky)" />
      <circle cx="430" cy="112" r="86" fill="url(#sun)" className="motion-safe:animate-pulse-soft" />
      <circle cx="430" cy="112" r="30" fill="hsl(var(--warning) / 0.55)" />

      <g stroke="hsl(var(--primary) / 0.16)" fill="none" strokeWidth="1">
        <path d="M-20 86c58-26 116-26 174 0s116 26 174 0 116-26 174 0 116 26 174 0" />
        <path d="M-20 122c58-26 116-26 174 0s116 26 174 0 116-26 174 0 116 26 174 0" />
        <path d="M-20 158c58-26 116-26 174 0s116 26 174 0 116-26 174 0 116 26 174 0" />
      </g>

      <g fill="none" stroke="hsl(var(--accent) / 0.5)" strokeWidth="1.6" strokeLinecap="round">
        <path d="M90 66c18 0 26 12 26 26s8 26 26 26h34" strokeDasharray="4 7" />
        <path d="M78 106h28" strokeDasharray="3 6" />
        <circle cx="90" cy="66" r="3" fill="hsl(var(--accent))" stroke="none" />
        <circle cx="176" cy="118" r="3.5" fill="hsl(var(--warning))" stroke="none" />
      </g>

      <g className="motion-safe:animate-float">
        <rect x="86" y="138" width="152" height="92" rx="14" fill="hsl(var(--card) / 0.86)" stroke="hsl(var(--border))" />
        <rect x="100" y="154" width="58" height="7" rx="3.5" fill="hsl(var(--muted-foreground) / 0.45)" />
        <rect x="100" y="171" width="96" height="5" rx="2.5" fill="hsl(var(--muted-foreground) / 0.22)" />
        <rect x="100" y="186" width="70" height="5" rx="2.5" fill="hsl(var(--muted-foreground) / 0.22)" />
        <rect x="100" y="204" width="44" height="14" rx="7" fill="hsl(var(--accent) / 0.18)" />
        <circle cx="118" cy="211" r="3" fill="hsl(var(--accent))" />
        <path d="M204 160c12 0 20 8 20 20v30" stroke="hsl(var(--primary) / 0.35)" fill="none" strokeDasharray="3 5" />
        <circle cx="224" cy="212" r="4" fill="hsl(var(--primary))" />
      </g>

      <path d="M-10 300c80-26 138-26 214 0s160 24 240-4 122-18 130-12v184H-10Z" fill="hsl(var(--primary) / 0.18)" />
      <path d="M-10 330c96-36 168-24 242-2s152 22 252-12 90-10 90-10v162H-10Z" fill="url(#fieldLight)" />
      <path d="M-10 356c88-28 168-16 248 6s176 8 262-20 74-6 74-6v132H-10Z" fill="url(#field)" />
      <path d="M-10 388c96-22 180-6 264 12s176 2 260-18 60-4 60-4v90H-10Z" fill="hsl(var(--primary) / 0.72)" />
      <rect x="-20" y="350" width="600" height="116" fill="url(#rows)" opacity="0.55" />

      <g fill="none" stroke="hsl(var(--primary-foreground) / 0.55)" strokeWidth="2.5" strokeLinecap="round">
        <path d="M130 382v-42" />
        <path d="M130 352c-14 0-24-8-26-22 14-1 24 7 26 22Z" fill="hsl(var(--primary-foreground) / 0.5)" />
        <path d="M130 344c13-1 21-9 22-23-13 0-21 8-22 23Z" fill="hsl(var(--primary-foreground) / 0.35)" />
        <path d="M214 396v-50" />
        <path d="M214 362c-16 0-27-9-29-25 16-1 27 8 29 25Z" fill="hsl(var(--primary-foreground) / 0.42)" />
        <path d="M214 354c15-1 24-10 25-26-15 0-24 9-25 26Z" fill="hsl(var(--primary-foreground) / 0.28)" />
        <path d="M366 390v-45" />
        <path d="M366 360c-14 0-24-8-26-22 14-1 24 7 26 22Z" fill="hsl(var(--primary-foreground) / 0.42)" />
        <path d="M366 352c13-1 21-9 22-23-13 0-21 8-22 23Z" fill="hsl(var(--primary-foreground) / 0.3)" />
      </g>

      <g transform="translate(360 252)">
        <rect width="150" height="82" rx="13" fill="hsl(var(--card) / 0.92)" stroke="hsl(var(--border))" />
        <circle cx="22" cy="24" r="7" fill="hsl(var(--accent) / 0.2)" />
        <path d="M22 29v-10M18 22l4-3 4 3" stroke="hsl(var(--accent))" strokeWidth="1.8" fill="none" strokeLinecap="round" />
        <rect x="38" y="18" width="54" height="6" rx="3" fill="hsl(var(--muted-foreground) / 0.4)" />
        <rect x="38" y="31" width="82" height="4.5" rx="2.25" fill="hsl(var(--muted-foreground) / 0.18)" />
        <rect x="14" y="46" width="122" height="4.5" rx="2.25" fill="hsl(var(--muted-foreground) / 0.16)" />
        <rect x="14" y="57" width="96" height="4.5" rx="2.25" fill="hsl(var(--muted-foreground) / 0.16)" />
        <rect x="14" y="68" width="54" height="4.5" rx="2.25" fill="hsl(var(--primary) / 0.3)" />
      </g>

      <g opacity="0.7">
        <circle cx="470" cy="330" r="5" fill="hsl(var(--accent))" />
        <circle cx="470" cy="330" r="12" fill="none" stroke="hsl(var(--accent) / 0.4)" />
        <circle cx="470" cy="330" r="20" fill="none" stroke="hsl(var(--accent) / 0.16)" />
      </g>
    </svg>
  );
}
