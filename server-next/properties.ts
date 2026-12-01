import type pg from 'pg';
import { accessiblePropertyPredicate } from './propertyScope.ts';
import type { PropertyView } from './storage.ts';

const accessibleProperties = `
  SELECT p.id, p.organization_id, p.name, p.city
  FROM properties p
  WHERE ${accessiblePropertyPredicate}
`;

export async function listAccessibleProperties(pool: pg.Pool, subject: string) {
  const result = await pool.query<PropertyView>(`${accessibleProperties} ORDER BY p.name, p.id`, [subject]);
  return result.rows;
}

export async function findAccessibleProperty(pool: pg.Pool, subject: string, propertyId: string) {
  const result = await pool.query<PropertyView>(`${accessibleProperties} AND p.id = $2`, [subject, propertyId]);
  return result.rows[0] ?? null;
}
