import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { migrate } from '../server-next/database.ts';
import { seedDemoData } from '../server-next/seed.ts';
import { listManagedRooms } from '../server-next/rooms.ts';

const databaseUrl = process.env.STAYDESK_TEST_DATABASE_URL;

test('resident records, assignments and activity preserve property boundaries and occupancy', { skip: !databaseUrl }, async () => {
  const schema = `staydesk_test_${randomUUID().replaceAll('-', '')}`;
  const control = new pg.Pool({ connectionString: databaseUrl, max: 1 });
  let pool;
  let created = false;
  try {
    await control.query(`CREATE SCHEMA "${schema}"`);
    created = true;
    pool = new pg.Pool({ connectionString: databaseUrl, options: `-c search_path=${schema}`, max: 4 });
    await migrate(pool);
    await migrate(pool);

    const seedAttempts = await Promise.allSettled([seedDemoData(pool), seedDemoData(pool)]);
    assert.equal(seedAttempts.filter((result) => result.status === 'fulfilled').length, 1);
    assert.equal(seedAttempts.filter((result) => result.status === 'rejected' &&
      /already contains organizations/.test(result.reason.message)).length, 1);
    assert.equal((await pool.query('SELECT count(*)::int AS count FROM organizations')).rows[0].count, 1);
    assert.equal((await pool.query('SELECT count(*)::int AS count FROM resident_assignments')).rows[0].count, 1);
    await assert.rejects(seedDemoData(pool), /already contains organizations/);
    assert.equal((await pool.query('SELECT count(*)::int AS count FROM organizations')).rows[0].count, 1);
    const seededProperty = (await pool.query('SELECT id FROM properties WHERE name = $1', ['Example Property'])).rows[0].id;
    const seededRooms = await listManagedRooms(pool, 'staydesk-demo-owner', seededProperty);
    assert.equal(seededRooms[0].beds[0].status, 'occupied');
    assert.equal(await listManagedRooms(pool, 'other-owner', seededProperty), null);

    const orgA = randomUUID();
    const orgB = randomUUID();
    const propertyA = randomUUID();
    const propertyB = randomUUID();
    const roomA = randomUUID();
    const roomB = randomUUID();
    const bedA = randomUUID();
    const bedB = randomUUID();
    const residentA = randomUUID();
    const residentB = randomUUID();
    await pool.query('INSERT INTO organizations (id, name) VALUES ($1, $2), ($3, $4)', [orgA, 'Org A', orgB, 'Org B']);
    await pool.query('INSERT INTO properties (id, organization_id, name) VALUES ($1, $2, $3), ($4, $5, $6)', [propertyA, orgA, 'A', propertyB, orgB, 'B']);
    await pool.query(`INSERT INTO rooms (id, property_id, room_number, floor, capacity, rent_per_bed, room_type, has_bathroom)
      VALUES ($1, $2, '101', 1, 1, 1000, 'Standard', false), ($3, $4, '101', 1, 1, 1000, 'Standard', false)`,
    [roomA, propertyA, roomB, propertyB]);
    await pool.query('INSERT INTO beds (id, room_id, bed_number) VALUES ($1, $2, $3), ($4, $5, $6)', [bedA, roomA, 'A', bedB, roomB, 'A']);
    await pool.query(`INSERT INTO residents (id, organization_id, property_id, name, phone, subject)
      VALUES ($1, $2, $3, 'Resident A', '1234567890', 'subject-a'),
             ($4, $2, $3, 'Resident B', '1234567891', NULL)`, [residentA, orgA, propertyA, residentB]);

    const assign = (residentId, roomId, bedId) => pool.query(`INSERT INTO resident_assignments
      (organization_id, property_id, resident_id, room_id, bed_id, joined_on, rent, deposit)
      VALUES ($1, $2, $3, $4, $5, '2026-01-01', 1000, 500) RETURNING id`,
    [orgA, propertyA, residentId, roomId, bedId]);
    await assert.rejects(assign(residentA, roomB, bedB), { code: '23503' });
    await assert.rejects(assign(residentA, roomA, bedB), { code: '23503' });

    const attempts = await Promise.allSettled([assign(residentA, roomA, bedA), assign(residentB, roomA, bedA)]);
    assert.equal(attempts.filter((result) => result.status === 'fulfilled').length, 1);
    assert.equal(attempts.filter((result) => result.status === 'rejected' && result.reason.code === '23505').length, 1);
    const assignment = await pool.query('SELECT id, resident_id FROM resident_assignments WHERE bed_id = $1 AND ended_on IS NULL', [bedA]);
    const assignedResident = assignment.rows[0].resident_id;
    const otherResident = assignedResident === residentA ? residentB : residentA;
    await assert.rejects(assign(assignedResident, roomA, bedA), { code: '23505' });
    await assert.rejects(pool.query("UPDATE beds SET status = 'maintenance' WHERE id = $1", [bedA]), { code: '23514' });

    const payment = `INSERT INTO rent_payments
      (organization_id, property_id, resident_id, assignment_id, period, amount, paid_on, method, reference, receipt_no)
      VALUES ($1, $2, $3, $4, $5, $6, '2026-01-15', 'Cash', 'ref', $7)`;
    const paymentArgs = [orgA, propertyA, assignedResident, assignment.rows[0].id, '2026-01', 100, 'receipt-1'];
    await pool.query(payment, paymentArgs);
    await assert.rejects(pool.query(payment, [orgA, propertyA, otherResident, assignment.rows[0].id, '2026-01', 100, 'receipt-2']), { code: '23503' });
    await assert.rejects(pool.query(payment, [orgA, propertyA, assignedResident, assignment.rows[0].id, '2026-13', 100, 'receipt-3']), { code: '23514' });
    await assert.rejects(pool.query(payment, [orgA, propertyA, assignedResident, assignment.rows[0].id, '2026-01', -1, 'receipt-4']), { code: '23514' });

    await pool.query(`INSERT INTO resident_complaints (organization_id, property_id, resident_id, title, description)
      VALUES ($1, $2, $3, 'Tap', 'Leaking')`, [orgA, propertyA, assignedResident]);
    await assert.rejects(pool.query(`INSERT INTO resident_requests (organization_id, property_id, resident_id, request_type, title, description)
      VALUES ($1, $2, $3, 'Visitor', 'Visitor', 'Request')`, [orgB, propertyB, assignedResident]), { code: '23503' });
    await pool.query(`INSERT INTO resident_requests (organization_id, property_id, resident_id, request_type, title, description)
      VALUES ($1, $2, $3, 'Visitor', 'Visitor', 'Request')`, [orgA, propertyA, assignedResident]);

    await assert.rejects(pool.query('UPDATE resident_assignments SET ended_on = $1 WHERE id = $2', ['2025-12-31', assignment.rows[0].id]), { code: '23514' });
    await pool.query('UPDATE resident_assignments SET ended_on = $1 WHERE id = $2', ['2026-02-01', assignment.rows[0].id]);
    await pool.query("UPDATE beds SET status = 'maintenance' WHERE id = $1", [bedA]);
    await assert.rejects(assign(otherResident, roomA, bedA), { code: '23514' });
    await pool.query("UPDATE beds SET status = 'vacant' WHERE id = $1", [bedA]);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(`INSERT INTO resident_assignments
        (organization_id, property_id, resident_id, room_id, bed_id, joined_on, rent, deposit)
        VALUES ($1, $2, $3, $4, $5, '2026-02-01', 1000, 500)`, [orgA, propertyA, otherResident, roomA, bedA]);
      const maintenance = assert.rejects(pool.query("UPDATE beds SET status = 'maintenance' WHERE id = $1", [bedA]), { code: '23514' });
      await client.query('COMMIT');
      await maintenance;
    } finally {
      client.release();
    }
    assert.equal((await pool.query('SELECT count(*)::int AS count FROM resident_assignments WHERE bed_id = $1', [bedA])).rows[0].count, 2);
    await pool.query("UPDATE resident_assignments SET ended_on = '2026-03-01' WHERE bed_id = $1 AND ended_on IS NULL", [bedA]);
    const maintenanceClient = await pool.connect();
    try {
      await maintenanceClient.query('BEGIN');
      await maintenanceClient.query("UPDATE beds SET status = 'maintenance' WHERE id = $1", [bedA]);
      const blockedAssignment = assert.rejects(assign(otherResident, roomA, bedA), { code: '23514' });
      await maintenanceClient.query('COMMIT');
      await blockedAssignment;
    } finally {
      maintenanceClient.release();
    }

    await assert.rejects(pool.query(`INSERT INTO resident_stays (property_id, organization_id, subject, resident_id)
      VALUES ($1, $2, 'different-subject', $3)`, [propertyA, orgA, residentA]), { code: '23503' });
    await pool.query(`INSERT INTO resident_stays (property_id, organization_id, subject, resident_id)
      VALUES ($1, $2, 'subject-a', $3)`, [propertyA, orgA, residentA]);
  } finally {
    if (pool) await pool.end();
    if (created) await control.query(`DROP SCHEMA "${schema}" CASCADE`);
    await control.end();
  }
});
