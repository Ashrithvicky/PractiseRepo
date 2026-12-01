import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAppTestDatabase } from './postgres-test-helpers.mjs';
import { createApp } from '../server/postgres/app.ts';
import { createPostgresPersistence } from '../server/postgres/persistence.ts';

test('super administrators cannot read or modify another organization', { skip: !process.env.STAYDESK_TEST_DATABASE_URL }, async () => {
  const db = await createAppTestDatabase();
  let server;
  try {
    const otherSuper = (await db.pool.query(`INSERT INTO users (name, email, password_hash, role, created_at)
      SELECT 'Other super admin', 'other-super@example.invalid', password_hash, 'superadmin', created_at
      FROM users WHERE email = 'superadmin@staydesk.in' RETURNING id`)).rows[0].id;
    const otherOwner = (await db.pool.query(`INSERT INTO users (name, email, password_hash, role, created_at)
      SELECT 'Other admin', 'other-admin@example.invalid', password_hash, 'owner', created_at
      FROM users WHERE email = 'owner@staydesk.in' RETURNING id`)).rows[0].id;
    const org = (await db.pool.query("INSERT INTO organizations (name) VALUES ('Other PG') RETURNING id")).rows[0].id;
    await db.pool.query('INSERT INTO organization_memberships (organization_id, user_id) VALUES ($1, $2), ($1, $3)', [org, otherSuper, otherOwner]);
    const otherProperty = (await db.pool.query(`INSERT INTO properties (name, owner_id, created_at, organization_id)
      VALUES ('Other property', $1, '2026-01-01', $2) RETURNING id`, [otherOwner, org])).rows[0].id;
    const room = (await db.pool.query(`INSERT INTO rooms (property_id, room_number, capacity, created_at)
      VALUES ($1, '101', 1, '2026-01-01') RETURNING id`, [otherProperty])).rows[0].id;
    const bed = (await db.pool.query(`INSERT INTO beds (room_id, bed_number) VALUES ($1, 'A') RETURNING id`, [room])).rows[0].id;
    const resident = (await db.pool.query(`INSERT INTO tenants (property_id, room_id, bed_id, name, phone, rent, joined_date, created_at)
      VALUES ($1, $2, $3, 'Other resident', '0000000000', 1000, '2026-01-01', '2026-01-01') RETURNING id`,
    [otherProperty, room, bed])).rows[0].id;
    const receipt = (await db.pool.query(`INSERT INTO payments (property_id, tenant_id, period, amount, date, method, ref, receipt_no, created_at)
      VALUES ($1, $2, '2026-01', 1000, '2026-01-01', 'Cash', 'synthetic', 'OTHER-RECEIPT', '2026-01-01') RETURNING id`,
    [otherProperty, resident])).rows[0].id;
    await assert.rejects(db.pool.query('UPDATE organization_memberships SET organization_id = $1 WHERE user_id = $2',
      [(await db.pool.query("SELECT id FROM organizations WHERE name = 'Demo PG'")).rows[0].id, otherOwner]), { code: '23503' });
    await db.pool.query(`INSERT INTO audit_logs (user_id, action, details, ip, created_at)
      VALUES ($1, 'OTHER_ORG_EVENT', 'private', '', '2099-01-01')`, [otherOwner]);

    server = createApp('test-only-secret-not-for-production-use', createPostgresPersistence(db.pool)).listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    const base = `http://127.0.0.1:${server.address().port}/api`;
    const login = await fetch(`${base}/auth/sign-in`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'superadmin@staydesk.in', password: 'SuperAdmin@123' }) });
    assert.equal(login.status, 200);
    const { token } = await login.json();
    const request = (path, options = {}) => fetch(base + path, { ...options,
      headers: { Authorization: `Bearer ${token}`, ...(options.headers || {}) } });
    const ownProperties = await (await request('/properties')).json();
    assert.equal(ownProperties.length, 2);
    assert.ok(!ownProperties.some((p) => p.id === otherProperty));
    assert.equal((await request(`/properties/${ownProperties[0].id}/rooms`)).status, 200);
    assert.ok(!(await (await request('/auth/me')).json()).properties.some((p) => p.id === otherProperty));
    for (const suffix of ['rooms', 'tenants', 'payments', 'expenses', 'complaints', 'notices', 'reports/summary']) {
      assert.equal((await request(`/properties/${otherProperty}/${suffix}`)).status, 403, suffix);
    }
    assert.equal((await request(`/backup/export?propertyId=${otherProperty}`)).status, 403);
    assert.ok(!(await (await request('/backup/export')).json()).properties.some((p) => p.id === otherProperty));
    assert.equal((await request(`/payments/${receipt}/receipt`)).status, 404);
    assert.ok(!(await (await request('/superadmin/audit')).json()).some((a) => a.action === 'OTHER_ORG_EVENT'));
    const stats = await (await request('/superadmin/stats')).json();
    assert.equal(stats.totalProperties, 2);
    assert.equal(stats.totalOwners, 1);
    assert.equal((await request('/properties', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Cross-organization', ownerId: otherOwner }) })).status, 403);
    assert.equal((await request(`/properties/${otherProperty}/rooms`, { method: 'POST',
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
        roomNumber: '101', floor: 1, capacity: 1, rentPerBed: 1000, roomType: 'AC', hasBathroom: true,
      }) })).status, 403);
    const otherLogin = await fetch(`${base}/auth/sign-in`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'other-super@example.invalid', password: 'SuperAdmin@123' }) });
    const otherToken = (await otherLogin.json()).token;
    const otherHeaders = { Authorization: `Bearer ${otherToken}` };
    const otherProperties = await (await fetch(`${base}/properties`, { headers: otherHeaders })).json();
    assert.deepEqual(otherProperties.map((p) => p.id), [otherProperty]);
    assert.equal((await fetch(`${base}/properties/${ownProperties[0].id}/tenants`, { headers: otherHeaders })).status, 403);
    await db.pool.query("DELETE FROM organization_memberships WHERE user_id = (SELECT id FROM users WHERE email = 'superadmin@staydesk.in')");
    assert.deepEqual(await (await request('/properties')).json(), []);
    assert.equal((await request(`/properties/${ownProperties[0].id}/rooms`)).status, 403);
    assert.equal((await request('/properties', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'No organization' }) })).status, 403);
  } finally {
    if (server) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    await db.close();
  }
});
