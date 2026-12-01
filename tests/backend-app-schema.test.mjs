import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { migrateApp } from '../server/postgres/migrate.ts';
import { seedDemoData } from '../server/postgres/seed.ts';

const databaseUrl = process.env.STAYDESK_TEST_DATABASE_URL;

test('application PostgreSQL schema enforces property and bed boundaries', { skip: !databaseUrl }, async () => {
  const schema = `staydesk_app_test_${randomUUID().replaceAll('-', '')}`;
  const control = new pg.Pool({ connectionString: databaseUrl, max: 1 });
  let pool;
  let created = false;
  try {
    await control.query(`CREATE SCHEMA "${schema}"`);
    created = true;
    pool = new pg.Pool({ connectionString: databaseUrl, options: `-c search_path=${schema}`, max: 4 });
    await migrateApp(pool);
    await migrateApp(pool);
    const now = new Date('2026-01-15T12:00:00.000Z');
    const seedAttempts = await Promise.allSettled([seedDemoData(pool, now), seedDemoData(pool, now)]);
    assert.equal(seedAttempts.filter((attempt) => attempt.status === 'fulfilled').length, 1);
    assert.equal(seedAttempts.filter((attempt) => attempt.status === 'rejected' &&
      /already contains users/.test(attempt.reason.message)).length, 1);
    assert.ok((await pool.query('SELECT count(*)::int AS count FROM tenants')).rows[0].count >= 2);

    const user = (await pool.query(`INSERT INTO users (name, email, password_hash, role, created_at)
      VALUES ('Owner', 'owner@example.invalid', 'synthetic', 'owner', '2026-01-01') RETURNING id`)).rows[0].id;
    const properties = (await pool.query(`INSERT INTO properties (name, owner_id, created_at)
      VALUES ('A', $1, '2026-01-01'), ('B', $1, '2026-01-01') RETURNING id`, [user])).rows;
    const rooms = (await pool.query(`INSERT INTO rooms (property_id, room_number, capacity, created_at)
      VALUES ($1, '101', 1, '2026-01-01'), ($2, '101', 1, '2026-01-01') RETURNING id`,
    [properties[0].id, properties[1].id])).rows;
    const beds = (await pool.query(`INSERT INTO beds (room_id, bed_number)
      VALUES ($1, 'A'), ($2, 'A') RETURNING id`, [rooms[0].id, rooms[1].id])).rows;
    const addTenant = (property, room, bed, name) => pool.query(`INSERT INTO tenants
      (property_id, room_id, bed_id, name, phone, rent, joined_date, created_at)
      VALUES ($1, $2, $3, $4, '1234567890', 1000, '2026-01-01', '2026-01-01') RETURNING id`,
    [property, room, bed, name]);
    await assert.rejects(addTenant(properties[0].id, rooms[1].id, beds[1].id, 'Wrong property'), { code: '23503' });
    await assert.rejects(addTenant(properties[0].id, rooms[0].id, beds[1].id, 'Wrong room'), { code: '23503' });
    const attempts = await Promise.allSettled([
      addTenant(properties[0].id, rooms[0].id, beds[0].id, 'One'),
      addTenant(properties[0].id, rooms[0].id, beds[0].id, 'Two'),
    ]);
    assert.equal(attempts.filter((attempt) => attempt.status === 'fulfilled').length, 1);
    assert.equal(attempts.filter((attempt) => attempt.status === 'rejected' && attempt.reason.code === '23505').length, 1);
    const tenant = (await pool.query('SELECT id FROM tenants WHERE bed_id = $1', [beds[0].id])).rows[0].id;
    await assert.rejects(pool.query(`INSERT INTO payments
      (property_id, tenant_id, period, amount, date, method, ref, receipt_no, created_at)
      VALUES ($1, $2, '2026-01', 100, '2026-01-02', 'Cash', 'ref', 'receipt', '2026-01-02')`,
    [properties[1].id, tenant]), { code: '23503' });
    await pool.query(`UPDATE tenants SET status = 'checkedout', checkout_date = '2026-02-01' WHERE id = $1`, [tenant]);
    await addTenant(properties[0].id, rooms[0].id, beds[0].id, 'Next');
  } finally {
    if (pool) await pool.end();
    if (created) await control.query(`DROP SCHEMA "${schema}" CASCADE`);
    await control.end();
  }
});
