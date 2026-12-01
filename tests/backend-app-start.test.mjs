import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { migrateApp } from '../server/postgres/migrate.ts';
import { seedDemoData } from '../server/postgres/seed.ts';

const databaseUrl = process.env.STAYDESK_TEST_DATABASE_URL;

test('application process serves PostgreSQL data and preserves it across restarts', { skip: !databaseUrl }, async () => {
  const schema = `staydesk_app_test_${randomUUID().replaceAll('-', '')}`;
  const control = new pg.Pool({ connectionString: databaseUrl, max: 1 });
  let pool;
  let server;
  let created = false;
  try {
    await control.query(`CREATE SCHEMA "${schema}"`);
    created = true;
    pool = new pg.Pool({ connectionString: databaseUrl, options: `-c search_path=${schema}` });
    await migrateApp(pool);
    await seedDemoData(pool);
    const listener = createServer();
    await new Promise((resolve) => listener.listen(0, '127.0.0.1', resolve));
    const port = listener.address().port;
    await new Promise((resolve, reject) => listener.close((error) => error ? reject(error) : resolve()));
    const serverFile = fileURLToPath(new URL('../server/postgres/index.ts', import.meta.url));
    const base = `http://127.0.0.1:${port}/api`;
    const start = async () => {
      server = spawn(process.execPath, ['--experimental-strip-types', serverFile], {
        env: { ...process.env, NODE_ENV: 'development', PORT: String(port), DATABASE_URL: databaseUrl,
          STAYDESK_APP_SCHEMA: schema, JWT_SECRET: 'test-only-secret-not-for-production-use',
          STAYDESK_DEMO_SEED: 'false' }, stdio: 'ignore',
      });
      for (let attempt = 0; attempt < 100; attempt++) {
        try {
          if ((await fetch(`${base}/health`)).ok) return;
        } catch {
          await new Promise((resolve) => setTimeout(resolve, 100));
        }
      }
      assert.fail('PostgreSQL application server did not start');
    };
    const stop = async () => {
      if (server && server.exitCode === null && server.signalCode === null) {
        server.kill();
        await new Promise((resolve) => server.once('exit', resolve));
      }
    };
    await start();
    const signIn = await fetch(`${base}/auth/sign-in`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'owner@staydesk.in', password: 'Owner@123' }),
    });
    assert.equal(signIn.status, 200);
    const { token } = await signIn.json();
    const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
    const createdProperty = await fetch(`${base}/properties`, {
      method: 'POST', headers, body: JSON.stringify({ name: 'Persistent test property' }),
    });
    assert.equal(createdProperty.status, 201);
    const propertyId = (await createdProperty.json()).id;
    await stop();
    await start();
    const properties = await (await fetch(`${base}/properties`, { headers })).json();
    assert.ok(properties.some((property) => property.id === propertyId && property.name === 'Persistent test property'));
    await stop();
  } finally {
    if (server && server.exitCode === null && server.signalCode === null) {
      server.kill();
      await new Promise((resolve) => server.once('exit', resolve));
    }
    if (pool) await pool.end();
    if (created) await control.query(`DROP SCHEMA "${schema}" CASCADE`);
    await control.end();
  }
});
