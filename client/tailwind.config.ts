import type { Config } from 'tailwindcss';

export default {
  darkMode: ['class'],
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    container: {
      center: true,
      padding: { DEFAULT: '1.25rem', sm: '1.5rem', lg: '2rem' },
      screens: { '2xl': '1320px' },
    },
    extend: {
      colors: {
        border: 'hsl(var(--border))',
        input: 'hsl(var(--input))',
        ring: 'hsl(var(--ring))',
        background: 'hsl(var(--background))',
        foreground: 'hsl(var(--foreground))',
        primary: {
          DEFAULT: 'hsl(var(--primary))',
          foreground: 'hsl(var(--primary-foreground))',
          soft: 'hsl(var(--primary-soft))',
        },
        secondary: {
          DEFAULT: 'hsl(var(--secondary))',
          foreground: 'hsl(var(--secondary-foreground))',
        },
        muted: {
          DEFAULT: 'hsl(var(--muted))',
          foreground: 'hsl(var(--muted-foreground))',
        },
        accent: {
          DEFAULT: 'hsl(var(--accent))',
          foreground: 'hsl(var(--accent-foreground))',
          soft: 'hsl(var(--accent-soft))',
        },
        destructive: {
          DEFAULT: 'hsl(var(--destructive))',
          foreground: 'hsl(var(--destructive-foreground))',
          soft: 'hsl(var(--destructive-soft))',
        },
        warning: {
          DEFAULT: 'hsl(var(--warning))',
          foreground: 'hsl(var(--warning-foreground))',
          soft: 'hsl(var(--warning-soft))',
        },
        success: {
          DEFAULT: 'hsl(var(--success))',
          foreground: 'hsl(var(--success-foreground))',
          soft: 'hsl(var(--success-soft))',
        },
        card: {
          DEFAULT: 'hsl(var(--card))',
          foreground: 'hsl(var(--card-foreground))',
        },
        popover: {
          DEFAULT: 'hsl(var(--popover))',
          foreground: 'hsl(var(--popover-foreground))',
        },
        sand: {
          DEFAULT: 'hsl(var(--sand))',
          deep: 'hsl(var(--sand-deep))',
        },
        clay: {
          DEFAULT: 'hsl(var(--clay))',
          soft: 'hsl(var(--clay-soft))',
        },
        sky: {
          DEFAULT: 'hsl(var(--sky))',
          soft: 'hsl(var(--sky-soft))',
        },
        paper: 'hsl(var(--paper))',
        banner: {
          DEFAULT: 'hsl(var(--banner))',
          foreground: 'hsl(var(--banner-foreground))',
          soft: 'hsl(var(--banner-soft))',
        },
        'line-strong': 'hsl(var(--line-strong))',
        risk: {
          low: 'hsl(var(--risk-low))',
          'low-soft': 'hsl(var(--risk-low-soft))',
          moderate: 'hsl(var(--risk-moderate))',
          'moderate-soft': 'hsl(var(--risk-moderate-soft))',
          high: 'hsl(var(--risk-high))',
          'high-soft': 'hsl(var(--risk-high-soft))',
          unknown: 'hsl(var(--risk-unknown))',
          'unknown-soft': 'hsl(var(--risk-unknown-soft))',
        },
        tab: { risk: 'hsl(var(--tab-risk))', 'risk-soft': 'hsl(var(--tab-risk-soft))', advice: 'hsl(var(--tab-advice))', 'advice-soft': 'hsl(var(--tab-advice-soft))', backtest: 'hsl(var(--tab-backtest))', 'backtest-soft': 'hsl(var(--tab-backtest-soft))', impact: 'hsl(var(--tab-impact))', 'impact-soft': 'hsl(var(--tab-impact-soft))', rotation: 'hsl(var(--tab-rotation))', 'rotation-soft': 'hsl(var(--tab-rotation-soft))', fertilizer: 'hsl(var(--tab-fertilizer))', 'fertilizer-soft': 'hsl(var(--tab-fertilizer-soft))' },
        water: { DEFAULT: 'hsl(var(--water))', soft: 'hsl(var(--water-soft))' },
      },
      fontFamily: {
        sans: ['"Hind Siliguri"', '"Inter"', 'system-ui', 'sans-serif'],
        latin: ['"Plus Jakarta Sans"', '"Inter"', 'system-ui', 'sans-serif'],
        bangla: ['"Hind Siliguri"', '"Noto Sans Bengali"', 'sans-serif'],
      },
      fontSize: {
        '2xs': ['0.75rem', { lineHeight: '1.35' }],
        xs: ['0.8125rem', { lineHeight: '1.55' }],
        sm: ['0.9375rem', { lineHeight: '1.6' }],
        base: ['1.0625rem', { lineHeight: '1.75' }],
        lg: ['1.1875rem', { lineHeight: '1.7' }],
        xl: ['1.3125rem', { lineHeight: '1.6' }],
        '2xl': ['1.625rem', { lineHeight: '1.45' }],
        '3xl': ['2rem', { lineHeight: '1.35' }],
        '4xl': ['2.5rem', { lineHeight: '1.25' }],
        '5xl': ['3.25rem', { lineHeight: '1.15' }],
        '6xl': ['4rem', { lineHeight: '1.08' }],
        '7xl': ['4.75rem', { lineHeight: '1.02', letterSpacing: '-0.035em' }],
        display: ['clamp(2.2rem, 5vw, 3.9rem)', { lineHeight: '1.06', letterSpacing: '-0.032em' }],
        title: ['clamp(1.65rem, 3vw, 2.35rem)', { lineHeight: '1.16', letterSpacing: '-0.024em' }],
      },
      borderRadius: {
        lg: 'var(--radius)',
        md: 'calc(var(--radius) - 4px)',
        sm: 'calc(var(--radius) - 8px)',
        xl: 'calc(var(--radius) + 6px)',
        '2xl': 'calc(var(--radius) + 12px)',
        '3xl': 'calc(var(--radius) + 20px)',
      },
      boxShadow: {
        xs: '0 1px 2px hsl(var(--shadow-color) / 0.05)',
        sm: '0 1px 2px hsl(var(--shadow-color) / 0.05), 0 2px 8px hsl(var(--shadow-color) / 0.04)',
        DEFAULT: '0 2px 4px hsl(var(--shadow-color) / 0.05), 0 8px 24px -8px hsl(var(--shadow-color) / 0.12)',
        md: '0 4px 8px -2px hsl(var(--shadow-color) / 0.07), 0 16px 32px -12px hsl(var(--shadow-color) / 0.16)',
        lg: '0 8px 16px -4px hsl(var(--shadow-color) / 0.08), 0 28px 56px -20px hsl(var(--shadow-color) / 0.2)',
        premium:
          '0 1px 1px hsl(var(--shadow-color) / 0.04), 0 12px 28px -18px hsl(var(--shadow-color) / 0.3), 0 42px 80px -48px hsl(var(--shadow-color) / 0.32)',
        lift:
          '0 2px 4px hsl(var(--shadow-color) / 0.05), 0 24px 52px -26px hsl(var(--shadow-color) / 0.38)',
        inner: 'inset 0 1px 2px hsl(var(--shadow-color) / 0.06)',
      },
      keyframes: {
        'fade-up': {
          from: { opacity: '0', transform: 'translateY(12px)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
        'fade-in': { from: { opacity: '0' }, to: { opacity: '1' } },
        shimmer: {
          '100%': { transform: 'translateX(100%)' },
        },
        'pulse-soft': {
          '0%, 100%': { opacity: '1' },
          '50%': { opacity: '0.55' },
        },
        float: {
          '0%, 100%': { transform: 'translateY(0)' },
          '50%': { transform: 'translateY(-6px)' },
        },
        'draw-line': {
          from: { strokeDashoffset: '400' },
          to: { strokeDashoffset: '0' },
        },
        'accordion-down': {
          from: { height: '0' },
          to: { height: 'var(--radix-accordion-content-height)' },
        },
        'accordion-up': {
          from: { height: 'var(--radix-accordion-content-height)' },
          to: { height: '0' },
        },
        'slide-in-right': {
          from: { transform: 'translateX(100%)' },
          to: { transform: 'translateX(0)' },
        },
      },
      animation: {
        'fade-up': 'fade-up 0.5s cubic-bezier(0.22, 1, 0.36, 1) both',
        'fade-in': 'fade-in 0.4s ease-out both',
        shimmer: 'shimmer 1.8s infinite',
        'pulse-soft': 'pulse-soft 2.4s ease-in-out infinite',
        float: 'float 5s ease-in-out infinite',
        'draw-line': 'draw-line 2.4s ease-out forwards',
        'accordion-down': 'accordion-down 0.2s ease-out',
        'accordion-up': 'accordion-up 0.2s ease-out',
        'slide-in-right': 'slide-in-right 0.28s cubic-bezier(0.22, 1, 0.36, 1) both',
      },
    },
  },
  plugins: [require('tailwindcss-animate')],
} satisfies Config;
