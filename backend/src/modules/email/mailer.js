import nodemailer from 'nodemailer';
import { afterCommit, query } from '../../config/db.js';
import { env, isProduction } from '../../config/env.js';

export const emailEnabled = Boolean(env.SMTP_HOST);
/** The site address for links in emails. */
export const appUrl = () => (env.APP_URL || env.CLIENT_ORIGINS[0]).replace(/\/+$/, '');

let transport;
function smtp() {
  transport ??= nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_SECURE,
    // On 587 the connection must switch to TLS, so passwords and orders never travel in the clear.
    requireTLS: !env.SMTP_SECURE,
    auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASSWORD } : undefined,
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
    socketTimeout: 30_000,
  });
  return transport;
}

let warned = false;
let send = async ({ to, subject, html, text }) => {
  if (!emailEnabled) {
    if (!isProduction) {
      console.log(`\n--- Email not sent, SMTP_HOST is empty ---\nTo: ${to}\nSubject: ${subject}\n\n${text}\n---\n`);
    } else if (!warned) {
      warned = true;
      console.warn('Emails are not sent: SMTP_HOST is not set.');
    }
    return;
  }
  await smtp().sendMail({ from: env.MAIL_FROM, to, subject, html, text });
};

/** For tests: replaces the real sender, and returns a function that puts it back. */
export function setMailSender(sender) {
  const real = send;
  send = sender;
  return () => { send = real; };
}

/** Sends at once and is never stored. For password reset links. Throws if it fails. */
export const sendNow = (message) => send(message);

const MAX_ATTEMPTS = 5;

async function deliver(id) {
  // Claimed by moving the next try forward, so two runs never send the same email twice.
  const { rows } = await query(
    `UPDATE emails SET attempts = attempts + 1,
       next_try_at = now() + make_interval(mins => power(2, attempts + 1)::int)
     WHERE id = $1 AND status = 'QUEUED' AND next_try_at <= now()
     RETURNING id, to_address, subject, html, text, attempts`,
    [id],
  );
  const email = rows[0];
  if (!email) return;
  try {
    await send({ to: email.to_address, subject: email.subject, html: email.html, text: email.text });
    await query("UPDATE emails SET status = 'SENT', sent_at = now(), last_error = NULL WHERE id = $1", [id]);
  } catch (error) {
    const gaveUp = email.attempts >= MAX_ATTEMPTS;
    await query(
      `UPDATE emails SET last_error = $2, status = CASE WHEN $3 THEN 'FAILED' ELSE status END WHERE id = $1`,
      [id, String(error.message).slice(0, 500), gaveUp],
    );
    console.error(`Email to ${email.to_address} failed${gaveUp ? ' for the last time' : ''}:`, error.message);
  }
}

/**
 * Keeps an email and sends it. Given a transaction's client, it waits for the commit. The same
 * kind of email for the same order and person is kept only once.
 */
export async function queueEmail({ userId, kind, orderId = null, to, subject, html, text }, client = null) {
  const db = client ?? { query };
  const { rows } = await db.query(
    `INSERT INTO emails (user_id, kind, order_id, to_address, subject, html, text)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (kind, order_id, user_id) DO NOTHING RETURNING id`,
    [userId, kind, orderId, to, subject, html, text],
  );
  if (!rows[0]) return;
  const go = () => deliver(rows[0].id).catch((error) => console.error('Email failed:', error.message));
  if (client) afterCommit(client, go);
  else await go();
}

/** Tries again the emails that failed before. Run every minute by the server. */
export async function processDueEmails() {
  const { rows } = await query(
    "SELECT id FROM emails WHERE status = 'QUEUED' AND next_try_at <= now() ORDER BY next_try_at LIMIT 50",
  );
  for (const { id } of rows) await deliver(id);
  return rows.length;
}
