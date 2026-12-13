import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BellRing } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Alert } from '@/components/ui/alert';
import { api } from '@/api/endpoints';
import {
  getPushState,
  subscribeToPush,
  unsubscribeFromPush,
  type PushState,
} from '@/lib/push';

/**
 * Push-notification opt-in for this device, with honest states: unsupported
 * browser, server not configured yet (no VAPID keys), permission denied,
 * subscribed, or simply off. The toggle only appears operable when push
 * can actually work.
 */
export function PushToggle() {
  const { t } = useTranslation();
  const [state, setState] = useState<PushState | 'loading' | 'error'>('loading');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [testMessage, setTestMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    getPushState()
      .then((next) => {
        if (!cancelled) setState(next);
      })
      .catch(() => {
        // A failed state read (network/server) must not masquerade as
        // "push not configured on the server" (audit track E).
        if (!cancelled) setState('error');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleToggle = async (checked: boolean) => {
    setBusy(true);
    setError(null);
    setTestMessage(null);
    try {
      setState(checked ? await subscribeToPush() : await unsubscribeFromPush());
    } catch {
      setError(t('push.error'));
      // Re-read the real state so the switch never lies.
      setState(await getPushState().catch(() => 'error' as const));
    } finally {
      setBusy(false);
    }
  };

  const handleTest = async () => {
    setBusy(true);
    setError(null);
    setTestMessage(null);
    try {
      const result = await api.push.test();
      setTestMessage(result.sent > 0 ? t('push.testSent') : t('push.testNone'));
    } catch {
      setError(t('push.error'));
    } finally {
      setBusy(false);
    }
  };

  const operable = state === 'subscribed' || state === 'unsubscribed';

  return (
    <div className="space-y-3 border-t border-border pt-4">
      <div>
        <p className="flex items-center gap-2 text-sm font-semibold">
          <BellRing className="h-4 w-4 text-warning" aria-hidden="true" />
          {t('push.title')}
        </p>
        <p className="mt-1 text-xs text-muted-foreground">{t('push.body')}</p>
      </div>

      {state === 'loading' ? (
        <p className="text-sm text-muted-foreground" aria-busy="true">
          …
        </p>
      ) : state === 'error' ? (
        <Alert variant="warning">{t('push.error')}</Alert>
      ) : state === 'unsupported' ? (
        <Alert variant="info">{t('push.unsupported')}</Alert>
      ) : state === 'not-configured' ? (
        <Alert variant="info">{t('push.notConfigured')}</Alert>
      ) : state === 'denied' ? (
        <Alert variant="warning">{t('push.denied')}</Alert>
      ) : (
        <>
          <div className="flex min-h-11 items-center justify-between gap-4">
            <Label htmlFor="push-toggle" className="font-normal">
              {t('push.toggleLabel')}
            </Label>
            <Switch
              id="push-toggle"
              checked={state === 'subscribed'}
              disabled={!operable || busy}
              onCheckedChange={(checked) => void handleToggle(checked)}
            />
          </div>
          <p className="text-xs text-muted-foreground">
            {state === 'subscribed' ? t('push.on') : t('push.off')}
          </p>
          {state === 'subscribed' ? (
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              disabled={busy}
              onClick={() => void handleTest()}
            >
              {t('push.testButton')}
            </Button>
          ) : null}
        </>
      )}

      {testMessage ? <Alert variant="success">{testMessage}</Alert> : null}
      {error ? <Alert variant="danger">{error}</Alert> : null}
    </div>
  );
}
