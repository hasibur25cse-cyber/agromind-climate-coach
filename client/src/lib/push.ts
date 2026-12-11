import { api } from '@/api/endpoints';

/**
 * Web Push opt-in on this device.
 *
 * Honest states, in the order they can occur:
 * - 'unsupported': this browser has no service worker / PushManager
 *   (e.g. iPhone Safari tab — push there needs the installed PWA).
 * - 'not-configured': the server has no VAPID keys yet, so push cannot
 *   work no matter what the browser does.
 * - 'denied': the user blocked notifications in the browser.
 * - 'subscribed': this device will receive pushes.
 * - 'unsubscribed': supported and configured, just not turned on here.
 */
export type PushState =
  | 'unsupported'
  | 'not-configured'
  | 'denied'
  | 'subscribed'
  | 'unsubscribed';

export function isPushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

/** VAPID public keys arrive base64url-encoded; PushManager wants bytes. */
export function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = window.atob(base64);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) {
    output[i] = raw.charCodeAt(i);
  }
  return output;
}

async function registration(): Promise<ServiceWorkerRegistration> {
  // Registered in main.tsx for production; ready resolves once active.
  return navigator.serviceWorker.ready;
}

export async function getPushState(): Promise<PushState> {
  if (!isPushSupported()) return 'unsupported';
  const { configured } = await api.push.publicKey();
  if (!configured) return 'not-configured';
  if (Notification.permission === 'denied') return 'denied';
  const reg = await registration();
  const subscription = await reg.pushManager.getSubscription();
  return subscription ? 'subscribed' : 'unsubscribed';
}

/**
 * Turn push on for this device: ask permission, subscribe with the
 * server's VAPID public key, and store the subscription server-side.
 * Returns the resulting state so the UI can show exactly what happened.
 */
export async function subscribeToPush(): Promise<PushState> {
  if (!isPushSupported()) return 'unsupported';
  const { configured, publicKey } = await api.push.publicKey();
  if (!configured || !publicKey) return 'not-configured';

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return 'denied';

  const reg = await registration();
  const subscription =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey) as BufferSource,
    }));

  const json = subscription.toJSON();
  if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
    throw new Error('Push subscription is missing endpoint or keys');
  }
  await api.push.subscribe({
    endpoint: json.endpoint,
    keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
  });
  return 'subscribed';
}

/** Turn push off for this device, both in the browser and on the server. */
export async function unsubscribeFromPush(): Promise<PushState> {
  if (!isPushSupported()) return 'unsupported';
  const reg = await registration();
  const subscription = await reg.pushManager.getSubscription();
  if (subscription) {
    await api.push.unsubscribe(subscription.endpoint).catch(() => undefined);
    await subscription.unsubscribe();
  }
  return 'unsubscribed';
}
