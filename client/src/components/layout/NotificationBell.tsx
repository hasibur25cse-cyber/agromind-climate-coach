import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Bell } from 'lucide-react';
import { api } from '@/api/endpoints';
import type { AppNotification } from '@/api/types';
import { useEventStream } from '@/lib/useEventStream';
import { cn, formatNumber, safeInternalPath } from '@/lib/utils';

/**
 * Navbar notification bell: national announcements, officer replies,
 * officer advice and risk alerts for the signed-in user.
 *
 * Refresh: on mount, every 60 s, on window focus, and when an SSE live
 * event arrives (officer advice / risk alert). All failures are silent —
 * the bell simply keeps its last known state, never breaks the shell.
 */

const POLL_MS = 60_000;

function relativeTime(iso: string, language: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const minutes = Math.round(diffMs / 60_000);
  const rtf = new Intl.RelativeTimeFormat(language === 'en' ? 'en' : 'bn', {
    numeric: 'auto',
  });
  if (Math.abs(minutes) < 60) return rtf.format(-minutes, 'minute');
  const hours = Math.round(minutes / 60);
  if (Math.abs(hours) < 24) return rtf.format(-hours, 'hour');
  return rtf.format(-Math.round(hours / 24), 'day');
}

export function NotificationBell() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<AppNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  const refresh = useCallback(async () => {
    try {
      const feed = await api.notifications.list();
      setItems(feed.items);
      setUnreadCount(feed.unreadCount);
      setFailed(false);
    } catch {
      setFailed(true);
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(), POLL_MS);
    const onFocus = () => void refresh();
    window.addEventListener('focus', onFocus);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', onFocus);
    };
  }, [refresh]);

  useEventStream({ onEvent: () => void refresh() });

  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const openItem = async (item: AppNotification) => {
    if (!item.read) {
      setItems((prev) => prev.map((n) => (n.id === item.id ? { ...n, read: true } : n)));
      setUnreadCount((count) => Math.max(0, count - 1));
      try {
        await api.notifications.markRead(item.id);
      } catch {
        void refresh();
      }
    }
    const target = safeInternalPath(item.link);
    if (target) {
      setOpen(false);
      navigate(target);
    }
  };

  const markAll = async () => {
    setItems((prev) => prev.map((n) => ({ ...n, read: true })));
    setUnreadCount(0);
    try {
      await api.notifications.markAllRead();
    } catch {
      void refresh();
    }
  };

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => {
          setOpen((value) => !value);
          if (!open) void refresh();
        }}
        className="relative inline-flex h-11 w-11 items-center justify-center rounded-lg border border-border bg-card/70 text-foreground transition hover:border-primary/30 hover:bg-primary-soft/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        aria-label={
          unreadCount > 0
            ? `${t('notifications.title')} — ${t('notifications.unread', { value: formatNumber(unreadCount, i18n.language) })}`
            : t('notifications.title')
        }
        aria-expanded={open}
        aria-haspopup="true"
        title={t('notifications.title')}
      >
        <Bell className="h-[1.15rem] w-[1.15rem]" aria-hidden="true" />
        {unreadCount > 0 ? (
          <span
            data-testid="notification-badge"
            className="absolute -end-1 -top-1 grid min-h-5 min-w-5 place-items-center rounded-full bg-destructive px-1 text-[0.65rem] font-bold leading-none text-destructive-foreground"
          >
            {unreadCount > 99 ? `${formatNumber(99, i18n.language)}+` : formatNumber(unreadCount, i18n.language)}
          </span>
        ) : null}
      </button>

      {open ? (
        <div
          role="menu"
          aria-label={t('notifications.title')}
          className="absolute end-0 top-[calc(100%+0.5rem)] z-30 w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-xl border border-border bg-card shadow-lg"
        >
          <div className="flex items-center justify-between gap-2 border-b border-border/70 px-4 py-3">
            <p className="text-sm font-semibold">{t('notifications.title')}</p>
            {unreadCount > 0 ? (
              <button
                type="button"
                onClick={() => void markAll()}
                className="text-xs font-semibold text-primary underline-offset-4 hover:underline"
              >
                {t('notifications.markAllRead')}
              </button>
            ) : null}
          </div>
          <div className="max-h-[min(24rem,70vh)] overflow-y-auto">
            {!loaded ? (
              <p className="px-4 py-6 text-center text-sm text-muted-foreground">
                {t('notifications.loading')}
              </p>
            ) : failed && items.length === 0 ? (
              <p className="px-4 py-6 text-center text-sm text-muted-foreground">
                {t('notifications.error')}
              </p>
            ) : items.length === 0 ? (
              <div className="px-4 py-6 text-center">
                <p className="text-sm font-medium">{t('notifications.empty')}</p>
                <p className="mt-1 text-xs leading-5 text-muted-foreground">
                  {t('notifications.emptyHint')}
                </p>
              </div>
            ) : (
              <ul>
                {items.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => void openItem(item)}
                      className={cn(
                        'flex w-full items-start gap-2.5 border-b border-border/50 px-4 py-3 text-start transition last:border-b-0 hover:bg-primary-soft/40',
                        !item.read && 'bg-primary-soft/30',
                      )}
                    >
                      <span
                        aria-hidden="true"
                        className={cn(
                          'mt-1.5 h-2 w-2 shrink-0 rounded-full',
                          item.read ? 'bg-transparent' : 'bg-primary',
                        )}
                      />
                      <span className="min-w-0 flex-1">
                        <span
                          title={item.title}
                          className={cn(
                            'block truncate text-sm',
                            item.read ? 'font-medium' : 'font-semibold',
                          )}
                        >
                          {item.title}
                        </span>
                        <span className="mt-0.5 block text-xs leading-5 text-muted-foreground">
                          {item.body}
                        </span>
                        <span className="mt-1 block text-[0.7rem] text-muted-foreground">
                          {relativeTime(item.createdAt, i18n.language)}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
