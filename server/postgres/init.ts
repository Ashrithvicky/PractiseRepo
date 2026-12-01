import pg from 'pg';
import { createDevelopmentPool } from '../../server-next/database.ts';
import { migrateApp } from './migrate.ts';
import { seedDemoData } from './seed.ts';

async function main(): Promise<void> {
  if (process.env.NODE_ENV === 'production') throw new Error('Development initialization cannot run in production.');
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is required.');
  const control = createDevelopmentPool(url);
  try {
    if (new URL(url).pathname !== '/staydesk_dev') throw new Error('Initialization requires the dedicated staydesk_dev database.');
    await control.query('CREATE SCHEMA staydesk_app_dev');
  } finally {
    await control.end();
  }
  const pool = new pg.Pool({ connectionString: url, options: '-c search_path=staydesk_app_dev' });
  try {
    await migrateApp(pool);
    await seedDemoData(pool);
    console.log('Initialized staydesk_app_dev with synthetic development data.');
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  console.error('Unable to initialize the PostgreSQL application schema:', error instanceof Error ? error.message : 'Unexpected error');
  process.exitCode = 1;
});
