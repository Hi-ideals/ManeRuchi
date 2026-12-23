import { pool } from '../src/config/db.js';
import { runMigrations } from '../src/config/migrator.js';

try {
  const applied = await runMigrations();
  console.log(applied.length ? `Applied: ${applied.join(', ')}` : 'Database is up to date.');
} finally {
  await pool.end();
}
