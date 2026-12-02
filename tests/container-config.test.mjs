import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateContainerDemoUrl } from '../server/postgres/containerConfig.ts';

test('container demo connects only to its dedicated internal database', () => {
  assert.doesNotThrow(() => validateContainerDemoUrl('postgresql://staydesk_app@db:5432/staydesk_dev'));
  for (const url of [
    'https://staydesk_app@db:5432/staydesk_dev',
    'postgresql://staydesk_dev@remote:5432/staydesk_dev',
    'postgresql://staydesk_app@db:5432/other',
    'postgresql://staydesk_app@db:5432/staydesk_dev?host=remote',
    'postgresql://staydesk_app:secret@db:5432/staydesk_dev',
    'postgresql://staydesk_dev@db:5432/staydesk_dev',
    'not a URL',
  ]) assert.throws(() => validateContainerDemoUrl(url));
});

test('startup reads the JWT secret from a file and rejects conflicting configuration', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'staydesk-secret-test-'));
  try {
    const secretFile = path.join(dir, 'jwt-secret');
    const secret = 'temporary-test-secret-not-for-production-2026';
    await writeFile(secretFile, secret);
    const server = fileURLToPath(new URL('../server/postgres/index.ts', import.meta.url));
    const run = (extra) => spawnSync(process.execPath, ['--experimental-strip-types', server], {
      encoding: 'utf8',
      env: { ...process.env, NODE_ENV: 'development', JWT_SECRET: '', JWT_SECRET_FILE: secretFile,
        STAYDESK_CONTAINER_DEMO: 'true', DATABASE_URL: 'postgresql://staydesk_dev@remote:5432/staydesk_dev',
        PGPASSFILE: 'unused', STAYDESK_TLS_KEY_FILE: '', STAYDESK_TLS_CERT_FILE: '', ...extra },
    });

    const invalidDatabase = run({});
    assert.equal(invalidDatabase.status, 1);
    assert.match(invalidDatabase.stderr, /dedicated internal PostgreSQL service/);
    assert.ok(!invalidDatabase.stderr.includes(secret));
    const conflictingSecret = run({ JWT_SECRET: secret });
    assert.equal(conflictingSecret.status, 1);
    assert.match(conflictingSecret.stderr, /JWT_SECRET or JWT_SECRET_FILE/);
    assert.ok(!conflictingSecret.stderr.includes(secret));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('container owner provisioning rejects external databases and incompatible modes', () => {
  const script = fileURLToPath(new URL('../server/postgres/configureDemo.ts', import.meta.url));
  const env = { ...process.env, NODE_ENV: 'development', STAYDESK_CONTAINER_DEMO: 'true',
    STAYDESK_MANAGED_DEMO: '', DATABASE_URL: 'postgresql://staydesk_dev@remote:5432/staydesk_dev', PGPASSFILE: 'unused' };
  for (const [extra, expected] of [
    [{}, /dedicated internal PostgreSQL service/],
    [{ STAYDESK_MANAGED_DEMO: 'true' }, /Choose only one/],
  ]) {
    const result = spawnSync(process.execPath, ['--experimental-strip-types', script, 'create-owner'], {
      env: { ...env, ...extra }, encoding: 'utf8', timeout: 10000,
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, expected);
  }
});
