import pg from 'pg';
import { env } from './env.js';

// Keep DATE columns as 'YYYY-MM-DD'. The default turns them into a time in the server's zone.
pg.types.setTypeParser(pg.types.builtins.DATE, (value) => value);
// Sums and order numbers are BIGINT, which would arrive as text. They stay far below 2^53.
pg.types.setTypeParser(pg.types.builtins.INT8, Number);

export const connection = {
  host: env.DB_HOST,
  port: env.DB_PORT,
  database: env.DB_NAME,
  user: env.DB_USER,
  password: env.DB_PASSWORD,
};

export const pool = new pg.Pool({
  ...connection,
  max: 10,
  connectionTimeoutMillis: 5000,
});

// Without a listener, a dropped idle connection would crash the process.
pool.on('error', (error) => console.error('Idle database connection failed:', error.message));

export const query = (text, params) => pool.query(text, params);

const commitTasks = new WeakMap();

/**
 * Runs `task` once the client's current transaction has committed, and never if it
 * rolls back. Use it to tell the outside world about a change.
 */
export const afterCommit = (client, task) => commitTasks.get(client).push(task);

/** Runs `work(client)` in a transaction: commits on success, rolls back on any error. */
export async function withTransaction(work) {
  const client = await pool.connect();
  const tasks = [];
  commitTasks.set(client, tasks);
  let broken;
  let result;
  try {
    await client.query('BEGIN');
    result = await work(client);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch((rollbackError) => {
      broken = rollbackError;
    });
    throw error;
  } finally {
    client.release(broken);
  }

  for (const task of tasks) {
    try {
      task();
    } catch (error) {
      // The change itself is already saved, so the request must still succeed.
      console.error('After-commit task failed:', error);
    }
  }
  return result;
}
