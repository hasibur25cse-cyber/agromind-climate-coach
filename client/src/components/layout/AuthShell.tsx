import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, BadgeCheck, Link2, ShieldCheck } from 'lucide-react';
import { Logo } from '@/components/common/Logo';
import { LanguageSwitcher, ThemeToggle } from './Controls';

export function AuthShell({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <div className="min-h-screen bg-background">
      <div className="grid min-h-screen lg:grid-cols-[1fr_0.85fr]">
        <div className="flex min-h-screen flex-col">
          <header className="flex items-center justify-between gap-3 px-5 py-5 sm:px-8">
            <Logo />
            <div className="flex items-center gap-2">
              <LanguageSwitcher />
              <ThemeToggle />
            </div>
          </header>
          <main id="main-content" className="flex flex-1 items-center justify-center px-5 py-8 sm:px-8">
            <div className="w-full max-w-[27rem]">
              <Link
                to="/"
                className="mb-6 inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground transition hover:text-foreground"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                {t('auth.backHome')}
              </Link>
              <h1 className="text-2xl sm:text-3xl">{title}</h1>
              <p className="mt-2 leading-7 text-muted-foreground">{subtitle}</p>
              <div className="mt-7">{children}</div>
              {footer ? <div className="mt-6 text-center text-sm text-muted-foreground">{footer}</div> : null}
            </div>
          </main>
          <footer className="px-5 py-5 text-center text-xs text-muted-foreground sm:px-8">
            © {new Date().getFullYear()} {t('brand.full')}
          </footer>
        </div>

        <aside className="relative hidden overflow-hidden border-s border-primary bg-primary text-primary-foreground lg:flex lg:flex-col lg:justify-between">
          <div className="hero-grid absolute inset-0" aria-hidden="true" />
          <svg
            viewBox="0 0 600 800"
            className="absolute inset-0 h-full w-full text-primary-foreground/[0.08]"
            aria-hidden="true"
            preserveAspectRatio="xMidYMid slice"
          >
            <g fill="none" stroke="currentColor" strokeWidth="1.3">
              {Array.from({ length: 17 }).map((_, index) => (
                <path key={index} d={`M-40 ${70 + index * 44}c90-30 150 12 236 0s142-40 230-12 132 2 214-18`} />
              ))}
            </g>
            <g fill="none" stroke="hsl(var(--primary-foreground) / 0.16)" strokeWidth="1">
              <path d="M80 0v800M220 0v800M360 0v800M500 0v800" strokeDasharray="4 10" />
              <path d="M0 200h600M0 400h600M0 600h600" strokeDasharray="4 10" />
            </g>
          </svg>
          <div className="relative p-10 xl:p-14">
            <div className="inline-flex items-center gap-2 rounded-full border border-primary/20 bg-card/70 px-3 py-1.5 text-xs font-semibold text-primary">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              {t('landing.hero.badgeTwo')}
            </div>
            <h2 className="mt-5 max-w-md text-3xl leading-snug text-primary-foreground">{t('landing.hero.title')}</h2>
            <p className="mt-4 max-w-md text-sm leading-7 text-primary-foreground/75">{t('landing.hero.subtitle')}</p>
          </div>
          <div className="relative p-10 xl:p-14">
            <div className="space-y-3 rounded-2xl border border-border/80 bg-card/75 p-5 backdrop-blur">
              {[
                { icon: Link2, text: t('landing.honesty.oneTitle') },
                { icon: BadgeCheck, text: t('landing.honesty.twoTitle') },
                { icon: ShieldCheck, text: t('landing.honesty.threeTitle') },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <div key={item.text} className="flex items-center gap-2.5 text-sm">
                    <span className="grid h-7 w-7 place-items-center rounded-md bg-primary-soft text-primary">
                      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                    {item.text}
                  </div>
                );
              })}
            </div>
            <p className="mt-4 max-w-sm text-xs leading-6 text-primary-foreground/60">{t('landing.footer.dataNotice')}</p>
          </div>
        </aside>
      </div>
    </div>
  );
}
