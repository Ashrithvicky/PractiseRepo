import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'node:net';
import https from 'node:https';
import { createAppTestDatabase } from './postgres-test-helpers.mjs';

const serverFile = fileURLToPath(new URL('../server/postgres/index.ts', import.meta.url));
const secret = 'test-only-secret-not-for-production-use';

test('local server rejects incomplete TLS configuration and production mode', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'staydesk-tls-config-'));
  try {
    for (const extra of [{ STAYDESK_TLS_KEY_FILE: 'missing.key' }, { NODE_ENV: 'production' }]) {
      const result = spawnSync(process.execPath, ['--experimental-strip-types', serverFile], {
        cwd: dir,
        env: { ...process.env, NODE_ENV: 'development', JWT_SECRET: secret, ...extra },
        encoding: 'utf8',
        timeout: 10000,
      });
      assert.equal(result.error, undefined);
      assert.notEqual(result.status, 0);
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('local HTTPS serves authenticated requests with a trusted test certificate',
  { skip: !process.env.STAYDESK_TEST_OPENSSL || !process.env.STAYDESK_TEST_DATABASE_URL }, async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'staydesk-tls-'));
    const database = await createAppTestDatabase();
    let server;
    try {
      const key = path.join(dir, 'key.pem');
      const certificate = path.join(dir, 'certificate.pem');
      const generated = spawnSync(process.env.STAYDESK_TEST_OPENSSL, [
        'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', certificate,
        '-days', '1', '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost',
      ], { encoding: 'utf8', timeout: 30000 });
      assert.equal(generated.status, 0, generated.stderr);
      const listener = createServer();
      await new Promise((resolve) => listener.listen(0, '127.0.0.1', resolve));
      const port = listener.address().port;
      await new Promise((resolve, reject) => listener.close((error) => error ? reject(error) : resolve()));
      server = spawn(process.execPath, ['--experimental-strip-types', serverFile], {
        cwd: dir,
        env: {
          ...process.env, NODE_ENV: 'development', PORT: String(port), JWT_SECRET: secret,
          DATABASE_URL: database.databaseUrl, STAYDESK_APP_SCHEMA: database.schema, STAYDESK_DEMO_SEED: 'false',
          STAYDESK_TLS_KEY_FILE: key, STAYDESK_TLS_CERT_FILE: certificate,
        },
        stdio: 'ignore',
      });
      const ca = await readFile(certificate);
      const request = (route, options = {}) => new Promise((resolve, reject) => {
        const req = https.request({
          hostname: '127.0.0.1', port, path: `/api${route}`, servername: 'localhost',
          ca, ...options,
        }, (res) => {
          let body = '';
          res.setEncoding('utf8');
          res.on('data', (chunk) => { body += chunk; });
          res.on('end', () => resolve({ status: res.statusCode, body }));
        });
        req.on('error', reject);
        if (options.body) req.write(options.body);
        req.end();
      });
      let ready = false;
      for (let attempt = 0; attempt < 100; attempt++) {
        try {
          ready = (await request('/health')).status === 200;
          if (ready) break;
        } catch {
          await new Promise((resolve) => setTimeout(resolve, 100));
        }
      }
      assert.ok(ready, 'HTTPS server did not start');
      const body = JSON.stringify({ email: 'owner@staydesk.in', password: 'Owner@123' });
      const login = await request('/auth/sign-in', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body,
      });
      assert.equal(login.status, 200);
      const token = JSON.parse(login.body).token;
      assert.equal((await request('/auth/me', { headers: { Authorization: `Bearer ${token}` } })).status, 200);
    } finally {
      if (server && server.exitCode === null && server.signalCode === null) {
        server.kill();
        await new Promise((resolve) => server.once('exit', resolve));
      }
      await rm(dir, { recursive: true, force: true });
      await database.close();
    }
  });
