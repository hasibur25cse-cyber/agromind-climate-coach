import { useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowRight, Menu, Sprout, X } from 'lucide-react';
import { Logo } from '@/components/common/Logo';
import { OfflineBanner } from '@/components/common/OfflineBanner';
import { Button } from '@/components/ui/button';
import { LanguageSwitcher, ThemeToggle } from './Controls';
import { useAuth } from '@/providers/AuthProvider';
import { cn } from '@/lib/utils';

export function SkipLink() {
  const { t } = useTranslation();
  return (
    <a href="#main-content" className="skip-link">
      {t('common.skipToContent')}
    </a>
  );
}

const navItems = [
  { to: '/#how-it-works', labelKey: 'landing.nav.howItWorks' },
  { to: '/#sources', labelKey: 'landing.nav.sources' },
  { to: '/#for-officers', labelKey: 'landing.nav.forOfficers' },
  { to: '/#faq', labelKey: 'landing.nav.faq' },
  { to: '/about-ai', labelKey: 'nav.aboutAi' },
  { to: '/docs', labelKey: 'docs.navLabel' },
  { to: '/demo', labelKey: 'showcase.navDemo' },
];

export function PublicLayout() {
  const { t } = useTranslation();
  const { user, isAuthenticated } = useAuth();
  const [open, setOpen] = useState(false);
  const location = useLocation();

  const dashboardTarget =
    user?.role === 'admin' ? '/admin' : user?.role === 'officer' ? '/officer' : '/app';

  return (
    <div className="flex min-h-screen flex-col">
      <SkipLink />
      <header className="sticky top-0 z-40 border-b border-primary/20 glass">
        <div className="container flex h-[4.5rem] items-center justify-between gap-2 sm:gap-4">
          <Logo to="/" />
          <nav className="hidden items-center gap-1 lg:flex" aria-label={t('nav.menu')}>
            {navItems.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                className="rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {t(item.labelKey)}
              </Link>
            ))}
          </nav>
          <div className="flex items-center gap-2">
            <LanguageSwitcher />
            <ThemeToggle />
            {isAuthenticated ? (
              <Button asChild size="sm" className="hidden sm:inline-flex">
                <Link to={dashboardTarget}>
                  {t('nav.dashboard')}
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </Button>
            ) : (
              <div className="hidden items-center gap-2 sm:flex">
                <Button asChild variant="ghost" size="sm">
                  <Link to="/login">{t('nav.login')}</Link>
                </Button>
                <Button asChild size="sm">
                  <Link to="/register">{t('landing.nav.getStarted')}</Link>
                </Button>
              </div>
            )}
            <button
              type="button"
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-border bg-card/70 lg:hidden"
              onClick={() => setOpen((value) => !value)}
              aria-expanded={open}
              aria-controls="mobile-menu"
              aria-label={open ? t('common.close') : t('common.menu')}
            >
              {open ? <X className="h-5 w-5" aria-hidden="true" /> : <Menu className="h-5 w-5" aria-hidden="true" />}
            </button>
          </div>
        </div>
        {open ? (
            <div
              id="mobile-menu"
              className="border-t border-border bg-background/95 lg:hidden"
            >
              <nav className="container flex flex-col gap-1 py-4" aria-label={t('nav.mobileNav')}>
                {navItems.map((item) => (
                  <Link
                    key={item.to}
                    to={item.to}
                    onClick={() => setOpen(false)}
                    className="rounded-lg px-3 py-3 text-sm font-medium text-foreground hover:bg-muted"
                  >
                    {t(item.labelKey)}
                  </Link>
                ))}
                <div className="mt-3 flex flex-col gap-2 border-t border-border pt-3">
                  {isAuthenticated ? (
                    <Button asChild>
                      <Link to={dashboardTarget} onClick={() => setOpen(false)}>
                        {t('nav.dashboard')}
                      </Link>
                    </Button>
                  ) : (
                    <>
                      <Button asChild variant="outline">
                        <Link to="/login" onClick={() => setOpen(false)}>
                          {t('nav.login')}
                        </Link>
                      </Button>
                      <Button asChild>
                        <Link to="/register" onClick={() => setOpen(false)}>
                          {t('landing.nav.getStarted')}
                        </Link>
                      </Button>
                    </>
                  )}
                </div>
              </nav>
            </div>
          ) : null}
      </header>
      <main id="main-content" tabIndex={-1} className="flex-1" key={location.pathname}>
        <div className="container pt-4 empty:hidden">
          <OfflineBanner />
        </div>
        <Outlet />
      </main>
      <PublicFooter />
    </div>
  );
}

export function PublicFooter() {
  const { t } = useTranslation();
  const year = new Date().getFullYear();
  return (
    <footer className="mt-12 bg-primary text-primary-foreground">
      <div className="container py-12">
        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-4">
          <div className="sm:col-span-2 lg:col-span-1">
            <Logo className="[&_span]:text-primary-foreground" />
            <p className="mt-3 max-w-xs text-sm leading-7 text-primary-foreground/75">{t('landing.footer.tagline')}</p>
            <p className="mt-4 inline-flex items-center gap-1.5 text-xs text-primary-foreground/75">
              <Sprout className="h-3.5 w-3.5" aria-hidden="true" />
              {t('landing.footer.madeFor')}
            </p>
          </div>
          <div>
            <h3 className="text-sm font-semibold">{t('landing.footer.platform')}</h3>
            <ul className="mt-3 space-y-2 text-sm text-primary-foreground/75">
              <li><Link className="hover:text-primary-foreground hover:underline" to="/register">{t('nav.register')}</Link></li>
              <li><Link className="hover:text-primary-foreground hover:underline" to="/login">{t('nav.login')}</Link></li>
              <li><Link className="hover:text-primary-foreground hover:underline" to="/officer">{t('nav.officer')}</Link></li>
            </ul>
          </div>
          <div>
            <h3 className="text-sm font-semibold">{t('landing.footer.learn')}</h3>
            <ul className="mt-3 space-y-2 text-sm text-primary-foreground/75">
              <li><Link className="hover:text-primary-foreground hover:underline" to="/about-ai">{t('nav.aboutAi')}</Link></li>
              <li><Link className="hover:text-primary-foreground hover:underline" to="/docs">{t('docs.navLabel')}</Link></li>
              <li><Link className="hover:text-primary-foreground hover:underline" to="/demo">{t('showcase.navDemo')}</Link></li>
              <li><Link className="hover:text-primary-foreground hover:underline" to="/pitch">{t('showcase.navPitch')}</Link></li>
              <li><Link className="hover:text-primary-foreground hover:underline" to="/#sources">{t('landing.nav.sources')}</Link></li>
              <li><Link className="hover:text-primary-foreground hover:underline" to="/#faq">{t('landing.nav.faq')}</Link></li>
              <li><Link className="hover:text-primary-foreground hover:underline" to="/design">{t('landing.footer.design')}</Link></li>
            </ul>
          </div>
          <div>
            <h3 className="text-sm font-semibold">{t('landing.footer.legal')}</h3>
            <ul className="mt-3 space-y-2 text-sm text-primary-foreground/75">
              <li><Link className="hover:text-primary-foreground hover:underline" to="/about-ai#privacy">{t('landing.footer.privacy')}</Link></li>
            </ul>
          </div>
        </div>
        <div className="mt-10 flex flex-col gap-4 border-t border-primary-foreground/20 pt-6 text-xs text-primary-foreground/70 sm:flex-row sm:items-center sm:justify-between">
          <p>© {year} {t('brand.full')}. {t('landing.footer.rights')}</p>
          <p className="max-w-lg sm:text-end">{t('landing.footer.dataNotice')} {t('landing.footer.photoCredit')}</p>
        </div>
      </div>
    </footer>
  );
}

export function PublicNavLink({ to, children }: { to: string; children: React.ReactNode }) {
  return (
    <NavLink
      to={to}
      className={({ isActive }) =>
        cn(
          'rounded-lg px-3 py-2 text-sm font-medium transition',
          isActive ? 'bg-primary-soft text-primary' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
        )
      }
    >
      {children}
    </NavLink>
  );
}
