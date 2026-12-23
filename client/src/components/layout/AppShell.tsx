import { useEffect, useMemo, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  BookOpenCheck,
  Bookmark,
  Bot,
  ClipboardList,
  Handshake,
  Inbox,
  LayoutDashboard,
  LifeBuoy,
  MessageSquareText,
  MessagesSquare,
  MoreHorizontal,
  LogOut,
  MapPinned,
  PlusCircle,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sprout,
  Tag,
  TrendingUp,
  UserCheck,
  Users,
  UsersRound,
  type LucideIcon,
} from 'lucide-react';
import { Logo, LogoMark } from '@/components/common/Logo';
import { OfflineBanner } from '@/components/common/OfflineBanner';
import { Button } from '@/components/ui/button';
import { LanguageSwitcher, ThemeToggle } from './Controls';
import { NotificationBell } from './NotificationBell';
import { SkipLink } from './PublicLayout';
import { useAuth } from '@/providers/AuthProvider';
import { useToast } from '@/providers/ToastProvider';
import { api } from '@/api/endpoints';
import { cn, initials } from '@/lib/utils';
import type { UserRole } from '@/api/types';

interface NavItem {
  to: string;
  labelKey: string;
  icon: LucideIcon;
  /** Optional icon tone so similar destinations stay tellable apart. */
  iconClassName?: string;
  roles: UserRole[];
  match?: (pathname: string) => boolean;
  end?: boolean;
}

const navItems: NavItem[] = [
  {
    to: '/app',
    labelKey: 'nav.dashboard',
    icon: LayoutDashboard,
    roles: ['farmer', 'officer', 'admin'],
    end: true,
  },
  {
    to: '/app/farms/new',
    labelKey: 'nav.newFarm',
    icon: PlusCircle,
    roles: ['farmer', 'admin'],
  },
  {
    to: '/officer',
    labelKey: 'nav.officer',
    icon: MapPinned,
    roles: ['officer', 'admin'],
  },
  {
    to: '/admin',
    labelKey: 'nav.admin',
    icon: ShieldCheck,
    roles: ['admin'],
    end: true,
  },
  {
    to: '/admin/knowledge',
    labelKey: 'nav.knowledge',
    icon: BookOpenCheck,
    roles: ['admin'],
  },
  {
    to: '/admin/users',
    labelKey: 'nav.users',
    icon: Users,
    roles: ['admin'],
  },
  {
    to: '/admin/officers',
    labelKey: 'nav.officers',
    icon: UserCheck,
    roles: ['admin'],
  },
  {
    to: '/admin/farms',
    labelKey: 'nav.adminFarms',
    icon: Sprout,
    roles: ['admin'],
  },
  {
    to: '/admin/advice',
    labelKey: 'nav.advice',
    icon: MessageSquareText,
    roles: ['admin'],
  },
  {
    to: '/admin/messages',
    labelKey: 'nav.messages',
    icon: MessagesSquare,
    roles: ['admin'],
  },
  {
    to: '/admin/support',
    labelKey: 'nav.supportInbox',
    icon: Inbox,
    roles: ['admin'],
  },
  {
    to: '/admin/community',
    labelKey: 'nav.moderation',
    icon: ShieldAlert,
    roles: ['admin'],
  },
  {
    to: '/admin/market',
    labelKey: 'nav.marketData',
    icon: TrendingUp,
    roles: ['admin'],
  },
  {
    to: '/admin/my-plans',
    labelKey: 'myPlans.nav',
    icon: ClipboardList,
    roles: ['admin'],
  },

  {
    to: '/app/assistant',
    labelKey: 'nav.assistant',
    icon: Bot,
    roles: ['farmer', 'officer', 'admin'],
  },
  {
    to: '/app/market',
    labelKey: 'nav.market',
    icon: Tag,
    iconClassName: 'text-tab-fertilizer',
    roles: ['farmer', 'officer', 'admin'],
  },
  {
    to: '/app/marketplace',
    labelKey: 'nav.marketplace',
    icon: Handshake,
    iconClassName: 'text-tab-rotation',
    roles: ['farmer', 'officer', 'admin'],
  },
  {
    to: '/app/community',
    labelKey: 'nav.community',
    icon: UsersRound,
    roles: ['farmer', 'officer', 'admin'],
  },
  {
    to: '/app/saved',
    labelKey: 'extras.navSaved',
    icon: Bookmark,
    roles: ['farmer', 'officer', 'admin'],
  },
  {
    to: '/app/help',
    labelKey: 'nav.help',
    icon: LifeBuoy,
  roles: ['farmer', 'officer', 'admin'],
  },
  {
    to: '/app/settings',
    labelKey: 'nav.settings',
    icon: Settings,
    roles: ['farmer', 'officer', 'admin'],
  },
];

function useVisibleNav() {
  const { user } = useAuth();
  return useMemo(
    () => navItems.filter((item) => (user ? item.roles.includes(user.role) : false)),
    [user],
  );
}

function isItemActive(item: NavItem, pathname: string): boolean {
  if (item.end) return pathname === item.to;
  return pathname === item.to || pathname.startsWith(`${item.to}/`);
}

/**
 * Unread officer-message badge target: farmers read officer replies from
 * their farm pages (reached via the dashboard), officers from the officer
 * inbox. Admins are not thread participants, so they get no badge.
 */
function messageBadgeTarget(role: UserRole | undefined): string | null {
  if (role === 'farmer') return '/app';
  if (role === 'officer') return '/officer';
  return null;
}

function UnreadBadge({ count, className }: { count: number; className?: string }) {
  const { t } = useTranslation();
  if (count <= 0) return null;
  return (
    <span
      className={cn(
        'grid min-h-5 min-w-5 shrink-0 place-items-center rounded-full bg-destructive px-1 text-[0.65rem] font-bold leading-none text-destructive-foreground',
        className,
      )}
      aria-label={t('nav.unreadMessages', { count })}
    >
      {count > 99 ? '99+' : count}
    </span>
  );
}

/**
 * Unread count for the badge, fetched like the notification bell
 * (mount + 60 s poll + window focus, silent on failure) so the shell
 * never depends on a query provider. Opening a thread marks messages
 * read server-side; the next poll/focus clears the badge.
 */
function useMessageBadge() {
  const { user } = useAuth();
  const target = messageBadgeTarget(user?.role);
  const [count, setCount] = useState(0);

  useEffect(() => {
    if (!target) {
      setCount(0);
      return undefined;
    }
    let cancelled = false;
    const refresh = () => {
      api.farms
        .unreadMessageCount()
        .then((value) => {
          if (!cancelled) setCount(value);
        })
        .catch(() => undefined);
    };
    refresh();
    const timer = window.setInterval(refresh, 60_000);
    window.addEventListener('focus', refresh);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
    };
  }, [target]);

  return { target, count: target ? count : 0 };
}

function Sidebar() {
  const { t } = useTranslation();
  const { user, logout } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const items = useVisibleNav();
  const messageBadge = useMessageBadge();

  const handleLogout = async () => {
    await logout();
    toast({ description: t('toast.logoutSuccess'), variant: 'success' });
    navigate('/login', { replace: true });
  };

  return (
    <aside className="fixed inset-y-0 start-0 z-30 hidden w-[var(--sidebar-width)] flex-col border-e border-border/80 bg-card shadow-[8px_0_32px_-28px_hsl(var(--shadow-color)/0.35)] lg:flex">
      <div className="flex h-[4.75rem] items-center border-b-4 border-accent/70 bg-banner px-5">
        <Logo
          tone="onDark"
          to={user?.role === 'admin' ? '/admin' : user?.role === 'officer' ? '/officer' : '/app'}
        />
      </div>
      <nav className="flex-1 space-y-1 overflow-y-auto p-3" aria-label={t('nav.menu')}>
        {items.map((item) => {
          const active = isItemActive(item, location.pathname);
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              className={cn(
                'group relative flex min-h-11 items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors',
                active
                  ? 'bg-primary-soft/85 text-primary shadow-xs ring-1 ring-primary/10'
                  : 'text-muted-foreground hover:bg-muted/80 hover:text-foreground',
              )}
              aria-current={active ? 'page' : undefined}
            >
              {active ? (
                <span className="absolute inset-y-2 start-0 w-0.5 rounded-full bg-primary" aria-hidden="true" />
              ) : null}
              <Icon className={cn('h-[1.15rem] w-[1.15rem] shrink-0', item.iconClassName ?? (active ? 'text-primary' : 'text-muted-foreground group-hover:text-foreground'))} aria-hidden="true" />
              {t(item.labelKey)}
              {item.to === messageBadge.target ? (
                <UnreadBadge count={messageBadge.count} className="ms-auto" />
              ) : active ? (
                <span className="ms-auto h-1.5 w-1.5 rounded-full bg-primary/70" aria-hidden="true" />
              ) : null}
            </NavLink>
          );
        })}
      </nav>
      <div className="border-t border-border p-3">
        <div className="flex items-center gap-3 rounded-xl border border-primary/15 bg-primary-soft/40 p-3 shadow-xs">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-primary text-xs font-bold text-primary-foreground shadow-sm">
            {user ? initials(user.name) : <Sprout className="h-4 w-4" aria-hidden="true" />}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{user?.name}</p>
            <p className="truncate text-xs text-muted-foreground">{user ? t(`roles.${user.role}`) : ''}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="mt-2 flex min-h-11 w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-muted-foreground transition hover:bg-destructive-soft hover:text-destructive"
        >
          <LogOut className="h-4 w-4" aria-hidden="true" />
          {t('common.logout')}
        </button>
      </div>
    </aside>
  );
}

function MobileTabBar() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const location = useLocation();
  const messageBadge = useMessageBadge();
  // Explicit per-role tabs: settings must always be reachable on mobile
  // (previously slice(0, 4) silently dropped it for farmers).
  const wanted =
    user?.role === 'admin'
      ? ['/app', '/admin', '/app/assistant', '/app/settings']
      : user?.role === 'officer'
        ? ['/app', '/officer', '/app/assistant', '/app/settings']
        : ['/app', '/app/farms/new', '/app/assistant', '/app/settings'];
  const visible = useVisibleNav();
  const items = wanted
    .map((to) => visible.find((item) => item.to === to))
    .filter((item): item is NavItem => Boolean(item));
  // Everything else (market, marketplace, community, help, admin pages…)
  // must still be reachable on mobile — previously there was no path at
  // all from the tab bar. A "More" tab opens the remaining destinations.
  const [moreOpen, setMoreOpen] = useState(false);
  const moreItems = visible.filter((item) => !wanted.includes(item.to));
  const moreActive = moreItems.some((item) => isItemActive(item, location.pathname));

  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden"
      aria-label={t('nav.mobileNav')}
    >
      {moreOpen && moreItems.length > 0 ? (
        <ul className="mx-auto grid max-h-[55dvh] max-w-lg grid-cols-2 gap-1 overflow-y-auto border-b border-border p-2">
          {moreItems.map((item) => {
            const Icon = item.icon;
            const active = isItemActive(item, location.pathname);
            return (
              <li key={item.to}>
                <Link
                  to={item.to}
                  onClick={() => setMoreOpen(false)}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'flex min-h-11 items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium',
                    active ? 'bg-primary-soft text-primary' : 'text-muted-foreground hover:bg-muted/80',
                  )}
                >
                  <Icon className={cn('h-4 w-4 shrink-0', item.iconClassName)} aria-hidden="true" />
                  <span className="truncate">{t(item.labelKey)}</span>
                  {item.to === messageBadge.target ? (
                    <UnreadBadge count={messageBadge.count} className="ms-auto" />
                  ) : null}
                </Link>
              </li>
            );
          })}
        </ul>
      ) : null}
      <ul className="mx-auto flex max-w-lg items-stretch justify-around">
        {items.map((item) => {
          const active = isItemActive(item, location.pathname);
          const Icon = item.icon;
          return (
            <li key={item.to} className="flex-1">
              <Link
                to={item.to}
                className={cn(
                  'flex min-h-[4.25rem] flex-col items-center justify-center gap-1 px-2 pb-1 pt-2.5 text-[0.68rem] font-semibold transition',
                  active ? 'text-primary' : 'text-muted-foreground hover:text-foreground',
                )}
                aria-current={active ? 'page' : undefined}
              >
                <span
                  className={cn(
                    'relative grid h-8 w-12 place-items-center rounded-full transition-all',
                    active && 'bg-primary-soft shadow-xs ring-1 ring-primary/10',
                  )}
                >
                  <Icon className="h-[1.2rem] w-[1.2rem]" aria-hidden="true" />
                  {item.to === messageBadge.target ? (
                    <UnreadBadge count={messageBadge.count} className="absolute -end-1 -top-1" />
                  ) : null}
                </span>
                <span className="max-w-full truncate">{t(item.labelKey)}</span>
              </Link>
            </li>
          );
        })}
        {moreItems.length > 0 ? (
          <li className="flex-1">
            <button
              type="button"
              onClick={() => setMoreOpen((open) => !open)}
              aria-expanded={moreOpen}
              className={cn(
                'flex min-h-[4.25rem] w-full flex-col items-center justify-center gap-1 px-2 pb-1 pt-2.5 text-[0.68rem] font-semibold transition',
                moreActive || moreOpen ? 'text-primary' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              <span
                className={cn(
                  'grid h-8 w-12 place-items-center rounded-full transition-all',
                  (moreActive || moreOpen) && 'bg-primary-soft shadow-xs ring-1 ring-primary/10',
                )}
              >
                <MoreHorizontal className="h-[1.2rem] w-[1.2rem]" aria-hidden="true" />
              </span>
              <span className="max-w-full truncate">{t('nav.more')}</span>
            </button>
          </li>
        ) : null}
      </ul>
    </nav>
  );
}

export function AppShell() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const location = useLocation();
  const items = useVisibleNav();
  const active = items.find((item) => isItemActive(item, location.pathname));
  // Detail routes have no nav item; title them honestly instead of
  // falling back to "Dashboard".
  const detailTitleKey = /^\/app\/farms\/[^/]+\/crops\/[^/]+$/.test(location.pathname)
    ? 'myCrops.title'
    : /^\/app\/farms\/[^/]+\/report$/.test(location.pathname)
      ? 'nav.farmReport'
      : /^\/app\/farms\/[^/]+$/.test(location.pathname)
        ? 'farm.title'
        : /^\/admin\/farms\/[^/]+$/.test(location.pathname)
          ? 'farm.title'
          : /^\/admin\/users\/[^/]+\/overview$/.test(location.pathname)
            ? 'nav.users'
            : null;
  const headerTitleKey = detailTitleKey ?? active?.labelKey ?? 'nav.dashboard';

  return (
    <div className="min-h-screen bg-background">
      <SkipLink />
      <Sidebar />
      <div className="lg:ps-[var(--sidebar-width)]">
        <header className="sticky top-0 z-20 border-b border-border/70 glass">
          <div className="flex h-[4.75rem] items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
            <div className="flex min-w-0 items-center gap-3">
              <Link
                to={user?.role === 'admin' ? '/admin' : user?.role === 'officer' ? '/officer' : '/app'}
                className="lg:hidden"
                aria-label={t('brand.full')}
              >
                <LogoMark className="h-9 w-9" />
              </Link>
              <div className="hidden min-w-0 sm:block">
                <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                  {t('brand.short')}
                </p>
                <p className="truncate text-lg font-semibold leading-tight">{t(headerTitleKey)}</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <NotificationBell />
              <LanguageSwitcher />
              <ThemeToggle />
              <Link
                to="/app/settings"
                className="hidden min-h-11 items-center gap-2 rounded-full border border-border/80 bg-card/70 py-1 pe-3 ps-1 text-start shadow-xs transition hover:border-primary/30 hover:bg-card sm:flex"
                aria-label={t('nav.accountMenu')}
              >
                <span className="grid h-7 w-7 place-items-center rounded-full bg-primary text-2xs font-bold text-primary-foreground">
                  {user ? initials(user.name) : ''}
                </span>
                <span className="hidden max-w-28 truncate text-xs font-semibold md:block">{user?.name}</span>
              </Link>
            </div>
          </div>
        </header>
        <main id="main-content" tabIndex={-1} className="px-4 pb-28 pt-6 sm:px-6 lg:px-8 lg:pb-10 lg:pt-8">
          <div key={location.pathname} className="mx-auto w-full max-w-[84rem]">
            <OfflineBanner />
            <Outlet />
          </div>
        </main>
      </div>
      <MobileTabBar />
    </div>
  );
}

export function AppShellFooterAction({
  children,
  variant = 'outline',
  onClick,
}: {
  children: React.ReactNode;
  variant?: 'outline' | 'default' | 'danger';
  onClick?: () => void;
}) {
  return (
    <Button variant={variant} size="sm" onClick={onClick}>
      {children}
    </Button>
  );
}
