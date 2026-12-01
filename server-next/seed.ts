import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import type pg from 'pg';
import { createDevelopmentPool, migrate } from './database.ts';

export async function seedDemoData(pool: pg.Pool): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('LOCK TABLE organizations IN SHARE ROW EXCLUSIVE MODE');
    const existing = await client.query<{ present: boolean }>('SELECT EXISTS (SELECT 1 FROM organizations) AS present');
    if (existing.rows[0].present) throw new Error('Database already contains organizations; synthetic seed refused.');

    const organization = randomUUID();
    const property = randomUUID();
    const room = randomUUID();
    const bed = randomUUID();
    const resident = randomUUID();
    const assignment = randomUUID();
    await client.query('INSERT INTO organizations (id, name) VALUES ($1, $2)', [organization, 'Example Organization']);
    await client.query('INSERT INTO properties (id, organization_id, name, city) VALUES ($1, $2, $3, $4)', [property, organization, 'Example Property', 'Example City']);
    await client.query('INSERT INTO organization_owners (organization_id, subject) VALUES ($1, $2)', [organization, 'staydesk-demo-owner']);
    await client.query(`INSERT INTO rooms (id, property_id, room_number, floor, capacity, rent_per_bed, room_type, has_bathroom)
      VALUES ($1, $2, '101', 1, 1, 6000, 'Standard', true)`, [room, property]);
    await client.query('INSERT INTO beds (id, room_id, bed_number) VALUES ($1, $2, $3)', [bed, room, 'A']);
    await client.query(`INSERT INTO residents (id, organization_id, property_id, subject, name, phone)
      VALUES ($1, $2, $3, 'staydesk-demo-resident', 'Example Resident', '9000000000')`, [resident, organization, property]);
    await client.query(`INSERT INTO resident_stays (organization_id, property_id, subject, resident_id)
      VALUES ($1, $2, 'staydesk-demo-resident', $3)`, [organization, property, resident]);
    await client.query(`INSERT INTO resident_assignments
      (id, organization_id, property_id, resident_id, room_id, bed_id, joined_on, rent, deposit)
      VALUES ($1, $2, $3, $4, $5, $6, '2026-01-01', 6000, 10000)`, [assignment, organization, property, resident, room, bed]);
    await client.query(`INSERT INTO rent_payments
      (organization_id, property_id, resident_id, assignment_id, period, amount, paid_on, method, reference, receipt_no)
      VALUES ($1, $2, $3, $4, '2026-01', 6000, '2026-01-05', 'Cash', 'synthetic-reference', 'synthetic-receipt')`,
    [organization, property, resident, assignment]);
    await client.query(`INSERT INTO resident_complaints (organization_id, property_id, resident_id, title, description)
      VALUES ($1, $2, $3, 'Example maintenance request', 'Synthetic test description')`, [organization, property, resident]);
    await client.query(`INSERT INTO resident_requests (organization_id, property_id, resident_id, request_type, title, description)
      VALUES ($1, $2, $3, 'Visitor', 'Example request', 'Synthetic test description')`, [organization, property, resident]);
    await client.query(`INSERT INTO notices (property_id, title, message, priority)
      VALUES ($1, 'Example notice', 'Synthetic test notice', 'normal')`, [property]);
    await client.query(`INSERT INTO expenses (property_id, category, amount, date, note)
      VALUES ($1, 'Example', 100, '2026-01-05', 'Synthetic test expense')`, [property]);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function main(): Promise<void> {
  if (process.env.NODE_ENV === 'production') throw new Error('Synthetic seeding is forbidden in production.');
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error('DATABASE_URL is required.');
  const pool = createDevelopmentPool(databaseUrl);
  try {
    if (new URL(databaseUrl).pathname !== '/staydesk_dev') {
      throw new Error('Synthetic seeding requires the dedicated staydesk_dev database.');
    }
    await migrate(pool);
    await seedDemoData(pool);
    console.log('Synthetic PostgreSQL data created. Keycloak accounts and UI integration are not configured.');
  } finally {
    await pool.end();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error: unknown) => {
    console.error('Unable to seed PostgreSQL:', error instanceof Error ? error.message : 'Unexpected error');
    process.exitCode = 1;
  });
}
