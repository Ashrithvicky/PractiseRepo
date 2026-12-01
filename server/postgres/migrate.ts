import { readFile } from 'node:fs/promises';
import type pg from 'pg';

const migrations = [
  new URL('./migrations/001_application.sql', import.meta.url),
  new URL('./migrations/002_organizations.sql', import.meta.url),
];

export async function migrateApp(pool: pg.Pool): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended(current_schema(), 734122002))");
    await client.query('CREATE TABLE IF NOT EXISTS staydesk_app_migrations (version integer PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())');
    for (const [index, migration] of migrations.entries()) {
      const version = index + 1;
      const existing = await client.query('SELECT version FROM staydesk_app_migrations WHERE version = $1', [version]);
      if (existing.rowCount === 0) {
        await client.query(await readFile(migration, 'utf8'));
        await client.query('INSERT INTO staydesk_app_migrations (version) VALUES ($1)', [version]);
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
