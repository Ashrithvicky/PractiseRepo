import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { migrateApp } from '../server/postgres/migrate.ts';
import { seedDemoData } from '../server/postgres/seed.ts';

export async function createAppTestDatabase() {
  const databaseUrl = process.env.STAYDESK_TEST_DATABASE_URL;
  if (!databaseUrl) throw new Error('STAYDESK_TEST_DATABASE_URL is required.');
  const schema = `staydesk_app_test_${randomUUID().replaceAll('-', '')}`;
  const control = new pg.Pool({ connectionString: databaseUrl, max: 1 });
  let pool;
  let created = false;
  try {
    await control.query(`CREATE SCHEMA "${schema}"`);
    created = true;
    pool = new pg.Pool({ connectionString: databaseUrl, options: `-c search_path=${schema}` });
    await migrateApp(pool);
    await seedDemoData(pool);
    return {
      databaseUrl, schema, pool,
      async close() {
        await pool.end();
        await control.query(`DROP SCHEMA "${schema}" CASCADE`);
        await control.end();
      },
    };
  } catch (error) {
    if (pool) await pool.end();
    if (created) await control.query(`DROP SCHEMA "${schema}" CASCADE`);
    await control.end();
    throw error;
  }
}
