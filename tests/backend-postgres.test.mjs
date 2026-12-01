import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from 'jose';
import { latestMigrationVersion, migrate } from '../server-next/database.ts';
import { createBackendApp } from '../server-next/app.ts';
import { createPostgresStorage } from '../server-next/postgresStorage.ts';
import { createTokenVerifier } from '../server-next/identity.ts';

const databaseUrl = process.env.STAYDESK_TEST_DATABASE_URL;

test('PostgreSQL-backed properties enforce organization and location isolation', { skip: !databaseUrl }, async () => {
  const schema = `staydesk_test_${randomUUID().replaceAll('-', '')}`;
  const control = new pg.Pool({ connectionString: databaseUrl, max: 1 });
  let created = false;
  let pool;
  let server;
  try {
    await control.query(`CREATE SCHEMA "${schema}"`);
    created = true;
    pool = new pg.Pool({ connectionString: databaseUrl, options: `-c search_path=${schema}`, max: 3 });
    await migrate(pool);
    await migrate(pool);
    const orgA = randomUUID();
    const orgB = randomUUID();
    const propertyA = randomUUID();
    const propertyB = randomUUID();
    const propertyC = randomUUID();
    await pool.query('INSERT INTO organizations (id, name) VALUES ($1, $2), ($3, $4)', [orgA, 'ABC', orgB, 'Other']);
    await pool.query('INSERT INTO properties (id, organization_id, name) VALUES ($1, $2, $3), ($4, $5, $6), ($7, $8, $9)', [propertyA, orgA, 'Hyderabad', propertyB, orgB, 'Other location', propertyC, orgA, 'Bangalore']);
    await pool.query('INSERT INTO organization_owners (organization_id, subject) VALUES ($1, $2), ($3, $4)', [orgA, 'owner-a', orgB, 'owner-b']);
    await pool.query('INSERT INTO property_admins (property_id, organization_id, subject) VALUES ($1, $2, $3)', [propertyA, orgA, 'admin-a']);
    await pool.query('INSERT INTO resident_stays (property_id, organization_id, subject) VALUES ($1, $2, $3)', [propertyA, orgA, 'resident-a']);
    await assert.rejects(pool.query('INSERT INTO property_admins (property_id, organization_id, subject) VALUES ($1, $2, $3)', [propertyA, orgB, 'bad-admin']), { code: '23503' });

    const { privateKey, publicKey } = await generateKeyPair('RS256');
    const keys = createLocalJWKSet({ keys: [{ ...await exportJWK(publicKey), kid: 'test-key', alg: 'RS256' }] });
    const issuer = 'http://127.0.0.1:8080/realms/test';
    const audience = 'staydesk-api';
    const verify = createTokenVerifier({ issuer, audience }, keys);
    const tokenFor = (subject, tokenAudience = audience) => new SignJWT({ sub: subject, typ: 'Bearer' })
      .setProtectedHeader({ alg: 'RS256', kid: 'test-key' })
      .setIssuer(issuer).setAudience(tokenAudience).setExpirationTime('5m').sign(privateKey);
    const ownerA = await tokenFor('owner-a');
    const ownerB = await tokenFor('owner-b');
    const adminA = await tokenFor('admin-a');
    const residentA = await tokenFor('resident-a');
    let identityAvailable = true;
    const app = createBackendApp(verify, createPostgresStorage(pool), async () => {
      if (!identityAvailable) throw new Error('test identity outage');
    });
    server = app.listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    const base = `http://127.0.0.1:${server.address().port}/api`;
    const get = (path, token) => fetch(base + path, { headers: { Authorization: `Bearer ${token}` } });
    assert.equal((await fetch(`${base}/ready`)).status, 200);
    await pool.query('DELETE FROM staydesk_schema_migrations WHERE version = $1', [latestMigrationVersion]);
    assert.equal((await fetch(`${base}/ready`)).status, 503);
    await pool.query('INSERT INTO staydesk_schema_migrations (version) VALUES ($1)', [latestMigrationVersion]);
    identityAvailable = false;
    assert.equal((await fetch(`${base}/ready`)).status, 503);
    identityAvailable = true;
    const ownerProperties = await (await get('/properties', ownerA)).json();
    assert.deepEqual(new Set(ownerProperties.map((property) => property.id)), new Set([propertyA, propertyC]));
    assert.equal((await get(`/properties/${propertyA}`, adminA)).status, 200);
    assert.equal((await get(`/properties/${propertyB}`, adminA)).status, 404);
    assert.equal((await get(`/properties/${propertyC}`, adminA)).status, 404);
    assert.equal((await get(`/properties/${propertyA}`, ownerB)).status, 404);
    assert.equal((await get(`/properties/${propertyA}`, residentA)).status, 200);
    assert.equal((await get(`/properties/${propertyB}`, residentA)).status, 404);
    assert.equal((await get('/properties/not-a-uuid', ownerA)).status, 400);
    assert.equal((await get(`/properties/${propertyA}`, await tokenFor('admin-a', 'wrong-api'))).status, 401);
    assert.equal((await fetch(`${base}/properties`)).status, 401);

    const roomsPath = `/properties/${propertyA}/rooms`;
    const postRoom = (token, room) => fetch(base + roomsPath, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(room),
    });
    const room = { roomNumber: '101', floor: 1, capacity: 2, rentPerBed: 6000.50, roomType: 'Non-AC', hasBathroom: true };
    assert.equal((await get(roomsPath, residentA)).status, 404);
    assert.equal((await get(roomsPath, ownerB)).status, 404);
    assert.equal((await postRoom(ownerB, room)).status, 404);
    assert.equal((await postRoom(residentA, room)).status, 404);
    assert.equal((await postRoom(ownerA, { ...room, capacity: 0 })).status, 400);
    assert.equal((await postRoom(ownerA, { ...room, rentPerBed: 1.001 })).status, 400);
    assert.equal((await postRoom(ownerA, { ...room, roomNumber: '   ' })).status, 400);
    assert.equal((await postRoom(ownerA, { ...room, floor: 1.5 })).status, 400);
    assert.equal((await postRoom(ownerA, { ...room, hasBathroom: 'true' })).status, 400);
    assert.equal((await postRoom(adminA, room)).status, 201);
    assert.equal((await postRoom(ownerA, room)).status, 409);
    const roomsResponse = await get(roomsPath, ownerA);
    assert.equal(roomsResponse.status, 200);
    const rooms = await roomsResponse.json();
    assert.equal(rooms.length, 1);
    assert.equal(rooms[0].room_number, '101');
    assert.equal(rooms[0].rent_per_bed, 6000.50);
    assert.deepEqual(rooms[0].beds.map((bed) => bed.bed_number), ['A', 'B']);
    assert.equal((await get(`/properties/${propertyC}/rooms`, ownerA)).status, 200);
    assert.deepEqual(await (await get(`/properties/${propertyC}/rooms`, ownerA)).json(), []);
    const simultaneous = await Promise.all([
      postRoom(ownerA, { ...room, roomNumber: '102' }),
      postRoom(adminA, { ...room, roomNumber: '102' }),
    ]);
    assert.deepEqual(simultaneous.map((response) => response.status).sort(), [201, 409]);
    const roomCount = await pool.query('SELECT count(*)::int AS count FROM rooms WHERE property_id = $1', [propertyA]);
    const bedCount = await pool.query('SELECT count(*)::int AS count FROM beds b JOIN rooms r ON r.id = b.room_id WHERE r.property_id = $1', [propertyA]);
    assert.equal(roomCount.rows[0].count, 2);
    assert.equal(bedCount.rows[0].count, 4);

    const expensesPath = `/properties/${propertyA}/expenses`;
    const postExpense = (token, expense) => fetch(base + expensesPath, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(expense),
    });
    const deleteExpense = (token, property, id) => fetch(`${base}/properties/${property}/expenses/${id}`, {
      method: 'DELETE', headers: { Authorization: `Bearer ${token}` },
    });
    const expense = { category: 'Electricity', amount: 1250.5, date: '2026-02-28', note: 'February bill' };
    assert.equal((await get(expensesPath, residentA)).status, 404);
    assert.equal((await get(expensesPath, ownerB)).status, 404);
    assert.equal((await postExpense(ownerB, expense)).status, 404);
    assert.equal((await postExpense(residentA, expense)).status, 404);
    for (const invalid of [
      { ...expense, amount: 0 }, { ...expense, amount: 1.001 },
      { ...expense, amount: 100000000 },
      { ...expense, date: '2026-02-29' }, { ...expense, date: '0000-01-01' },
      { ...expense, date: '2026-04-31' },
      { ...expense, category: ' ' }, { ...expense, note: ' ' },
    ]) assert.equal((await postExpense(ownerA, invalid)).status, 400);
    assert.equal((await get(`${expensesPath}?period=2026-13`, ownerA)).status, 400);
    assert.equal((await get(`${expensesPath}?period=0000-01`, ownerA)).status, 400);
    assert.equal((await get(`${expensesPath}?period=2026-02&period=2026-03`, ownerA)).status, 400);
    const createdExpense = await postExpense(adminA, expense);
    assert.equal(createdExpense.status, 201);
    const expenseId = (await createdExpense.json()).id;
    const creationAudit = await pool.query('SELECT action, subject FROM expense_audit WHERE expense_id = $1', [expenseId]);
    assert.deepEqual(creationAudit.rows, [{ action: 'created', subject: 'admin-a' }]);
    await pool.query("ALTER TABLE expense_audit ADD CONSTRAINT test_reject_creation CHECK (action <> 'created') NOT VALID");
    assert.equal((await postExpense(ownerA, { ...expense, date: '2026-03-01' })).status, 503);
    assert.equal((await (await get(expensesPath, ownerA)).json()).length, 1);
    await pool.query('ALTER TABLE expense_audit DROP CONSTRAINT test_reject_creation');
    const marchExpense = await postExpense(ownerA, { ...expense, date: '2026-03-01' });
    assert.equal(marchExpense.status, 201);
    const marchId = (await marchExpense.json()).id;
    assert.equal((await (await get(expensesPath, ownerA)).json()).length, 2);
    const february = await (await get(`${expensesPath}?period=2026-02`, ownerA)).json();
    assert.equal(february.length, 1);
    assert.equal(february[0].id, expenseId);
    assert.equal(february[0].date, expense.date);
    assert.equal(february[0].amount, expense.amount);
    assert.equal((await deleteExpense(ownerB, propertyA, expenseId)).status, 404);
    assert.equal((await deleteExpense(residentA, propertyA, expenseId)).status, 404);
    assert.equal((await deleteExpense(ownerA, propertyC, expenseId)).status, 404);
    assert.equal((await deleteExpense(ownerA, propertyA, 'invalid')).status, 400);
    await pool.query("ALTER TABLE expense_audit ADD CONSTRAINT test_reject_deletion CHECK (action <> 'deleted')");
    assert.equal((await deleteExpense(ownerA, propertyA, expenseId)).status, 503);
    assert.equal((await (await get(`${expensesPath}?period=2026-02`, ownerA)).json()).length, 1);
    await pool.query('ALTER TABLE expense_audit DROP CONSTRAINT test_reject_deletion');
    assert.equal((await deleteExpense(ownerA, propertyA, expenseId)).status, 204);
    const deletionAudit = await pool.query('SELECT action, subject FROM expense_audit WHERE expense_id = $1 ORDER BY action', [expenseId]);
    assert.deepEqual(deletionAudit.rows, [
      { action: 'created', subject: 'admin-a' },
      { action: 'deleted', subject: 'owner-a' },
    ]);
    assert.equal((await deleteExpense(ownerA, propertyA, expenseId)).status, 404);
    assert.equal((await get(`${expensesPath}?period=2026-02`, ownerA)).status, 200);
    assert.deepEqual(await (await get(`${expensesPath}?period=2026-02`, ownerA)).json(), []);
    assert.equal((await get(`${expensesPath}?period=2026-03`, ownerA)).status, 200);

    const noticesPath = `/properties/${propertyA}/notices`;
    const postNotice = (token, notice) => fetch(base + noticesPath, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(notice),
    });
    const notice = { title: 'Water maintenance', message: 'Water will be off briefly.', priority: 'high' };
    assert.equal((await get(noticesPath, ownerB)).status, 404);
    assert.equal((await postNotice(ownerB, notice)).status, 404);
    assert.equal((await postNotice(residentA, notice)).status, 404);
    assert.equal((await postNotice(ownerA, { ...notice, title: ' ' })).status, 400);
    assert.equal((await postNotice(ownerA, { ...notice, priority: 'unknown' })).status, 400);
    assert.equal((await postNotice(adminA, notice)).status, 201);
    const residentNotices = await get(noticesPath, residentA);
    assert.equal(residentNotices.status, 200);
    assert.equal((await residentNotices.json())[0].title, notice.title);
    assert.deepEqual(await (await get(`/properties/${propertyC}/notices`, ownerA)).json(), []);
    await pool.query("UPDATE resident_stays SET status = 'ended' WHERE subject = $1", ['resident-a']);
    assert.equal((await get(noticesPath, residentA)).status, 404);
    await pool.query('DELETE FROM property_admins WHERE property_id = $1 AND subject = $2', [propertyA, 'admin-a']);
    assert.equal((await get(`/properties/${propertyA}`, adminA)).status, 404);
    assert.equal((await get(roomsPath, adminA)).status, 404);
    assert.equal((await postRoom(adminA, { ...room, roomNumber: '102' })).status, 404);
    assert.equal((await get(noticesPath, adminA)).status, 404);
    assert.equal((await postNotice(adminA, notice)).status, 404);
    assert.equal((await get(expensesPath, adminA)).status, 404);
    assert.equal((await postExpense(adminA, expense)).status, 404);
    assert.equal((await deleteExpense(adminA, propertyA, marchId)).status, 404);
  } finally {
    if (server) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    if (pool) await pool.end();
    if (created) await control.query(`DROP SCHEMA "${schema}" CASCADE`);
    await control.end();
  }
});
