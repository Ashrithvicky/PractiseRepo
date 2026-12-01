import type pg from 'pg';
import { managedPropertyPredicate } from './propertyScope.ts';
import type { ExpenseView, NewExpense } from './storage.ts';

export async function listExpenses(pool: pg.Pool, subject: string, propertyId: string, period: string | null) {
  const result = await pool.query<{ expenses: ExpenseView[] }>(`
    SELECT COALESCE((
      SELECT json_agg(json_build_object(
        'id', e.id, 'property_id', e.property_id, 'category', e.category,
        'amount', e.amount, 'date', to_char(e.date, 'YYYY-MM-DD'),
        'note', e.note, 'created_at', e.created_at
      ) ORDER BY e.date DESC, e.id DESC)
      FROM expenses e WHERE e.property_id = p.id
        AND ($3::text IS NULL OR (
          e.date >= ($3 || '-01')::date AND e.date < ($3 || '-01')::date + interval '1 month'
        ))
    ), '[]'::json) AS expenses
    FROM properties p WHERE p.id = $2 AND ${managedPropertyPredicate}
  `, [subject, propertyId, period]);
  return result.rows[0]?.expenses ?? null;
}

export async function createExpense(pool: pg.Pool, subject: string, propertyId: string, expense: NewExpense) {
  const result = await pool.query<{ id: string }>(`
    WITH inserted AS (
      INSERT INTO expenses (property_id, category, amount, date, note)
      SELECT p.id, $3, $4, $5, $6 FROM properties p
      WHERE p.id = $2 AND ${managedPropertyPredicate}
      RETURNING id, property_id
    ), audited AS (
      INSERT INTO expense_audit (expense_id, property_id, subject, action)
      SELECT id, property_id, $1, 'created' FROM inserted
      RETURNING expense_id
    )
    SELECT expense_id AS id FROM audited
  `, [subject, propertyId, expense.category, expense.amount, expense.date, expense.note]);
  return result.rows[0]?.id ?? null;
}

export async function deleteExpense(pool: pg.Pool, subject: string, propertyId: string, expenseId: string) {
  const result = await pool.query<{ id: string }>(`
    WITH deleted AS (
      DELETE FROM expenses e USING properties p
      WHERE p.id = $2 AND e.property_id = p.id AND e.id = $3 AND ${managedPropertyPredicate}
      RETURNING e.id, e.property_id
    ), audited AS (
      INSERT INTO expense_audit (expense_id, property_id, subject, action)
      SELECT id, property_id, $1, 'deleted' FROM deleted
      RETURNING expense_id
    )
    SELECT expense_id AS id FROM audited
  `, [subject, propertyId, expenseId]);
  return result.rowCount === 1;
}
