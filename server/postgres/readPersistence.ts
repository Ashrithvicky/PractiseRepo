import type pg from 'pg';
import type { AuthUser } from './http.ts';
import { managedPropertyScope } from './scope.ts';

export type PersistenceRow = Record<string, unknown>;
export type ManagerReadKind = 'tenants' | 'payments' | 'expenses' | 'complaints' | 'reminders';

export interface ReminderRow extends PersistenceRow {
  rent: number;
  paid_amount: number;
  phone: string;
  name: string;
  room_number: string;
  property_name: string;
}

export interface ManagedRoom extends PersistenceRow {
  capacity: number;
  occupied: number;
}

export interface ExpenseTotal extends PersistenceRow {
  category: string;
  cat_total: number;
}

export interface TenantPortalDetails extends PersistenceRow {
  rent: number;
  paid: number;
}

export interface PlatformStats extends PersistenceRow {
  properties: number;
  owners: number;
  tenants: number;
  beds: number;
  occupied: number;
}

export interface SummaryTotals {
  expected: number;
  deposits: number;
  outstanding: number;
  collected: number;
  expenses: ExpenseTotal[];
  totalBeds: number;
  occupiedBeds: number;
}

export interface BackupExport {
  properties: PersistenceRow[];
  rooms: PersistenceRow[];
  beds: PersistenceRow[];
  tenants: PersistenceRow[];
  payments: PersistenceRow[];
  expenses: PersistenceRow[];
}

export interface ApplicationReadPersistence {
  listProperties(user: AuthUser): Promise<PersistenceRow[]>;
  listManagedRooms(user: AuthUser, propertyId: number): Promise<ManagedRoom[] | null>;
  canAccessProperty(user: AuthUser, propertyId: number, managementOnly: boolean): Promise<boolean>;
  listManagerTenants(user: AuthUser, propertyId: number, period: string): Promise<PersistenceRow[]>;
  listManagerPayments(user: AuthUser, propertyId: number, period: string): Promise<PersistenceRow[]>;
  listManagerExpenses(user: AuthUser, propertyId: number, period: string): Promise<PersistenceRow[]>;
  listManagerComplaints(user: AuthUser, propertyId: number): Promise<PersistenceRow[]>;
  listManagerReminders(user: AuthUser, propertyId: number, period: string): Promise<ReminderRow[]>;
  listPropertyNotices(user: AuthUser, propertyId: number): Promise<PersistenceRow[]>;
  getPropertySummary(user: AuthUser, propertyId: number, period: string): Promise<SummaryTotals>;
  getTenantPortalDetails(userId: number, period: string): Promise<TenantPortalDetails | null>;
  listRoommates(userId: number): Promise<PersistenceRow[]>;
  listTenantPayments(userId: number, tenantId: number): Promise<PersistenceRow[]>;
  listTenantComplaints(userId: number, tenantId: number): Promise<PersistenceRow[]>;
  listTenantRequests(userId: number, tenantId: number): Promise<PersistenceRow[]>;
  getPaymentReceipt(user: AuthUser, paymentId: number): Promise<PersistenceRow | null>;
  getPlatformStats(user: AuthUser): Promise<PlatformStats>;
  listAuditEvents(user: AuthUser): Promise<PersistenceRow[]>;
  exportBackup(user: AuthUser, propertyId: number | null): Promise<BackupExport>;
}

const managerScope = `EXISTS (
  SELECT 1 FROM properties scope_property
  WHERE scope_property.id = $1 AND ${managedPropertyScope('scope_property', '$2', '$3')}
)`;

export class PostgresApplicationReadPersistence implements ApplicationReadPersistence {
  private readonly pool: pg.Pool;

  constructor(pool: pg.Pool) {
    this.pool = pool;
  }

  async listProperties(user: AuthUser): Promise<PersistenceRow[]> {
    const result = await this.pool.query(`
      SELECT p.*, u.name AS owner_name, u.email AS owner_email,
        (SELECT count(*)::int FROM rooms r WHERE r.property_id = p.id) AS room_count,
        (SELECT count(*)::int FROM tenants t WHERE t.property_id = p.id AND t.status = 'active') AS active_tenants
      FROM properties p JOIN users u ON p.owner_id = u.id
      WHERE ${managedPropertyScope('p', '$1', '$2')}
        OR ($1 = 'tenant' AND EXISTS (SELECT 1 FROM tenants t WHERE t.property_id = p.id AND t.user_id = $2 AND t.status = 'active'))
      ORDER BY p.id`, [user.role, user.id]);
    return result.rows;
  }

  async listManagedRooms(user: AuthUser, propertyId: number): Promise<ManagedRoom[] | null> {
    const allowed = await this.pool.query(
      `SELECT p.id FROM properties p WHERE p.id = $1 AND ${managedPropertyScope('p', '$2', '$3')}`,
      [propertyId, user.role, user.id],
    );
    if (!allowed.rowCount) return null;
    const result = await this.pool.query<ManagedRoom>(`
      SELECT r.id, r.property_id, r.room_number, r.floor, r.capacity, r.rent_per_bed::float8 AS rent_per_bed,
        r.room_type, r.has_bathroom, r.created_at,
        COALESCE((SELECT count(*)::int FROM beds b WHERE b.room_id = r.id AND b.status = 'occupied'), 0) AS occupied,
        COALESCE((SELECT json_agg(json_build_object(
          'id', b.id, 'room_id', b.room_id, 'bed_number', b.bed_number, 'status', b.status,
          'tenant_id', t.id, 'tenant_name', t.name, 'tenant_phone', t.phone, 'tenant_status', t.status
        ) ORDER BY b.bed_number) FROM beds b LEFT JOIN tenants t ON t.bed_id = b.id AND t.status = 'active'
          WHERE b.room_id = r.id), '[]'::json) AS beds
      FROM rooms r JOIN properties p ON p.id = r.property_id
      WHERE p.id = $1 AND ${managedPropertyScope('p', '$2', '$3')}
      ORDER BY r.floor, r.room_number, r.id`, [propertyId, user.role, user.id]);
    return result.rows;
  }

  async canAccessProperty(user: AuthUser, propertyId: number, managementOnly: boolean): Promise<boolean> {
    const result = await this.pool.query(`
      SELECT 1 FROM properties p WHERE p.id = $1 AND (
        ${managedPropertyScope('p', '$2', '$3')}
        OR ($4 = false AND $2 = 'tenant' AND EXISTS (
          SELECT 1 FROM tenants t WHERE t.property_id = p.id AND t.user_id = $3 AND t.status = 'active'
        ))
      )`, [propertyId, user.role, user.id, managementOnly]);
    return result.rowCount === 1;
  }

  async listManagerTenants(user: AuthUser, propertyId: number, period: string): Promise<PersistenceRow[]> {
    const result = await this.pool.query(`
      SELECT t.*, t.rent::float8 AS rent, t.deposit::float8 AS deposit, r.room_number, b.bed_number,
        (SELECT COALESCE(sum(p.amount), 0)::float8 FROM payments p WHERE p.tenant_id = t.id AND p.period = $4) AS current_month_paid
      FROM tenants t JOIN rooms r ON r.id = t.room_id JOIN beds b ON b.id = t.bed_id
      WHERE t.property_id = $1 AND ${managerScope} ORDER BY t.status, r.room_number, b.bed_number`,
    [propertyId, user.role, user.id, period]);
    return result.rows;
  }

  async listManagerPayments(user: AuthUser, propertyId: number, period: string): Promise<PersistenceRow[]> {
    const result = await this.pool.query(`
      SELECT p.*, p.amount::float8 AS amount, t.name AS tenant_name, t.phone AS tenant_phone, r.room_number, b.bed_number
      FROM payments p JOIN tenants t ON t.id = p.tenant_id JOIN rooms r ON r.id = t.room_id JOIN beds b ON b.id = t.bed_id
      WHERE p.property_id = $1 AND ${managerScope} AND (p.period = $4 OR $4 = '')
      ORDER BY p.date DESC, p.id DESC`, [propertyId, user.role, user.id, period]);
    return result.rows;
  }

  async listManagerExpenses(user: AuthUser, propertyId: number, period: string): Promise<PersistenceRow[]> {
    const result = await this.pool.query(`
      SELECT e.*, e.amount::float8 AS amount FROM expenses e
      WHERE e.property_id = $1 AND ${managerScope} AND (substring(e.date, 1, 7) = $4 OR $4 = '')
      ORDER BY e.date DESC, e.id DESC`, [propertyId, user.role, user.id, period]);
    return result.rows;
  }

  async listManagerComplaints(user: AuthUser, propertyId: number): Promise<PersistenceRow[]> {
    const result = await this.pool.query(`
      SELECT c.*, t.name AS tenant_name, t.phone AS tenant_phone, r.room_number
      FROM complaints c JOIN tenants t ON t.id = c.tenant_id JOIN rooms r ON r.id = t.room_id
      WHERE c.property_id = $1 AND ${managerScope} ORDER BY c.status, c.created_at DESC`,
    [propertyId, user.role, user.id]);
    return result.rows;
  }

  async listManagerReminders(user: AuthUser, propertyId: number, period: string): Promise<ReminderRow[]> {
    const result = await this.pool.query<ReminderRow>(`
      SELECT t.*, t.rent::float8 AS rent, t.deposit::float8 AS deposit, r.room_number, b.bed_number, p.name AS property_name,
        COALESCE((SELECT sum(pay.amount)::float8 FROM payments pay WHERE pay.tenant_id = t.id AND pay.period = $4), 0) AS paid_amount
      FROM tenants t JOIN rooms r ON r.id = t.room_id JOIN beds b ON b.id = t.bed_id JOIN properties p ON p.id = t.property_id
      WHERE t.property_id = $1 AND t.status = 'active' AND ${managerScope} ORDER BY r.room_number`,
    [propertyId, user.role, user.id, period]);
    return result.rows;
  }

  async listPropertyNotices(user: AuthUser, propertyId: number): Promise<PersistenceRow[]> {
    const result = await this.pool.query(`
      SELECT n.* FROM notices n JOIN properties p ON p.id = n.property_id
      WHERE n.property_id = $1 AND (${managedPropertyScope('p', '$2', '$3')}
        OR ($2 = 'tenant' AND EXISTS (SELECT 1 FROM tenants t WHERE t.user_id = $3 AND t.property_id = p.id AND t.status = 'active')))
      ORDER BY n.created_at DESC, n.id DESC`, [propertyId, user.role, user.id]);
    return result.rows;
  }

  async getPropertySummary(user: AuthUser, propertyId: number, period: string): Promise<SummaryTotals> {
    const args = [propertyId, user.role, user.id, period];
    const totals = await this.pool.query(`
      SELECT COALESCE(sum(t.rent),0)::float8 AS expected, COALESCE(sum(t.deposit),0)::float8 AS deposits,
        COALESCE(sum(GREATEST(0, t.rent - COALESCE((SELECT sum(p.amount) FROM payments p
          WHERE p.tenant_id = t.id AND p.period = $4),0))),0)::float8 AS outstanding
      FROM tenants t WHERE t.property_id = $1 AND t.status = 'active' AND ${managerScope}`, args);
    const collected = await this.pool.query(`SELECT COALESCE(sum(p.amount),0)::float8 AS amount FROM payments p
      WHERE p.property_id = $1 AND p.period = $4 AND ${managerScope}`, args);
    const expenses = await this.pool.query<ExpenseTotal>(`SELECT category, sum(amount)::float8 AS cat_total FROM expenses e
      WHERE e.property_id = $1 AND substring(e.date,1,7) = $4 AND ${managerScope} GROUP BY category`, args);
    const beds = await this.pool.query(`SELECT count(*)::int AS total,
      count(*) FILTER (WHERE b.status = 'occupied')::int AS occupied FROM beds b JOIN rooms r ON r.id = b.room_id
      WHERE r.property_id = $1 AND ${managerScope}`, args.slice(0, 3));
    return {
      expected: totals.rows[0].expected,
      deposits: totals.rows[0].deposits,
      outstanding: totals.rows[0].outstanding,
      collected: collected.rows[0].amount,
      expenses: expenses.rows,
      totalBeds: beds.rows[0].total,
      occupiedBeds: beds.rows[0].occupied,
    };
  }

  async getTenantPortalDetails(userId: number, period: string): Promise<TenantPortalDetails | null> {
    const result = await this.pool.query<TenantPortalDetails>(`
      SELECT t.*, t.rent::float8 AS rent, t.deposit::float8 AS deposit, r.room_number, r.floor, r.capacity, r.room_type,
        b.bed_number, p.name AS property_name, p.address AS property_address, p.city AS property_city,
        COALESCE((SELECT sum(pay.amount)::float8 FROM payments pay WHERE pay.tenant_id = t.id AND pay.period = $2),0) AS paid
      FROM tenants t JOIN rooms r ON r.id = t.room_id JOIN beds b ON b.id = t.bed_id JOIN properties p ON p.id = t.property_id
      WHERE t.user_id = $1 ORDER BY (t.status = 'active') DESC, t.id LIMIT 1`, [userId, period]);
    return result.rows[0] ?? null;
  }

  async listRoommates(userId: number): Promise<PersistenceRow[]> {
    const result = await this.pool.query(`
      SELECT t.id, t.name, t.share_contact, CASE WHEN t.share_contact = 1 THEN t.phone ELSE NULL END AS phone, b.bed_number
      FROM tenants t JOIN beds b ON b.id = t.bed_id
      WHERE t.status = 'active' AND t.user_id IS DISTINCT FROM $1 AND EXISTS (
        SELECT 1 FROM tenants me WHERE me.user_id = $1 AND me.status = 'active'
          AND me.room_id = t.room_id AND me.property_id = t.property_id
      ) ORDER BY b.bed_number`, [userId]);
    return result.rows;
  }

  async listTenantPayments(userId: number, tenantId: number): Promise<PersistenceRow[]> {
    const result = await this.pool.query(`
      SELECT pay.*, pay.amount::float8 AS amount, r.room_number, b.bed_number, p.name AS property_name
      FROM payments pay JOIN tenants t ON t.id = pay.tenant_id JOIN rooms r ON r.id = t.room_id
      JOIN beds b ON b.id = t.bed_id JOIN properties p ON p.id = pay.property_id
      WHERE t.user_id = $1 AND t.id = $2 ORDER BY pay.date DESC, pay.id DESC`, [userId, tenantId]);
    return result.rows;
  }

  async listTenantComplaints(userId: number, tenantId: number): Promise<PersistenceRow[]> {
    const result = await this.pool.query(`SELECT c.* FROM complaints c JOIN tenants t ON t.id = c.tenant_id
      WHERE t.user_id = $1 AND t.id = $2 ORDER BY c.created_at DESC`, [userId, tenantId]);
    return result.rows;
  }

  async listTenantRequests(userId: number, tenantId: number): Promise<PersistenceRow[]> {
    const result = await this.pool.query(`SELECT r.* FROM stay_requests r JOIN tenants t ON t.id = r.tenant_id
      WHERE t.user_id = $1 AND t.id = $2 ORDER BY r.created_at DESC, r.id DESC`, [userId, tenantId]);
    return result.rows;
  }

  async getPaymentReceipt(user: AuthUser, paymentId: number): Promise<PersistenceRow | null> {
    const result = await this.pool.query(`
      SELECT pay.*, pay.amount::float8 AS amount, t.name AS tenant_name, t.phone AS tenant_phone,
        t.rent::float8 AS monthly_rent, r.room_number, b.bed_number,
        p.name AS property_name, p.address AS property_address, p.city AS property_city
      FROM payments pay JOIN tenants t ON t.id = pay.tenant_id JOIN rooms r ON r.id = t.room_id
      JOIN beds b ON b.id = t.bed_id JOIN properties p ON p.id = pay.property_id
      WHERE pay.id = $1 AND (${managedPropertyScope('p', '$2', '$3')}
        OR ($2 = 'tenant' AND t.user_id = $3 AND t.id = $4))`,
    [paymentId, user.role, user.id, user.tenantId ?? null]);
    return result.rows[0] ?? null;
  }

  async getPlatformStats(user: AuthUser): Promise<PlatformStats> {
    const result = await this.pool.query<PlatformStats>(`
      SELECT (SELECT count(*)::int FROM properties p WHERE ${managedPropertyScope('p', '$1', '$2')}) AS properties,
        (SELECT count(*)::int FROM users u JOIN organization_memberships member ON member.user_id = u.id
          JOIN organization_memberships manager ON manager.organization_id = member.organization_id
          WHERE manager.user_id = $2 AND $1 = 'superadmin' AND u.role = 'owner') AS owners,
        (SELECT count(*)::int FROM tenants t JOIN properties p ON p.id = t.property_id
          WHERE t.status = 'active' AND ${managedPropertyScope('p', '$1', '$2')}) AS tenants,
        (SELECT count(*)::int FROM beds b JOIN rooms r ON r.id = b.room_id JOIN properties p ON p.id = r.property_id
          WHERE ${managedPropertyScope('p', '$1', '$2')}) AS beds,
        (SELECT count(*)::int FROM beds b JOIN rooms r ON r.id = b.room_id JOIN properties p ON p.id = r.property_id
          WHERE b.status = 'occupied' AND ${managedPropertyScope('p', '$1', '$2')}) AS occupied`,
    [user.role, user.id]);
    return result.rows[0];
  }

  async listAuditEvents(user: AuthUser): Promise<PersistenceRow[]> {
    const result = await this.pool.query(`SELECT a.*, u.name AS user_name, u.email AS user_email, u.role AS user_role
      FROM audit_logs a JOIN users u ON u.id = a.user_id
      WHERE $1 = 'superadmin' AND EXISTS (
        SELECT 1 FROM organization_memberships manager
        JOIN organization_memberships member ON member.organization_id = manager.organization_id
        WHERE manager.user_id = $2 AND member.user_id = u.id
      ) ORDER BY a.created_at DESC, a.id DESC LIMIT 100`, [user.role, user.id]);
    return result.rows;
  }

  async exportBackup(user: AuthUser, propertyId: number | null): Promise<BackupExport> {
    const args = [propertyId, user.role, user.id];
    const scope = `($1::int IS NULL OR p.id = $1) AND ${managedPropertyScope('p', '$2', '$3')}`;
    const properties = await this.pool.query(`SELECT p.* FROM properties p WHERE ${scope}`, args);
    const rooms = await this.pool.query(`SELECT r.*, r.rent_per_bed::float8 AS rent_per_bed
      FROM rooms r JOIN properties p ON p.id = r.property_id WHERE ${scope}`, args);
    const beds = await this.pool.query(`SELECT b.* FROM beds b JOIN rooms r ON r.id = b.room_id
      JOIN properties p ON p.id = r.property_id WHERE ${scope}`, args);
    const tenants = await this.pool.query(`SELECT t.*, t.rent::float8 AS rent, t.deposit::float8 AS deposit
      FROM tenants t JOIN properties p ON p.id = t.property_id WHERE ${scope}`, args);
    const payments = await this.pool.query(`SELECT pay.*, pay.amount::float8 AS amount
      FROM payments pay JOIN properties p ON p.id = pay.property_id WHERE ${scope}`, args);
    const expenses = await this.pool.query(`SELECT e.*, e.amount::float8 AS amount
      FROM expenses e JOIN properties p ON p.id = e.property_id WHERE ${scope}`, args);
    return {
      properties: properties.rows, rooms: rooms.rows, beds: beds.rows,
      tenants: tenants.rows, payments: payments.rows, expenses: expenses.rows,
    };
  }
}
