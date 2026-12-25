import { useCallback, useEffect, useState } from 'react';
import { api } from './client.js';

/*
 * Phone notifications (web push). The browser gives a private address for this device; the
 * server keeps it for whoever is signed in and sends each notification there too.
 */

const isSupported = () =>
  'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent);
const isInstalled = () =>
  window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

// Never resolves where no service worker runs, so it gives up after a while.
function serviceWorker() {
  return Promise.race([
    navigator.serviceWorker.ready,
    new Promise((resolve) => { setTimeout(() => resolve(null), 8000); }),
  ]);
}

async function currentSubscription() {
  if (!isSupported()) return null;
  // Answers at once, even where no service worker was ever set up.
  const registration = await navigator.serviceWorker.getRegistration();
  return registration ? registration.pushManager.getSubscription() : null;
}

function toKey(base64) {
  const padded = (base64 + '='.repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(padded), (char) => char.charCodeAt(0));
}

const sameBytes = (a, b) => a.length === b.length && a.every((byte, i) => byte === b[i]);

/** Subscribes this device and hands it to the server. Asks for permission only if needed. */
async function subscribe() {
  const { enabled, publicKey } = await api('/notifications/push');
  if (!enabled) throw new Error('Phone notifications are not set up on the server yet.');
  const registration = await serviceWorker();
  if (!registration) throw new Error('Phone notifications do not work in this browser.');
  let subscription = await registration.pushManager.getSubscription();
  // A subscription made with an older server key cannot be used any more.
  const oldKey = subscription?.options?.applicationServerKey;
  if (oldKey && !sameBytes(new Uint8Array(oldKey), toKey(publicKey))) {
    await subscription.unsubscribe();
    subscription = null;
  }
  subscription ??= await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: toKey(publicKey),
  });
  const { endpoint, keys } = subscription.toJSON();
  await api('/notifications/push', { method: 'PUT', body: { endpoint, keys } });
}

/** Called on logout: stops alerts for the person leaving. The device keeps its permission. */
export async function forgetPushDevice() {
  const subscription = await currentSubscription().catch(() => null);
  if (!subscription) return;
  await api('/notifications/push', { method: 'DELETE', body: { endpoint: subscription.endpoint } }).catch(() => {});
}

/** Called when the session ends without a logout: the browser forgets the address itself. */
export async function dropPushDevice() {
  const subscription = await currentSubscription().catch(() => null);
  await subscription?.unsubscribe().catch(() => {});
}

/**
 * Where permission was given before, quietly links this device to whoever signs in, so a
 * new login or a new server key keeps alerts working without asking again.
 */
export function usePushSync(userId) {
  useEffect(() => {
    if (!userId || !isSupported() || Notification.permission !== 'granted') return;
    subscribe().catch(() => {});
  }, [userId]);
}

/**
 * `state` is 'unsupported', 'install' (iPhone: add to home screen first), 'blocked'
 * (permission refused in the browser), 'off', 'on', or null while checking.
 */
export function usePush() {
  const [state, setState] = useState(null);
  const [busy, setBusy] = useState(false);

  const check = useCallback(async () => {
    if (!isSupported()) return setState(isIos() && !isInstalled() ? 'install' : 'unsupported');
    if (Notification.permission === 'denied') return setState('blocked');
    const subscription = await currentSubscription();
    if (!subscription || Notification.permission !== 'granted') return setState('off');
    const { active } = await api('/notifications/push/check', {
      method: 'POST',
      body: { endpoint: subscription.endpoint },
    });
    return setState(active ? 'on' : 'off');
  }, []);

  useEffect(() => { check().catch(() => setState('off')); }, [check]);

  const run = (work) => async () => {
    setBusy(true);
    try {
      await work();
    } finally {
      setBusy(false);
      await check().catch(() => {});
    }
  };

  return {
    state,
    busy,
    turnOn: run(async () => {
      const permission = await Notification.requestPermission();
      if (permission === 'denied') throw new Error('Notifications are blocked for this site. Allow them in the browser settings first.');
      if (permission !== 'granted') throw new Error('Tap “Allow” when the browser asks, to turn on alerts.');
      await subscribe();
    }),
    /** Sends a test alert to this device. */
    async sendTest() {
      const subscription = await currentSubscription();
      if (!subscription) throw new Error('Turn on alerts first.');
      const { sent } = await api('/notifications/push/test', { method: 'POST', body: { endpoint: subscription.endpoint } });
      if (!sent) throw new Error('The alert could not be sent. Turn alerts off and on again.');
    },
    turnOff: run(async () => {
      const subscription = await currentSubscription();
      if (!subscription) return;
      await api('/notifications/push', { method: 'DELETE', body: { endpoint: subscription.endpoint } });
      await subscription.unsubscribe();
    }),
  };
}
