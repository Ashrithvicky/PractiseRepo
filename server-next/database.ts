import { readFile } from 'node:fs/promises';
import pg from 'pg';

const migrations = [
  new URL('./migrations/001_initial.sql', import.meta.url),
  new URL('./migrations/002_rooms.sql', import.meta.url),
  new URL('./migrations/003_notices.sql', import.meta.url),
  new URL('./migrations/004_expenses.sql', import.meta.url),
  new URL('./migrations/005_expense_audit.sql', import.meta.url),
  new URL('./migrations/006_resident_workflows.sql', import.meta.url),
];

export const latestMigrationVersion = migrations.length;

export function createDevelopmentPool(connectionString: string | undefined): pg.Pool {
  if (!connectionString) throw new Error('DATABASE_URL is required.');
  let url: URL;
  try {
    url = new URL(connectionString);
  } catch {
    throw new Error('DATABASE_URL must be a PostgreSQL URL.');
  }
  if (!['postgres:', 'postgresql:'].includes(url.protocol) ||
      !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
      url.search !== '') {
    throw new Error('Only local PostgreSQL is supported by this development backend.');
  }
  return new pg.Pool({ connectionString, max: 10, connectionTimeoutMillis: 5000 });
}

export async function migrate(pool: pg.Pool): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock($1)', [734122001]);
    await client.query('CREATE TABLE IF NOT EXISTS staydesk_schema_migrations (version integer PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())');
    for (const [index, migration] of migrations.entries()) {
      const version = index + 1;
      const existing = await client.query('SELECT version FROM staydesk_schema_migrations WHERE version = $1', [version]);
      if (existing.rowCount === 0) {
        await client.query(await readFile(migration, 'utf8'));
        await client.query('INSERT INTO staydesk_schema_migrations (version) VALUES ($1)', [version]);
      }
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
