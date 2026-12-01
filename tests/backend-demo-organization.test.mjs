import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAppTestDatabase } from './postgres-test-helpers.mjs';
import { assignExistingDemoOrganization } from '../server/postgres/demoOrganization.ts';

test('existing synthetic demo accounts are assigned without touching unrelated properties', { skip: !process.env.STAYDESK_TEST_DATABASE_URL }, async () => {
  const db = await createAppTestDatabase();
  try {
    await db.pool.query('UPDATE properties SET organization_id = NULL');
    await db.pool.query('DELETE FROM organization_memberships');
    await db.pool.query('DELETE FROM organizations');
    const outsider = (await db.pool.query(`INSERT INTO users (name, email, password_hash, role, created_at)
      VALUES ('Other admin', 'unrelated@example.invalid', 'synthetic', 'owner', '2026-01-01') RETURNING id`)).rows[0].id;
    await db.pool.query(`INSERT INTO properties (name, owner_id, created_at) VALUES ('Unassigned', $1, '2026-01-01')`, [outsider]);
    await assignExistingDemoOrganization(db.pool);
    await assignExistingDemoOrganization(db.pool);
    const counts = (await db.pool.query(`SELECT
      (SELECT count(*)::int FROM organizations) AS organizations,
      (SELECT count(*)::int FROM organization_memberships) AS memberships,
      (SELECT count(*)::int FROM properties WHERE organization_id IS NOT NULL) AS assigned`)).rows[0];
    assert.deepEqual(counts, { organizations: 1, memberships: 2, assigned: 2 });
    assert.equal((await db.pool.query('SELECT organization_id FROM properties WHERE owner_id = $1', [outsider])).rows[0].organization_id, null);
    await db.pool.query("DELETE FROM organization_memberships WHERE user_id = (SELECT id FROM users WHERE role = 'superadmin')");
    await assert.rejects(assignExistingDemoOrganization(db.pool), /inconsistent organization assignments/);
    assert.equal((await db.pool.query('SELECT count(*)::int AS count FROM organizations')).rows[0].count, 1);
  } finally {
    await db.close();
  }
});
