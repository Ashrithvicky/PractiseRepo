import pg from 'pg';
import { managedPostgresConfigFromEnv } from './managedPostgres.ts';
import { migrateApp } from './migrate.ts';
import { seedDemoData } from './seed.ts';

async function main(): Promise<void> {
  const pool = new pg.Pool(managedPostgresConfigFromEnv());
  try {
    await pool.query('CREATE SCHEMA staydesk_app_dev');
    await migrateApp(pool);
    await seedDemoData(pool);
    console.log('Initialized the managed demo schema with synthetic data.');
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  console.error('Unable to initialize the managed demo schema:', error instanceof Error ? error.message : 'Unexpected error');
  process.exitCode = 1;
});
