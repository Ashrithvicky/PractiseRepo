import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { migrateApp } from '../server/postgres/migrate.ts';
import { seedDemoData } from '../server/postgres/seed.ts';
import { createApp } from '../server/postgres/app.ts';
import { createPostgresPersistence } from '../server/postgres/persistence.ts';

const databaseUrl = process.env.STAYDESK_TEST_DATABASE_URL;

test('application API authenticates and reads scoped PostgreSQL data', { skip: !databaseUrl }, async () => {
  const schema = `staydesk_app_test_${randomUUID().replaceAll('-', '')}`;
  const control = new pg.Pool({ connectionString: databaseUrl, max: 1 });
  let pool;
  let server;
  let created = false;
  try {
    await control.query(`CREATE SCHEMA "${schema}"`);
    created = true;
    pool = new pg.Pool({ connectionString: databaseUrl, options: `-c search_path=${schema}`, max: 5 });
    await migrateApp(pool);
    await seedDemoData(pool);
    const app = createApp('test-only-secret-not-for-production-use', createPostgresPersistence(pool));
    server = app.listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    const base = `http://127.0.0.1:${server.address().port}/api`;
    const request = (route, token, options = {}) => fetch(base + route, {
      ...options,
      headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...options.headers },
    });
    const signIn = async (email, password) => {
      const response = await request('/auth/sign-in', null, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      assert.equal(response.status, 200);
      return response.json();
    };
    assert.equal((await request('/auth/me')).status, 401);
    assert.equal((await request('/auth/sign-in', null, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'owner@staydesk.in', password: 'wrong' }),
    })).status, 401);
    assert.equal((await request('/auth/sign-in', null, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{',
    })).status, 400);
    const owner = await signIn('owner@staydesk.in', 'Owner@123');
    const tenant = await signIn('arun@staydesk.in', 'Tenant@123');
    const anotherTenant = await signIn('second@staydesk.in', 'Tenant@123');
    assert.equal(owner.user.role, 'owner');
    assert.equal(owner.expiresIn, 1800);
    const claims = JSON.parse(Buffer.from(owner.token.split('.')[1], 'base64url'));
    assert.equal(claims.exp - claims.iat, owner.expiresIn);
    const storedExpiry = (await pool.query('SELECT expires_at FROM auth_sessions WHERE id = $1', [claims.jti])).rows[0].expires_at;
    assert.ok(Math.abs(Number(storedExpiry) - claims.exp) <= 5);
    assert.equal(tenant.user.role, 'tenant');
    assert.equal((await pool.query("SELECT count(*)::int AS count FROM audit_logs WHERE action = 'USER_SIGN_IN'")).rows[0].count, 3);
    const properties = await (await request('/properties', owner.token)).json();
    assert.equal(properties.length, 2);
    const propertyId = tenant.user.propertyIds[0];
    assert.ok(properties.some((property) => property.id === propertyId));
    assert.equal((await request(`/properties/${propertyId}/rooms`, tenant.token)).status, 403);
    const rooms = await (await request(`/properties/${propertyId}/rooms`, owner.token)).json();
    assert.equal(rooms[0].occupied, 2);
    assert.equal(rooms[0].beds.length, 3);
    const roommate = (await (await request('/tenant/roommates', tenant.token)).json())[0];
    assert.equal(roommate.shareContact, false);
    assert.equal(roommate.phone, null);
    const me = await (await request('/auth/me', tenant.token)).json();
    assert.equal(me.user.id, tenant.user.id);
    assert.equal(me.tenantDetails.property_id, propertyId);
    for (const suffix of ['tenants', 'payments', 'reminders', 'expenses', 'reports/summary', 'complaints']) {
      assert.equal((await request(`/properties/${propertyId}/${suffix}`, tenant.token)).status, 403, suffix);
      assert.equal((await request(`/properties/${propertyId}/${suffix}`, owner.token)).status, 200, suffix);
    }
    assert.equal((await request(`/properties/${propertyId}/notices`, tenant.token)).status, 200);
    const summary = await (await request(`/properties/${propertyId}/reports/summary`, owner.token)).json();
    assert.equal(summary.expectedRent, 12000);
    assert.equal(summary.collectedRent, 9000);
    assert.equal(summary.outstandingRent, 3000);
    assert.equal(summary.totalExpenses, 100);
    const reminders = await (await request(`/properties/${propertyId}/reminders`, owner.token)).json();
    assert.ok(reminders.every((row) => typeof row.whatsappUrl === 'string' && typeof row.balance === 'number'));
    assert.equal((await (await request(`/properties/${propertyId}/payments`, owner.token)).json()).length, 2);
    assert.equal((await (await request(`/properties/${propertyId}/payments?period=2020-01`, owner.token)).json()).length, 0);
    for (const suffix of ['me', 'roommates', 'payments', 'complaints', 'requests']) {
      assert.equal((await request(`/tenant/${suffix}`, tenant.token)).status, 200, suffix);
      assert.equal((await request(`/tenant/${suffix}`, owner.token)).status, 403, suffix);
    }
    const superadmin = await signIn('superadmin@staydesk.in', 'SuperAdmin@123');
    assert.equal((await request('/superadmin/stats', superadmin.token)).status, 200);
    assert.equal((await request('/superadmin/audit', superadmin.token)).status, 200);
    assert.equal((await request('/superadmin/stats', owner.token)).status, 403);
    assert.equal((await request('/superadmin/audit', tenant.token)).status, 403);
    assert.equal((await request(`/backup/export?propertyId=${propertyId}`, owner.token)).status, 200);
    assert.equal((await request('/backup/export', owner.token)).status, 400);
    assert.equal((await request('/payments/not-an-id/receipt', owner.token)).status, 404);
    const send = (method, body) => ({
      method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    const createdProperty = await request('/properties', owner.token,
      send('POST', { name: 'Third property', city: 'Test city' }));
    assert.equal(createdProperty.status, 201);
    const createRoom = await request(`/properties/${propertyId}/rooms`, owner.token,
      send('POST', { roomNumber: '303', floor: 3, capacity: 2, rentPerBed: 5000, roomType: 'AC', hasBathroom: true }));
    assert.equal(createRoom.status, 201);
    const roomId = (await createRoom.json()).id;
    const newRoom = (await (await request(`/properties/${propertyId}/rooms`, owner.token)).json())
      .find((room) => room.id === roomId);
    const emptyRoom = await request(`/properties/${(await createdProperty.json()).id}/rooms`, owner.token,
      send('POST', { roomNumber: '100', floor: 1, capacity: 1, rentPerBed: 1000, roomType: 'AC', hasBathroom: true }));
    assert.equal(emptyRoom.status, 201);
    assert.equal((await request(`/rooms/${(await emptyRoom.json()).id}`, owner.token, { method: 'DELETE' })).status, 200);
    assert.equal((await request(`/properties/${propertyId}/rooms`, owner.token,
      send('POST', { roomNumber: '303', floor: 3, capacity: 2, rentPerBed: 5000, roomType: 'AC', hasBathroom: true }))).status, 409);
    const residentData = { name: 'Synthetic resident', phone: '9000000999', roomId, bedId: newRoom.beds[0].id,
      rent: 5000, deposit: 1000, joinedDate: '2026-01-01', id_type: 'Synthetic ID',
      id_detail: '1234', emergency_name: 'Contact', emergency_phone: '9000000004', share_contact: 1 };
    assert.equal((await request(`/properties/${propertyId}/tenants`, owner.token,
      send('POST', { ...residentData, createPortalAccount: true }))).status, 503);
    const concurrent = await Promise.all([
      request(`/properties/${propertyId}/tenants`, owner.token, send('POST', residentData)),
      request(`/properties/${propertyId}/tenants`, owner.token, send('POST', residentData)),
    ]);
    assert.equal(concurrent.filter((response) => response.status === 201).length, 1);
    assert.equal(concurrent.filter((response) => [400, 409].includes(response.status)).length, 1);
    const resident = await concurrent.find((response) => response.status === 201).json();
    const residents = await (await request(`/properties/${propertyId}/tenants`, owner.token)).json();
    assert.equal(residents.find((item) => item.id === resident.id).id_type, 'Synthetic ID');
    assert.equal(residents.find((item) => item.id === resident.id).emergency_phone, '9000000004');
    assert.equal((await request(`/tenants/${resident.id}`, owner.token,
      send('PUT', { ...residentData, name: 'Edited resident', emergency_phone: '9000000005' }))).status, 200);
    assert.equal((await (await request(`/properties/${propertyId}/tenants`, owner.token)).json())
      .find((item) => item.id === resident.id).emergency_phone, '9000000005');
    assert.equal((await request(`/rooms/${roomId}`, owner.token, { method: 'DELETE' })).status, 400);
    assert.equal((await request(`/tenants/${resident.id}/checkout`, owner.token, send('POST', {}))).status, 200);
    assert.equal((await request(`/rooms/${roomId}`, owner.token, { method: 'DELETE' })).status, 409);
    assert.equal((await request(`/tenants/${resident.id}/restore`, owner.token, { method: 'POST' })).status, 200);
    assert.equal((await request(`/tenants/${resident.id}/checkout`, owner.token, send('POST', {}))).status, 200);
    const activeResident = await request(`/properties/${propertyId}/tenants`, owner.token,
      send('POST', { ...residentData, name: 'New resident' }));
    assert.equal(activeResident.status, 201);
    assert.equal((await request(`/rooms/${roomId}`, owner.token, { method: 'DELETE' })).status, 400);
    assert.equal((await request(`/tenants/${resident.id}/restore`, owner.token, { method: 'POST' })).status, 400);
    const raceRoomResponse = await request(`/properties/${propertyId}/rooms`, owner.token,
      send('POST', { roomNumber: '404', floor: 4, capacity: 1, rentPerBed: 5000, roomType: 'AC', hasBathroom: true }));
    const raceRoomId = (await raceRoomResponse.json()).id;
    const raceRoom = (await (await request(`/properties/${propertyId}/rooms`, owner.token)).json())
      .find((room) => room.id === raceRoomId);
    const [createDuringDelete, deleteDuringCreate] = await Promise.all([
      request(`/properties/${propertyId}/tenants`, owner.token,
        send('POST', { ...residentData, roomId: raceRoomId, bedId: raceRoom.beds[0].id })),
      request(`/rooms/${raceRoomId}`, owner.token, { method: 'DELETE' }),
    ]);
    assert.ok(
      (createDuringDelete.status === 201 && deleteDuringCreate.status === 400) ||
      (createDuringDelete.status === 400 && deleteDuringCreate.status === 200),
      `Unexpected concurrent statuses: ${createDuringDelete.status}, ${deleteDuringCreate.status}`,
    );
    const payment = await request(`/properties/${propertyId}/payments`, owner.token,
      send('POST', { tenantId: resident.id, period: '2026-01', amount: 1000, date: '2026-01-15', method: 'Cash', ref: 'ref' }));
    assert.equal(payment.status, 201);
    const paymentId = (await payment.json()).id;
    assert.equal((await request(`/payments/${paymentId}/receipt`, owner.token)).status, 200);
    assert.notEqual((await request(`/payments/${paymentId}/receipt`, tenant.token)).status, 200);
    const expense = await request(`/properties/${propertyId}/expenses`, owner.token,
      send('POST', { category: 'Cleaning', amount: 100, date: '2026-01-15', note: 'Synthetic' }));
    assert.equal(expense.status, 201);
    assert.equal((await request(`/expenses/${(await expense.json()).id}`, owner.token, { method: 'DELETE' })).status, 200);
    assert.equal((await request(`/properties/${propertyId}/notices`, owner.token,
      send('POST', { title: 'Test notice', message: 'Test message', priority: 'normal' }))).status, 201);
    const complaint = await request('/tenant/complaints', tenant.token,
      send('POST', { title: 'Test', description: 'Test complaint', category: 'General', priority: 'medium' }));
    assert.equal(complaint.status, 201);
    assert.equal((await request(`/complaints/${(await complaint.json()).id}/status`, owner.token,
      send('PUT', { status: 'resolved', resolutionNote: 'Done' }))).status, 200);
    assert.equal((await request('/tenant/requests', tenant.token,
      send('POST', { request_type: 'Visitor', title: 'Visitor', description: 'Test request' }))).status, 201);
    assert.equal((await request('/auth/profile', tenant.token,
      send('PUT', { name: 'Updated resident', phone: '9000000002', emergencyPhone: '9000000004' }))).status, 200);
    assert.equal((await (await request('/tenant/me', tenant.token)).json()).name, 'Updated resident');
    assert.equal((await request('/auth/profile', tenant.token,
      send('PUT', { name: 'Updated resident', phone: '9000000002', email: 'changed@example.invalid' }))).status, 400);
    const linkedPayment = (await (await request('/tenant/payments', anotherTenant.token)).json())[0];
    assert.notEqual((await request(`/payments/${linkedPayment.id}/receipt`, tenant.token)).status, 200);
    assert.equal((await request(`/tenants/${tenant.user.tenantId}/checkout`, owner.token, send('POST', {}))).status, 200);
    assert.equal((await request('/tenant/roommates', tenant.token)).status, 403);
    const formerTenant = await signIn('arun@staydesk.in', 'Tenant@123');
    assert.deepEqual(await (await request('/tenant/roommates', formerTenant.token)).json(), []);
    assert.equal((await request(`/properties/${propertyId}/notices`, formerTenant.token)).status, 403);
    assert.equal((await request('/tenant/requests', formerTenant.token,
      send('POST', { request_type: 'Visitor', title: 'Visitor', description: 'Test request' }))).status, 404);
    assert.equal((await request('/tenant/complaints', formerTenant.token,
      send('POST', { title: 'Complaint', description: 'Test complaint' }))).status, 404);
    assert.equal((await request('/tenant/payments', formerTenant.token)).status, 200);
    const otherOwnerId = (await pool.query(`INSERT INTO users (name, email, password_hash, role, created_at)
      SELECT 'Other owner', 'other@example.invalid', password_hash, 'owner', created_at
      FROM users WHERE email = 'owner@staydesk.in' RETURNING id`)).rows[0].id;
    await pool.query(`INSERT INTO properties (name, owner_id, created_at) VALUES ('Other property', $1, '2026-01-01')`, [otherOwnerId]);
    const otherOwner = await signIn('other@example.invalid', 'Owner@123');
    for (const suffix of ['rooms', 'tenants', 'payments', 'reminders', 'expenses', 'reports/summary', 'complaints', 'notices']) {
      assert.equal((await request(`/properties/${propertyId}/${suffix}`, otherOwner.token)).status, 403, suffix);
    }
    assert.equal((await request(`/tenants/${resident.id}`, otherOwner.token, send('PUT', residentData))).status, 403);
    assert.equal((await request(`/expenses/${99999999}`, formerTenant.token, { method: 'DELETE' })).status, 404);
    const anotherSession = await signIn('arun@staydesk.in', 'Tenant@123');
    assert.equal((await request('/auth/password', formerTenant.token,
      send('POST', { currentPassword: 'wrong', newPassword: 'New tenant password 2026' }))).status, 401);
    assert.equal((await request('/auth/password', formerTenant.token,
      send('POST', { currentPassword: 'Tenant@123', newPassword: 'New tenant password 2026' }))).status, 200);
    assert.equal((await request('/auth/me', formerTenant.token)).status, 403);
    assert.equal((await request('/auth/me', anotherSession.token)).status, 403);
    assert.equal((await signIn('arun@staydesk.in', 'New tenant password 2026')).user.id, tenant.user.id);
    assert.equal((await request('/auth/sign-out', owner.token, { method: 'POST' })).status, 204);
    assert.equal((await request('/auth/me', owner.token)).status, 403);
  } finally {
    if (server) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    if (pool) await pool.end();
    if (created) await control.query(`DROP SCHEMA "${schema}" CASCADE`);
    await control.end();
  }
});
