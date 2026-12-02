import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import net from 'node:net';
import tls from 'node:tls';
import pg from 'pg';
import { fileURLToPath } from 'node:url';
import { managedPostgresConfig } from '../server/postgres/managedPostgres.ts';

const valid = 'postgresql://demo:password@ep-example.us-east-1.aws.neon.tech:5432/staydesk_demo?sslmode=require&channel_binding=require';

test('managed demo enforces trusted PostgreSQL TLS and strips URL SSL overrides', () => {
  const config = managedPostgresConfig(valid);
  assert.deepEqual(config.ssl, { rejectUnauthorized: true });
  assert.equal(config.enableChannelBinding, true);
  assert.equal(new URL(config.connectionString).search, '');
  assert.equal(config.options, '-c search_path=staydesk_app_dev');
});

test('managed demo rejects untrusted or ambiguous database configuration', () => {
  for (const url of [
    'postgresql://demo:password@evil.example/staydesk_demo?sslmode=require',
    'postgresql://demo:password@neon.tech.evil.example/staydesk_demo?sslmode=require',
    'postgresql://demo:password@ep-example.us-east-1.aws.neon.tech/other?sslmode=require',
    'postgresql://demo:password@ep-example.us-east-1.aws.neon.tech/staydesk_demo?sslmode=disable',
    'postgresql://demo:password@ep-example.us-east-1.aws.neon.tech/staydesk_demo?sslmode=require&host=evil.example',
    'postgresql://demo@ep-example.us-east-1.aws.neon.tech/staydesk_demo?sslmode=require',
    'postgresql://demo:password@ep-example.us-east-1.aws.neon.tech/staydesk_demo?sslmode=require&sslmode=disable',
    'https://demo:password@ep-example.us-east-1.aws.neon.tech/staydesk_demo?sslmode=require',
    'invalid',
  ]) assert.throws(() => managedPostgresConfig(url), /managed PostgreSQL/i);
});

test('managed demo requires explicit mode and a secret file without conflicting settings', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'staydesk-managed-config-'));
  try {
    const secretFile = path.join(dir, 'database-url');
    await writeFile(secretFile, valid);
    const server = fileURLToPath(new URL('../server/postgres/index.ts', import.meta.url));
    const env = {
      ...process.env, NODE_ENV: 'development', JWT_SECRET: 'test-secret-with-at-least-thirty-two-characters',
      JWT_SECRET_FILE: '', STAYDESK_MANAGED_DEMO: 'true', STAYDESK_CONTAINER_DEMO: '',
      DATABASE_URL: '', DATABASE_URL_FILE: secretFile, STAYDESK_APP_SCHEMA: '', STAYDESK_TLS_KEY_FILE: '',
      STAYDESK_TLS_CERT_FILE: '',
    };
    for (const [extra, expected] of [
      [{ DATABASE_URL: valid }, /DATABASE_URL_FILE and forbids DATABASE_URL/],
      [{ DATABASE_URL_FILE: '' }, /DATABASE_URL_FILE and forbids DATABASE_URL/],
      [{ STAYDESK_CONTAINER_DEMO: 'true' }, /Choose only one/],
      [{ STAYDESK_APP_SCHEMA: 'staydesk_app_test_0123456789abcdef0123456789abcdef' }, /dedicated demo schema/],
      [{ NODE_ENV: 'production' }, /cannot run in production/],
    ]) {
      const result = spawnSync(process.execPath, ['--experimental-strip-types', server], {
        env: { ...env, ...extra }, encoding: 'utf8', timeout: 10000,
      });

      assert.equal(result.status, 1);
      assert.match(result.stderr, expected);
      assert.ok(!result.stderr.includes('password'));
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('managed PostgreSQL rejects untrusted certificates and hostname mismatches',
  { skip: !process.env.STAYDESK_TEST_OPENSSL }, async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'staydesk-managed-tls-'));
    let server;
    try {
      const key = path.join(dir, 'key.pem');
      const cert = path.join(dir, 'cert.pem');
      const generated = spawnSync(process.env.STAYDESK_TEST_OPENSSL, [
        'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', cert,
        '-days', '1', '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost',
      ], { encoding: 'utf8', timeout: 30000 });
      assert.equal(generated.status, 0, generated.stderr);
      const certificate = await readFile(cert);
      const context = tls.createSecureContext({ key: await readFile(key), cert: certificate });
      server = net.createServer((socket) => {
        socket.once('data', () => {
          socket.write('S');
          const secure = new tls.TLSSocket(socket, { isServer: true, secureContext: context });
          secure.on('error', () => {});
          secure.once('data', () => {
            secure.write(Buffer.from([82, 0, 0, 0, 8, 0, 0, 0, 0, 90, 0, 0, 0, 5, 73]));
          });
        });
      });
      await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
      const { connectionString, ...config } = managedPostgresConfig(valid);
      const connect = (ssl) => {
        const client = new pg.Client({
          ...config, host: '127.0.0.1', port: server.address().port, user: 'demo', password: 'test',
          database: 'staydesk_demo', ssl: { ...config.ssl, ...ssl },
        });
        return client.connect().finally(() => client.end());
      };
      await assert.rejects(connect({ servername: 'localhost' }), /self-signed certificate/i);
      await assert.rejects(connect({ servername: 'wrong.example', ca: certificate }), /hostname.*does not match/i);
      await assert.doesNotReject(connect({ servername: 'localhost', ca: certificate }));
    } finally {
      if (server) await new Promise((resolve) => server.close(resolve));
      await rm(dir, { recursive: true, force: true });
    }
  });
