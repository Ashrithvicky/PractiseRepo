import type pg from 'pg';
import { HttpError, type AuthUser } from './http.ts';

export function managedPropertyScope(propertyAlias: string, roleParameter: string, userParameter: string): string {
  return `((${roleParameter} = 'owner' AND ${propertyAlias}.owner_id = ${userParameter})
    OR (${roleParameter} = 'superadmin' AND EXISTS (
      SELECT 1 FROM organization_memberships manager
      WHERE manager.user_id = ${userParameter} AND manager.organization_id = ${propertyAlias}.organization_id
    )))`;
}

export async function lockManagedProperty(client: pg.PoolClient, user: AuthUser, propertyId: number): Promise<void> {
  if (user.role === 'tenant') throw new HttpError(403, 'Access denied to this property');
  const result = await client.query(`SELECT p.id FROM properties p
    WHERE p.id = $1 AND ${managedPropertyScope('p', '$2', '$3')} FOR NO KEY UPDATE OF p`, [propertyId, user.role, user.id]);
  if (!result.rowCount) throw new HttpError(403, 'Access denied to this property');
}
