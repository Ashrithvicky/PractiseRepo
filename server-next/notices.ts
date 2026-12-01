import type pg from 'pg';
import { accessiblePropertyPredicate, managedPropertyPredicate } from './propertyScope.ts';
import type { NewNotice, NoticeView } from './storage.ts';

export async function listNotices(pool: pg.Pool, subject: string, propertyId: string) {
  const result = await pool.query<{ notices: NoticeView[] }>(`
    SELECT COALESCE((
      SELECT json_agg(json_build_object(
        'id', n.id, 'property_id', n.property_id, 'title', n.title, 'message', n.message,
        'priority', n.priority, 'created_at', n.created_at
      ) ORDER BY n.created_at DESC, n.id)
      FROM notices n WHERE n.property_id = p.id
    ), '[]'::json) AS notices
    FROM properties p WHERE p.id = $2 AND ${accessiblePropertyPredicate}
  `, [subject, propertyId]);
  return result.rows[0]?.notices ?? null;
}

export async function createNotice(pool: pg.Pool, subject: string, propertyId: string, notice: NewNotice) {
  const result = await pool.query<{ id: string }>(`
    INSERT INTO notices (property_id, title, message, priority)
    SELECT p.id, $3, $4, $5 FROM properties p
    WHERE p.id = $2 AND ${managedPropertyPredicate}
    RETURNING id
  `, [subject, propertyId, notice.title, notice.message, notice.priority]);
  return result.rows[0]?.id ?? null;
}
