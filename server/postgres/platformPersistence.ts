import type pg from 'pg';

export interface OrganizationSummary {
  id: number;
  name: string;
  superadmins: { id: number; name: string }[];
  admins: { id: number; name: string; clientCount: number }[];
}

export interface PlatformPersistence {
  listOrganizations(): Promise<OrganizationSummary[]>;
}

export class PostgresPlatformPersistence implements PlatformPersistence {
  private readonly pool: pg.Pool;

  constructor(pool: pg.Pool) {
    this.pool = pool;
  }

  async listOrganizations(): Promise<OrganizationSummary[]> {
    const result = await this.pool.query<OrganizationSummary>(`
      SELECT o.id, o.name,
        COALESCE((SELECT json_agg(json_build_object('id', u.id, 'name', u.name) ORDER BY u.name, u.id)
          FROM organization_memberships m JOIN users u ON u.id = m.user_id
          WHERE m.organization_id = o.id AND u.role = 'superadmin'), '[]'::json) AS superadmins,
        COALESCE((SELECT json_agg(json_build_object('id', u.id, 'name', u.name, 'clientCount',
            (SELECT count(*)::int FROM tenants t JOIN properties p ON p.id = t.property_id
             WHERE p.owner_id = u.id AND p.organization_id = o.id AND t.status = 'active'))
            ORDER BY u.name, u.id)
          FROM organization_memberships m JOIN users u ON u.id = m.user_id
          WHERE m.organization_id = o.id AND u.role = 'owner'), '[]'::json) AS admins
      FROM organizations o ORDER BY o.name, o.id`);
    return result.rows;
  }
}
