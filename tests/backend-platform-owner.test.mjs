import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAppTestDatabase } from './postgres-test-helpers.mjs';
import { createApp } from '../server/postgres/app.ts';
import { createPostgresPersistence } from '../server/postgres/persistence.ts';

test('platform owner sees organization counts without customer details or operational access', { skip: !process.env.STAYDESK_TEST_DATABASE_URL }, async () => {
  const db = await createAppTestDatabase();
  let server;
  try {
    await db.pool.query(`INSERT INTO users (name, email, password_hash, role, created_at)
      SELECT 'Product owner', 'product-owner@example.invalid', password_hash, 'platformowner', created_at
      FROM users WHERE email = 'superadmin@staydesk.in'`);
    server = createApp('test-only-secret-not-for-production-use', createPostgresPersistence(db.pool)).listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    const base = `http://127.0.0.1:${server.address().port}/api`;
    const signIn = async (email, password) => {
      const response = await fetch(`${base}/auth/sign-in`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }) });
      assert.equal(response.status, 200);
      return (await response.json()).token;
    };
    const ownerToken = await signIn('product-owner@example.invalid', 'SuperAdmin@123');
    const superToken = await signIn('superadmin@staydesk.in', 'SuperAdmin@123');
    const headers = (token) => ({ Authorization: `Bearer ${token}` });
    assert.equal((await fetch(`${base}/platform/organizations`, { headers: headers(superToken) })).status, 403);
    const response = await fetch(`${base}/platform/organizations`, { headers: headers(ownerToken) });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    const organizations = await response.json();
    assert.equal(organizations.length, 1);
    assert.equal(organizations[0].name, 'Demo PG');
    assert.deepEqual(organizations[0].superadmins.map((u) => u.name), ['Demo super administrator']);
    assert.deepEqual(organizations[0].admins.map((u) => [u.name, u.clientCount]), [['Demo owner', 2]]);
    assert.equal(JSON.stringify(organizations).includes('arun@staydesk.in'), false);
    assert.equal(JSON.stringify(organizations).includes('Demo resident'), false);
    for (const route of ['/properties', '/superadmin/stats', '/backup/export', '/tenant/me']) {
      assert.equal((await fetch(base + route, { headers: headers(ownerToken) })).status, 403, route);
    }
    assert.equal((await fetch(`${base}/properties`, { method: 'POST',
      headers: { ...headers(ownerToken), 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'No' }) })).status, 403);
  } finally {
    if (server) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    await db.close();
  }
});
