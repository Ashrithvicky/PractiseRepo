import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'node:net';
import jwt from 'jsonwebtoken';
import { createAppTestDatabase } from './postgres-test-helpers.mjs';

test('server refuses to start without a sufficiently long JWT secret', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'staydesk-secret-test-'));
  try {
    const serverFile = fileURLToPath(new URL('../server/postgres/index.ts', import.meta.url));
    const result = spawnSync(process.execPath, ['--experimental-strip-types', serverFile], {
      cwd: dir,
      env: { ...process.env, JWT_SECRET: '' },
      encoding: 'utf8',
      timeout: 10000,
    });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /JWT_SECRET must be set/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('property data, receipts, complaints and exports respect authorization', { skip: !process.env.STAYDESK_TEST_DATABASE_URL }, async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'staydesk-auth-test-'));
  const database = await createAppTestDatabase();
  const listener = createServer();
  await new Promise((resolve) => listener.listen(0, '127.0.0.1', resolve));
  const port = listener.address().port;
  await new Promise((resolve, reject) => listener.close((err) => err ? reject(err) : resolve()));

  const secret = 'test-only-secret-not-for-production-use';
  const serverFile = fileURLToPath(new URL('../server/postgres/index.ts', import.meta.url));
  const server = spawn(process.execPath, ['--experimental-strip-types', serverFile], {
    cwd: dir,
    env: { ...process.env, PORT: String(port), JWT_SECRET: secret, DATABASE_URL: database.databaseUrl,
      STAYDESK_APP_SCHEMA: database.schema, STAYDESK_DEMO_SEED: 'false' },
    stdio: 'ignore',
  });
  const base = `http://127.0.0.1:${port}/api`;
  const request = (route, token, options = {}) => fetch(base + route, {
    ...options,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...options.headers },
  });
  const signIn = async (email, password) => {
    const response = await request('/auth/sign-in', null, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    assert.equal(response.status, 200);
    assert.match(response.headers.get('cache-control') || '', /no-store/);
    return response.json();
  };

  try {
    let ready = false;
    for (let attempt = 0; attempt < 100; attempt++) {
      try {
        ready = (await request('/health')).ok;
        if (ready) break;
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
    }
    assert.ok(ready, 'test server did not start');
    const invalidBody = await request('/auth/sign-in', null, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 123, password: {} }),
    });
    assert.equal(invalidBody.status, 400);
    const owner = await signIn('owner@staydesk.in', 'Owner@123');
    const tenant = await signIn('arun@staydesk.in', 'Tenant@123');
    const superadmin = await signIn('superadmin@staydesk.in', 'SuperAdmin@123');
    const propertyId = tenant.user.propertyIds[0];
    const outsider = jwt.sign({ id: 99999, role: 'owner' }, secret);
    const forgedRole = jwt.sign(
      { id: owner.user.id, role: 'superadmin' }, secret,
      { jwtid: jwt.decode(owner.token).jti, expiresIn: '1h' },
    );
    assert.equal((await request('/superadmin/stats', forgedRole)).status, 403);

    const updateProfile = (token, body) => request('/auth/profile', token, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const tenantProfile = { name: 'Updated Resident', phone: '+91 98765 43210', emergencyPhone: '9876500002' };
    assert.equal((await updateProfile(null, tenantProfile)).status, 401);
    assert.equal((await updateProfile(outsider, tenantProfile)).status, 403);
    assert.equal((await updateProfile(tenant.token, { ...tenantProfile, userId: owner.user.id })).status, 400);
    assert.equal((await updateProfile(tenant.token, { ...tenantProfile, email: 'changed@example.com' })).status, 400);
    assert.equal((await updateProfile(tenant.token, { ...tenantProfile, phone: 'abcdef1234' })).status, 400);
    assert.equal((await updateProfile(tenant.token, { ...tenantProfile, name: '   ' })).status, 400);
    assert.equal((await updateProfile(owner.token, tenantProfile)).status, 400);
    const updatedProfile = await updateProfile(tenant.token, tenantProfile);
    assert.equal(updatedProfile.status, 200);
    assert.equal((await updatedProfile.json()).user.name, tenantProfile.name);
    const currentTenant = await (await request('/tenant/me', tenant.token)).json();
    assert.equal(currentTenant.name, tenantProfile.name);
    assert.equal(currentTenant.phone, tenantProfile.phone);
    assert.equal(currentTenant.emergency_phone, tenantProfile.emergencyPhone);
    const restoredProfile = await (await request('/auth/me', tenant.token)).json();
    assert.equal(restoredProfile.user.name, tenantProfile.name);
    assert.equal(restoredProfile.user.email, tenant.user.email);
    assert.equal((await (await request('/auth/me', owner.token)).json()).user.name, owner.user.name);
    assert.equal((await updateProfile(tenant.token, { ...tenantProfile, emergencyPhone: null })).status, 200);
    assert.equal((await (await request('/tenant/me', tenant.token)).json()).emergency_phone, null);
    assert.equal((await updateProfile(tenant.token, tenantProfile)).status, 200);
    assert.equal((await updateProfile(owner.token, { name: 'Updated Owner', phone: '9876543210' })).status, 200);
    assert.equal((await (await request('/auth/me', owner.token)).json()).user.name, 'Updated Owner');

    for (const suffix of ['rooms', 'tenants', 'payments', 'reminders', 'expenses', 'reports/summary', 'complaints']) {
      assert.equal((await request(`/properties/${propertyId}/${suffix}`, tenant.token)).status, 403, suffix);
      assert.equal((await request(`/properties/${propertyId}/${suffix}`, owner.token)).status, 200, suffix);
      assert.equal((await request(`/properties/${propertyId}/${suffix}`, outsider)).status, 403, suffix);
    }
    assert.equal((await request(`/properties/${propertyId}/notices`, tenant.token)).status, 200);

    const payments = await (await request(`/properties/${propertyId}/payments`, owner.token)).json();
    const ownPayment = payments.find((payment) => payment.tenant_id === tenant.user.tenantId);
    const anotherPayment = payments.find((payment) => payment.tenant_id !== tenant.user.tenantId);
    assert.ok(ownPayment && anotherPayment, 'expected seeded payments');
    assert.equal((await request(`/payments/${ownPayment.id}/receipt`, tenant.token)).status, 200);
    assert.equal((await request(`/payments/${anotherPayment.id}/receipt`, tenant.token)).status, 404);
    assert.equal((await request(`/payments/${anotherPayment.id}/receipt`, owner.token)).status, 200);

    const complaints = await (await request(`/properties/${propertyId}/complaints`, owner.token)).json();
    assert.ok(complaints.length);
    const update = { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: 'resolved' }) };
    assert.equal((await request(`/complaints/${complaints[0].id}/status`, outsider, update)).status, 403);
    assert.equal((await request(`/complaints/${complaints[0].id}/status`, owner.token, update)).status, 200);

    assert.equal((await request('/backup/export', owner.token)).status, 400);
    assert.equal((await request('/backup/export?propertyId=invalid', owner.token)).status, 400);
    assert.equal((await request(`/backup/export?propertyId=${propertyId}`, outsider)).status, 403);
    const backup = await request(`/backup/export?propertyId=${propertyId}`, owner.token);
    assert.equal(backup.status, 200);
    assert.match(backup.headers.get('cache-control') || '', /no-store/);
    assert.equal((await request('/backup/export', superadmin.token)).status, 200);

    const rooms = await (await request(`/properties/${propertyId}/rooms`, owner.token)).json();
    const availableRoom = rooms.find((room) => room.beds.some((bed) => bed.status === 'vacant'));
    assert.ok(availableRoom, 'expected a vacant synthetic bed');
    const availableBed = availableRoom.beds.find((bed) => bed.status === 'vacant');
    const otherProperty = owner.user.propertyIds.find((id) => id !== propertyId);
    const otherRooms = await (await request(`/properties/${otherProperty}/rooms`, owner.token)).json();
    const otherRoom = otherRooms.find((room) => room.beds.some((bed) => bed.status === 'vacant'));
    assert.ok(otherRoom, 'expected a vacant bed in another property');
    const newResident = {
      name: 'Synthetic Resident', phone: '1234567890', email: tenant.user.email,
      roomId: availableRoom.id, bedId: availableBed.id, rent: 1000, joinedDate: '2026-01-01',
    };
    const addResident = (body) => request(`/properties/${propertyId}/tenants`, owner.token, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    assert.equal((await addResident({ ...newResident, createPortalAccount: true })).status, 503);
    assert.equal((await addResident({
      ...newResident, roomId: otherRoom.id, bedId: otherRoom.beds.find((bed) => bed.status === 'vacant').id,
    })).status, 400);
    const added = await addResident(newResident);
    assert.equal(added.status, 201);
    const residentId = (await added.json()).id;
    {
      const checkDb = database.pool;
      assert.equal((await checkDb.query('SELECT user_id FROM tenants WHERE id = $1', [residentId])).rows[0].user_id, null);
      await checkDb.query(`
        CREATE FUNCTION reject_emergency_update() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN RAISE EXCEPTION 'synthetic write failure'; END; $$;
        CREATE TRIGGER reject_emergency_update BEFORE UPDATE OF emergency_phone ON tenants
        FOR EACH ROW EXECUTE FUNCTION reject_emergency_update()
      `);
      assert.equal((await updateProfile(tenant.token, { ...tenantProfile, name: 'Must Roll Back' })).status, 500);
      assert.equal((await (await request('/auth/me', tenant.token)).json()).user.name, tenantProfile.name);
      assert.equal((await (await request('/tenant/me', tenant.token)).json()).name, tenantProfile.name);
      await checkDb.query('DROP TRIGGER reject_emergency_update ON tenants; DROP FUNCTION reject_emergency_update()');
      await checkDb.query('UPDATE tenants SET user_id = $1 WHERE id = $2', [tenant.user.id, residentId]);
      assert.equal((await updateProfile(tenant.token, { ...tenantProfile, name: 'Must Not Be Saved' })).status, 409);
      assert.equal((await (await request('/auth/me', tenant.token)).json()).user.name, tenantProfile.name);
      assert.equal((await checkDb.query('SELECT name FROM tenants WHERE id = $1', [residentId])).rows[0].name, newResident.name);
      await checkDb.query('UPDATE tenants SET user_id = NULL WHERE id = $1', [residentId]);
      await checkDb.query(`
        INSERT INTO users (name, email, password_hash, role, phone, created_at)
        SELECT name, 'unlinked@example.invalid', password_hash, 'tenant', phone, created_at FROM users WHERE id = $1
      `, [tenant.user.id]);
      const unlinked = await signIn('unlinked@example.invalid', 'Tenant@123');
      assert.equal((await updateProfile(unlinked.token, tenantProfile)).status, 409);
      assert.equal((await updateProfile(unlinked.token, { name: 'Unlinked User', phone: '9876543210' })).status, 200);
      assert.equal((await (await request('/auth/me', unlinked.token)).json()).user.name, 'Unlinked User');
    }

    const secondOwnerSession = await signIn('owner@staydesk.in', 'Owner@123');
    assert.equal((await request('/auth/sign-out', owner.token, { method: 'POST' })).status, 204);
    assert.equal((await request('/auth/me', owner.token)).status, 403);
    assert.equal((await request('/auth/me', secondOwnerSession.token)).status, 200);
    assert.equal((await request('/auth/me', tenant.token)).status, 200);

    {
      await database.pool.query('UPDATE users SET role = $1 WHERE id = $2', ['tenant', secondOwnerSession.user.id]);
      assert.equal((await request(`/properties/${propertyId}/rooms`, secondOwnerSession.token)).status, 403);
    }

    const anotherTenantSession = await signIn('arun@staydesk.in', 'Tenant@123');
    const changePassword = (token, currentPassword, newPassword) => request('/auth/password', token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ currentPassword, newPassword }),
    });
    assert.equal((await changePassword(null, 'Tenant@123', 'New tenant password 2026')).status, 401);
    assert.equal((await changePassword(tenant.token, 'wrong password', 'New tenant password 2026')).status, 401);
    assert.equal((await changePassword(tenant.token, {}, 'New tenant password 2026')).status, 400);
    assert.equal((await changePassword(tenant.token, 'Tenant@123', 'short')).status, 400);
    assert.equal((await changePassword(tenant.token, 'Tenant@123', '😀'.repeat(19))).status, 400);
    assert.equal((await request('/auth/me', tenant.token)).status, 200);
    assert.equal((await changePassword(tenant.token, 'Tenant@123', 'New tenant password 2026')).status, 200);
    assert.equal((await request('/auth/me', tenant.token)).status, 403);
    assert.equal((await request('/auth/me', anotherTenantSession.token)).status, 403);
    assert.equal((await request('/auth/me', superadmin.token)).status, 200);
    const oldLogin = await request('/auth/sign-in', null, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'arun@staydesk.in', password: 'Tenant@123' }),
    });
    assert.equal(oldLogin.status, 401);
    const newTenantSession = await signIn('arun@staydesk.in', 'New tenant password 2026');
    assert.equal((await changePassword(newTenantSession.token, 'New tenant password 2026', 'New tenant password 2026')).status, 400);
  } finally {
    if (server.exitCode === null && server.signalCode === null) {
      server.kill();
      await new Promise((resolve) => server.once('exit', resolve));
    }
    await rm(dir, { recursive: true, force: true });
    await database.close();
  }
});
