import express from 'express';
import fs from 'node:fs';
import https from 'node:https';
import path from 'node:path';
import pg from 'pg';
import { createDevelopmentPool } from '../../server-next/database.ts';
import { createApp } from './app.ts';
import { createPostgresPersistence } from './persistence.ts';
import { validateContainerDemoUrl } from './containerConfig.ts';
import { managedPostgresConfigFromEnv } from './managedPostgres.ts';
import { migrateApp } from './migrate.ts';
import { seedDemoData } from './seed.ts';

async function main(): Promise<void> {
  if (process.env.NODE_ENV === 'production') throw new Error('The prototype server cannot run in production mode.');
  if (process.env.JWT_SECRET && process.env.JWT_SECRET_FILE) throw new Error('Set JWT_SECRET or JWT_SECRET_FILE, not both.');
  const secret = process.env.JWT_SECRET_FILE
    ? fs.readFileSync(process.env.JWT_SECRET_FILE, 'utf8').trimEnd()
    : process.env.JWT_SECRET;
  if (!secret || secret.length < 32) throw new Error('JWT_SECRET must be set to a random secret of at least 32 characters.');
  const keyFile = process.env.STAYDESK_TLS_KEY_FILE;
  const certFile = process.env.STAYDESK_TLS_CERT_FILE;
  if ((keyFile || certFile) && (!keyFile || !certFile)) {
    throw new Error('Both STAYDESK_TLS_KEY_FILE and STAYDESK_TLS_CERT_FILE are required for HTTPS.');
  }
  const schema = process.env.STAYDESK_APP_SCHEMA || 'staydesk_app_dev';
  if (!/^staydesk_app_(dev|test_[a-f0-9]{32})$/.test(schema)) throw new Error('Invalid application schema.');
  const port = Number(process.env.PORT || 5000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid PORT.');
  const containerDemo = process.env.STAYDESK_CONTAINER_DEMO === 'true';
  const managedDemo = process.env.STAYDESK_MANAGED_DEMO === 'true';
  if (containerDemo && managedDemo) throw new Error('Choose only one container demo database mode.');
  let pool: pg.Pool;
  if (managedDemo) {
    if (schema !== 'staydesk_app_dev') throw new Error('Managed demo requires the dedicated demo schema.');
    pool = new pg.Pool(managedPostgresConfigFromEnv());
  } else {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error('DATABASE_URL is required for PostgreSQL.');
    if (containerDemo) {
      validateContainerDemoUrl(url);
      if (!process.env.PGPASSFILE) throw new Error('PGPASSFILE is required for the container demo.');
    } else {
      const validationPool = createDevelopmentPool(url);
      await validationPool.end();
    }
    pool = new pg.Pool({ connectionString: url, options: `-c search_path=${schema}`, max: 10, connectionTimeoutMillis: 5000 });
  }
  try {
    const schemaExists = await pool.query<{ present: boolean }>('SELECT to_regnamespace($1) IS NOT NULL AS present', [schema]);
    if (!schemaExists.rows[0].present) throw new Error(managedDemo
      ? 'Managed demo schema not initialized; run the managed demo initialization command.'
      : 'PostgreSQL application schema not initialized; run npm run db:app:init.');
    await migrateApp(pool);
    if (process.env.STAYDESK_DEMO_SEED === 'true') {
      const users = await pool.query<{ present: boolean }>('SELECT EXISTS (SELECT 1 FROM users) AS present');
      if (!users.rows[0].present) await seedDemoData(pool);
    }
    const app = createApp(secret, createPostgresPersistence(pool));
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (req, res, next) => {
        if (req.path.startsWith('/api/')) return next();
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
    const host = containerDemo || managedDemo ? '0.0.0.0' : '127.0.0.1';
    const listening = () => console.log(`StayDesk PostgreSQL development server listening on ${host}:${port}`);
    if (keyFile && certFile) {
      https.createServer({ key: fs.readFileSync(keyFile), cert: fs.readFileSync(certFile) }, app)
        .listen(port, host, listening);
    } else {
      app.listen(port, host, listening);
    }
  } catch (error) {
    await pool.end();
    throw error;
  }
}

main().catch((error: unknown) => {
  console.error('Unable to start PostgreSQL application:', error instanceof Error ? error.message : 'Unexpected error');
  process.exitCode = 1;
});
