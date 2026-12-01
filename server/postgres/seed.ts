import bcrypt from 'bcryptjs';
import type pg from 'pg';

export async function seedDemoData(pool: pg.Pool, now = new Date()): Promise<void> {
  const createdAt = now.toISOString();
  const period = createdAt.slice(0, 7);
  const date = createdAt.slice(0, 10);
  const ownerPassword = await bcrypt.hash('Owner@123', 10);
  const tenantPassword = await bcrypt.hash('Tenant@123', 10);
  const superPassword = await bcrypt.hash('SuperAdmin@123', 10);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('LOCK TABLE users IN SHARE ROW EXCLUSIVE MODE');
    const existing = await client.query<{ present: boolean }>('SELECT EXISTS (SELECT 1 FROM users) AS present');
    if (existing.rows[0].present) throw new Error('Database already contains users; synthetic seed refused.');
    const users = await client.query<{ id: number }>(`
      INSERT INTO users (name, email, password_hash, role, phone, created_at) VALUES
      ('Demo owner', 'owner@staydesk.in', $1, 'owner', '9000000001', $4),
      ('Demo resident', 'arun@staydesk.in', $2, 'tenant', '9000000002', $4),
      ('Second demo resident', 'second@staydesk.in', $2, 'tenant', '9000000003', $4),
      ('Demo super administrator', 'superadmin@staydesk.in', $3, 'superadmin', '9000000004', $4)
      RETURNING id`, [ownerPassword, tenantPassword, superPassword, createdAt]);
    const organization = await client.query<{ id: number }>(
      "INSERT INTO organizations (name) VALUES ('Demo PG') RETURNING id");
    await client.query('INSERT INTO organization_memberships (user_id, organization_id) VALUES ($1, $3), ($2, $3)',
      [users.rows[0].id, users.rows[3].id, organization.rows[0].id]);
    const properties = await client.query<{ id: number }>(`
      INSERT INTO properties (name, address, city, owner_id, created_at, organization_id) VALUES
      ('Demo Property', 'Example address', 'Example city', $1, $2, $3),
      ('Second Demo Property', 'Example address', 'Example city', $1, $2, $3)
      RETURNING id`, [users.rows[0].id, createdAt, organization.rows[0].id]);
    const rooms = await client.query<{ id: number }>(`
      INSERT INTO rooms (property_id, room_number, capacity, created_at) VALUES
      ($1, '101', 3, $3), ($2, '101', 2, $3) RETURNING id`,
    [properties.rows[0].id, properties.rows[1].id, createdAt]);
    const beds = await client.query<{ id: number }>(`
      INSERT INTO beds (room_id, bed_number, status) VALUES
      ($1, 'A', 'occupied'), ($1, 'B', 'occupied'), ($1, 'C', 'vacant'),
      ($2, 'A', 'vacant'), ($2, 'B', 'vacant') RETURNING id`,
    [rooms.rows[0].id, rooms.rows[1].id]);
    const tenants = await client.query<{ id: number }>(`
      INSERT INTO tenants (user_id, property_id, room_id, bed_id, name, phone, email, rent, deposit, joined_date, created_at)
      VALUES ($1, $3, $4, $5, 'Demo resident', '9000000002', 'arun@staydesk.in', 6000, 10000, $7, $8),
             ($2, $3, $4, $6, 'Second demo resident', '9000000003', 'second@staydesk.in', 6000, 10000, $7, $8)
      RETURNING id`, [users.rows[1].id, users.rows[2].id, properties.rows[0].id, rooms.rows[0].id,
      beds.rows[0].id, beds.rows[1].id, date, createdAt]);
    await client.query(`INSERT INTO payments (property_id, tenant_id, period, amount, date, method, ref, receipt_no, created_at)
      VALUES ($1, $2, $4, 6000, $5, 'Cash', 'synthetic-1', 'DEMO-1', $6),
             ($1, $3, $4, 3000, $5, 'UPI', 'synthetic-2', 'DEMO-2', $6)`,
    [properties.rows[0].id, tenants.rows[0].id, tenants.rows[1].id, period, date, createdAt]);
    await client.query(`INSERT INTO expenses (property_id, category, amount, date, note, created_at)
      VALUES ($1, 'Electricity', 100, $2, 'Synthetic expense', $3)`, [properties.rows[0].id, date, createdAt]);
    await client.query(`INSERT INTO complaints (property_id, tenant_id, title, description, created_at)
      VALUES ($1, $2, 'Example repair', 'Synthetic complaint', $3)`, [properties.rows[0].id, tenants.rows[0].id, createdAt]);
    await client.query(`INSERT INTO notices (property_id, title, message, created_at)
      VALUES ($1, 'Example notice', 'Synthetic notice', $2)`, [properties.rows[0].id, createdAt]);
    await client.query(`INSERT INTO stay_requests (property_id, tenant_id, request_type, title, description, created_at)
      VALUES ($1, $2, 'Visitor', 'Example visitor', 'Synthetic request', $3)`, [properties.rows[0].id, tenants.rows[0].id, createdAt]);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
