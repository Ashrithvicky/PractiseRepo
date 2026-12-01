import type pg from 'pg';
import { transaction } from './http.ts';

export async function assignExistingDemoOrganization(pool: pg.Pool): Promise<void> {
  await transaction(pool, async (client) => {
    await client.query('LOCK TABLE users, organizations, organization_memberships, properties IN SHARE ROW EXCLUSIVE MODE');
    const accounts = await client.query<{ id: number; role: string }>(`
      SELECT id, role FROM users WHERE
        (lower(email) = 'owner@staydesk.in' AND role = 'owner')
        OR (lower(email) = 'superadmin@staydesk.in' AND role = 'superadmin')
      ORDER BY role`);
    if (accounts.rows.length !== 2) throw new Error('Expected demo owner and super-admin accounts were not found.');
    const ids = accounts.rows.map((account) => account.id);
    const memberships = await client.query<{ organization_id: number }>(
      'SELECT organization_id FROM organization_memberships WHERE user_id = ANY($1::int[])', [ids]);
    let organizationId: number;
    if (memberships.rows.length === 0) {
      const created = await client.query<{ id: number }>("INSERT INTO organizations (name) VALUES ('Demo PG') RETURNING id");
      organizationId = created.rows[0].id;
      await client.query('INSERT INTO organization_memberships (user_id, organization_id) SELECT unnest($1::int[]), $2',
        [ids, organizationId]);
    } else if (memberships.rows.length === 2 &&
      memberships.rows[0].organization_id === memberships.rows[1].organization_id) {
      organizationId = memberships.rows[0].organization_id;
    } else {
      throw new Error('Demo accounts have inconsistent organization assignments; no changes were made.');
    }
    const conflicting = await client.query(`SELECT 1 FROM properties WHERE owner_id = ANY($1::int[])
      AND organization_id IS NOT NULL AND organization_id <> $2 LIMIT 1`, [ids, organizationId]);
    if (conflicting.rowCount) throw new Error('Demo properties belong to another organization; no changes were made.');
    await client.query(`UPDATE properties SET organization_id = $1
      WHERE owner_id = ANY($2::int[]) AND organization_id IS NULL`, [organizationId, ids]);
  });
}
