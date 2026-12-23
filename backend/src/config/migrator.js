import { readdir, readFile } from 'node:fs/promises';
import { withTransaction } from './db.js';

const migrationsDir = new URL('../../migrations/', import.meta.url);
const LOCK_ID = 727001;

/** Applies every new migration in one transaction and returns their names. */
export async function runMigrations() {
  const files = (await readdir(migrationsDir)).filter((name) => name.endsWith('.sql')).sort();

  return withTransaction(async (client) => {
    // Stops two processes from migrating at the same time.
    await client.query('SELECT pg_advisory_xact_lock($1)', [LOCK_ID]);
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        name TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )`);
    const { rows } = await client.query('SELECT name FROM schema_migrations');
    const done = new Set(rows.map((row) => row.name));
    const pending = files.filter((name) => !done.has(name));

    for (const name of pending) {
      await client.query(await readFile(new URL(name, migrationsDir), 'utf8'));
      await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [name]);
    }
    return pending;
  });
}
