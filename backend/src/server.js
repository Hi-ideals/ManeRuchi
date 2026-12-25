import { createServer } from 'node:http';
import { createApp } from './app.js';
import { pool, query } from './config/db.js';
import { env } from './config/env.js';
import { deleteExpiredSessions } from './modules/auth/auth.service.js';
import { processDueEmails } from './modules/email/mailer.js';
import { expireUnpaidOrders } from './modules/orders/orders.service.js';
import { processDueRefunds } from './modules/payments/refunds.service.js';
import { startRealtime, stopRealtime } from './realtime.js';
import { repeat } from './utils/repeat.js';

// Fail at startup, not on the first request, if the database is unreachable.
await query('SELECT 1');

const server = createServer(createApp());
startRealtime(server);
server.listen(env.PORT, env.HOST, () => console.log(`API listening on port ${env.PORT}`));

const stopJobs = [
  repeat('Expiring unpaid orders', 30_000, expireUnpaidOrders),
  repeat('Processing refunds', 60_000, processDueRefunds),
  repeat('Sending emails that failed before', 60_000, processDueEmails),
  repeat('Deleting expired sessions', 6 * 3_600_000, deleteExpiredSessions),
];

async function shutdown() {
  setTimeout(() => process.exit(1), 10_000).unref();
  // Also stops the HTTP server, after the requests in progress have finished.
  await stopRealtime();
  await Promise.all(stopJobs.map((stop) => stop()));
  await pool.end();
  process.exit(0);
}
process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
