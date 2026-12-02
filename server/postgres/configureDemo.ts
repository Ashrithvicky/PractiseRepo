import bcrypt from 'bcryptjs';
import pg from 'pg';
import { createDevelopmentPool } from '../../server-next/database.ts';
import { assignExistingDemoOrganization } from './demoOrganization.ts';
import { migrateApp } from './migrate.ts';
import { managedPostgresConfigFromEnv } from './managedPostgres.ts';
import { validateContainerDemoUrl } from './containerConfig.ts';

async function main(): Promise<void> {
  if (process.env.NODE_ENV === 'production') throw new Error('Demo configuration is disabled in production.');
  let pool: pg.Pool;
  if (process.env.STAYDESK_MANAGED_DEMO === 'true' && process.env.STAYDESK_CONTAINER_DEMO === 'true') {
    throw new Error('Choose only one container demo database mode.');
  }
  if (process.env.STAYDESK_MANAGED_DEMO === 'true') {
    if (process.argv[2] !== 'create-owner') throw new Error('Managed demo supports only create-owner.');
    pool = new pg.Pool(managedPostgresConfigFromEnv());
  } else if (process.env.STAYDESK_CONTAINER_DEMO === 'true') {
    if (process.argv[2] !== 'create-owner') throw new Error('Container demo supports only create-owner.');
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error('DATABASE_URL is required.');
    validateContainerDemoUrl(url);
    if (!process.env.PGPASSFILE) throw new Error('PGPASSFILE is required for the container demo.');
    pool = new pg.Pool({ connectionString: url, options: '-c search_path=staydesk_app_dev' });
  } else {
    const url = process.env.DATABASE_URL;
    const validation = createDevelopmentPool(url);
    await validation.end();
    if (!url || new URL(url).pathname !== '/staydesk_dev') throw new Error('The dedicated staydesk_dev database is required.');
    pool = new pg.Pool({ connectionString: url, options: '-c search_path=staydesk_app_dev' });
  }
  try {
    const schema = await pool.query<{ present: boolean }>("SELECT to_regnamespace('staydesk_app_dev') IS NOT NULL AS present");
    if (!schema.rows[0].present) throw new Error('The staydesk_app_dev schema must be initialized first.');
    await migrateApp(pool);
    if (process.argv[2] === 'assign-organization') {
      await assignExistingDemoOrganization(pool);
      console.log('Demo accounts and their existing properties are assigned to a demo organization.');
    } else if (process.argv[2] === 'create-owner') {
      const email = process.env.STAYDESK_OWNER_EMAIL?.trim();
      const password = process.env.STAYDESK_OWNER_PASSWORD;
      if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
          !password || Array.from(password).length < 12 || Buffer.byteLength(password, 'utf8') > 72) {
        throw new Error('Set a valid STAYDESK_OWNER_EMAIL and password of at least 12 characters and at most 72 UTF-8 bytes.');
      }
      const hash = await bcrypt.hash(password, 10);
      await pool.query(`INSERT INTO users (name, email, password_hash, role, created_at)
        VALUES ('Development product owner', $1, $2, 'platformowner', $3)`, [email, hash, new Date().toISOString()]);
      console.log('Development product-owner account created.');
    } else {
      throw new Error('Choose assign-organization or create-owner.');
    }
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  console.error('Unable to configure the development demo:', error instanceof Error ? error.message : 'Unexpected error');
  process.exitCode = 1;
});
