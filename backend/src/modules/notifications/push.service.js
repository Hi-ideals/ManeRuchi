import webpush from 'web-push';
import { env } from '../../config/env.js';
import { query } from '../../config/db.js';

export const pushEnabled = Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY);
if (pushEnabled) {
  webpush.setVapidDetails(
    env.VAPID_SUBJECT || 'mailto:admin@example.com',
    env.VAPID_PUBLIC_KEY,
    env.VAPID_PRIVATE_KEY,
  );
}

// The server posts to whatever address a browser hands it, so only real push services are
// accepted. Otherwise anyone could make it call addresses inside the server's own network.
const PUSH_HOSTS = ['.googleapis.com', '.mozilla.com', '.push.apple.com', '.notify.windows.com'];
export function isPushService(endpoint) {
  try {
    const url = new URL(endpoint);
    return url.protocol === 'https:' && !url.port
      && PUSH_HOSTS.some((host) => `.${url.hostname}`.endsWith(host));
  } catch {
    return false;
  }
}

let send = (subscription, payload, options) => webpush.sendNotification(subscription, payload, options);
/** For tests: replaces the real sender, and returns a function that puts it back. */
export function setPushSender(sender) {
  const real = send;
  send = sender;
  return () => { send = real; };
}

/** Saves this device for the user. A device someone else used before now belongs to this user. */
export async function saveSubscription(userId, { endpoint, keys }) {
  await query(
    `INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth) VALUES ($1, $2, $3, $4)
     ON CONFLICT (endpoint) DO UPDATE
       SET user_id = EXCLUDED.user_id, p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth, last_seen_at = now()`,
    [userId, endpoint, keys.p256dh, keys.auth],
  );
}

export const removeSubscription = (userId, endpoint) =>
  query('DELETE FROM push_subscriptions WHERE user_id = $1 AND endpoint = $2', [userId, endpoint]);

/** Whether the server holds this device for this user, so the switch shows the truth. */
export async function hasSubscription(userId, endpoint) {
  const { rowCount } = await query(
    'SELECT 1 FROM push_subscriptions WHERE user_id = $1 AND endpoint = $2',
    [userId, endpoint],
  );
  return rowCount > 0;
}

/** Sends one alert to one device. True when the push service took it. */
async function sendTo(device, payload) {
  const subscription = { endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth } };
  try {
    await send(subscription, JSON.stringify(payload), { TTL: 86_400, urgency: 'high' });
    return true;
  } catch (error) {
    // 404 or 410: the person turned alerts off or removed the app.
    if (error.statusCode === 404 || error.statusCode === 410) {
      await query('DELETE FROM push_subscriptions WHERE id = $1', [device.id]);
    } else {
      console.error('Phone notification failed:', error.statusCode ?? error.message);
    }
    return false;
  }
}

const DEVICES = 'SELECT id, user_id, endpoint, p256dh, auth FROM push_subscriptions';

/**
 * Sends stored notifications to the phones of the people they are for. Called after the
 * transaction commits; a failure only means no phone alert, the bell still has it.
 */
export async function pushNotifications(rows) {
  if (!pushEnabled || !rows.length) return;
  const { rows: devices } = await query(`${DEVICES} WHERE user_id = ANY($1::uuid[])`, [
    [...new Set(rows.map((row) => row.user_id))],
  ]);
  const sends = [];
  for (const row of rows) {
    const payload = {
      title: row.title,
      body: row.body,
      url: `/notification/${row.id}`,
      // Later news about the same order replaces the earlier alert instead of piling up.
      tag: row.order_id ? `order-${row.order_id}` : row.id,
    };
    for (const device of devices.filter((d) => d.user_id === row.user_id)) sends.push(sendTo(device, payload));
  }
  await Promise.all(sends);
}

/** A test alert to this one device of the user's, so they can see that alerts reach it. */
export async function sendTestAlert(userId, endpoint) {
  const { rows } = await query(`${DEVICES} WHERE user_id = $1 AND endpoint = $2`, [userId, endpoint]);
  if (!rows[0]) return false;
  return sendTo(rows[0], {
    title: 'Test alert ✅',
    body: 'Alerts from Mane Ruchi reach this device.',
    url: '/notifications',
    tag: 'test-alert',
  });
}
