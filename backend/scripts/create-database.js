import pg from 'pg';
import { connection, pool } from '../src/config/db.js';

const names = [connection.database, process.env.TEST_DB_NAME].filter(Boolean);
const client = new pg.Client({ ...connection, database: 'postgres' });

try {
  await client.connect();
  for (const name of names) {
    const { rowCount } = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [name]);
    if (rowCount) {
      console.log(`Database "${name}" already exists.`);
    } else {
      await client.query(`CREATE DATABASE ${pg.escapeIdentifier(name)}`);
      console.log(`Created database "${name}".`);
    }
  }
} finally {
  await client.end();
  await pool.end();
}
