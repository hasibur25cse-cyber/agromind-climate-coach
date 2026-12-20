import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, Sprout, X } from 'lucide-react';
import { Button } from '@/components/ui/button';

/**
 * PWA install prompt: captures the browser's `beforeinstallprompt`
 * event (Chrome/Android) and offers an in-app install banner instead
 * of the browser's mini-infobar. Dismissing (or declining the native
 * prompt) is remembered in localStorage so the banner does not nag;
 * it never shows when already running as an installed app
 * (standalone display mode) or after `appinstalled`.
 */

export const INSTALL_DISMISSED_KEY = 'agromind-install-dismissed';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

function isDismissed(): boolean {
  try {
    return window.localStorage.getItem(INSTALL_DISMISSED_KEY) === '1';
  } catch {
    return false;
  }
}

function rememberDismissed(): void {
  try {
    window.localStorage.setItem(INSTALL_DISMISSED_KEY, '1');
  } catch {
    /* storage may be unavailable; banner just hides for this session */
  }
}

function isStandalone(): boolean {
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

export function InstallPrompt() {
  const { t } = useTranslation();
  const deferredPrompt = useRef<BeforeInstallPromptEvent | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (isDismissed() || isStandalone()) return undefined;

    const onBeforeInstallPrompt = (event: Event) => {
      // Stop the browser mini-infobar; we show our own banner instead.
      event.preventDefault();
      deferredPrompt.current = event as BeforeInstallPromptEvent;
      setVisible(true);
    };
    const onAppInstalled = () => {
      deferredPrompt.current = null;
      setVisible(false);
      rememberDismissed();
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
    window.addEventListener('appinstalled', onAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, []);

  if (!visible) return null;

  const dismiss = () => {
    rememberDismissed();
    deferredPrompt.current = null;
    setVisible(false);
  };

  const install = async () => {
    const promptEvent = deferredPrompt.current;
    if (!promptEvent) {
      setVisible(false);
      return;
    }
    try {
      await promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      if (choice.outcome === 'dismissed') rememberDismissed();
    } catch {
      /* prompt unavailable; just hide */
    } finally {
      deferredPrompt.current = null;
      setVisible(false);
    }
  };

  return (
    <div
      role="region"
      aria-label={t('pwa.installTitle')}
      className="fixed bottom-24 end-4 start-4 z-50 sm:start-auto sm:end-6 sm:max-w-sm lg:bottom-6"
    >
      <div className="flex items-start gap-3 rounded-2xl border border-border bg-card p-4 shadow-premium">
        <span className="icon-tile h-10 w-10 shrink-0 bg-primary-soft text-primary ring-1 ring-primary/15">
          <Sprout className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold">{t('pwa.installTitle')}</p>
          <p className="mt-0.5 text-xs leading-5 text-muted-foreground">{t('pwa.installBody')}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" onClick={() => void install()}>
              <Download className="h-4 w-4" aria-hidden="true" />
              {t('pwa.installButton')}
            </Button>
            <Button size="sm" variant="outline" onClick={dismiss}>
              {t('pwa.installDismiss')}
            </Button>
          </div>
        </div>
        <button
          type="button"
          onClick={dismiss}
          aria-label={t('pwa.installDismiss')}
          className="grid h-8 w-8 shrink-0 place-items-center rounded-md text-muted-foreground transition hover:bg-muted hover:text-foreground"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
