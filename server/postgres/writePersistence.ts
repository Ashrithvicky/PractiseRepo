import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import { audit, HttpError, transaction, type AuthUser } from './http.ts';
import { lockManagedProperty } from './scope.ts';

export interface ResidentFields {
  name: string;
  phone: string;
  email: string | null;
  idType: string;
  idDetail: string;
  emergencyName: string;
  emergencyPhone: string;
  shareContact: number;
  rent: number;
  deposit: number;
}

export interface RoomInput {
  roomNumber: string;
  floor: number;
  capacity: number;
  rentPerBed: number;
  roomType: string;
  hasBathroom: boolean;
}

export type PaymentMethod = 'UPI' | 'Cash' | 'Bank transfer' | 'Cheque' | 'Other';
export type NoticePriority = 'normal' | 'high' | 'urgent';
export type ComplaintStatus = 'pending' | 'in_progress' | 'resolved';
export type ComplaintPriority = 'low' | 'medium' | 'high' | 'urgent';
export type StayRequestType = 'Bed Change' | 'Room Change' | 'Visitor' | 'Move Out';

export interface WritePersistence {
  createProperty(user: AuthUser, name: string, address: string, city: string, ownerId: number | undefined, ip?: string): Promise<number>;
  createRoom(user: AuthUser, propertyId: number, input: RoomInput, ip?: string): Promise<number>;
  deleteRoom(user: AuthUser, roomId: number, ip?: string): Promise<void>;
  addTenant(user: AuthUser, propertyId: number, roomId: number, bedId: number, fields: ResidentFields, joinedDate: string, ip?: string): Promise<number>;
  updateTenant(user: AuthUser, tenantId: number, fields: ResidentFields, ip?: string): Promise<void>;
  changeTenantStay(user: AuthUser, tenantId: number, action: 'checkout' | 'restore', checkoutDate: string, ip?: string): Promise<void>;
  recordPayment(user: AuthUser, propertyId: number, tenantId: number, period: string, amount: number, date: string,
    method: PaymentMethod, ref: string | null | undefined, receiptNo: string, ip?: string): Promise<number>;
  addExpense(user: AuthUser, propertyId: number, category: string, amount: number, date: string, note: string, ip?: string): Promise<number>;
  deleteExpense(user: AuthUser, expenseId: number, ip?: string): Promise<void>;
  postNotice(user: AuthUser, propertyId: number, title: string, message: string, priority: NoticePriority, ip?: string): Promise<number>;
  updateComplaint(user: AuthUser, complaintId: number, status: ComplaintStatus, resolutionNote: string, ip?: string): Promise<void>;
  submitComplaint(user: AuthUser, title: string, description: string, category: string, priority: ComplaintPriority, ip?: string): Promise<number>;
  submitRequest(user: AuthUser, requestType: StayRequestType, title: string, description: string, targetDate: string | null, ip?: string): Promise<number>;
}

export class PostgresWritePersistence implements WritePersistence {
  private readonly pool: pg.Pool;

  constructor(pool: pg.Pool) {
    this.pool = pool;
  }

  async createProperty(user: AuthUser, name: string, address: string, city: string, ownerId: number | undefined, ip?: string): Promise<number> {
    return transaction(this.pool, async (client) => {
      const owner = user.role === 'superadmin' && ownerId ? ownerId : user.id;
      if (user.role === 'superadmin') {
        const membership = await client.query(`SELECT 1 FROM organization_memberships manager
          JOIN organization_memberships target ON target.organization_id = manager.organization_id
          JOIN users u ON u.id = target.user_id
          WHERE manager.user_id = $1 AND target.user_id = $2 AND u.role IN ('owner', 'superadmin')`,
        [user.id, owner]);
        if (!membership.rowCount) throw new HttpError(403, 'Access denied to this organization');
      }
      const result = await client.query<{ id: number }>(
        `INSERT INTO properties (name, address, city, owner_id, created_at, organization_id)
         VALUES ($1,$2,$3,$4,$5,(SELECT organization_id FROM organization_memberships WHERE user_id = $4)) RETURNING id`,
        [name, address, city, owner, new Date().toISOString()]);
      await audit(client, user, 'CREATE_PROPERTY', ip);
      return result.rows[0].id;
    });
  }

  async createRoom(user: AuthUser, propertyId: number, input: RoomInput, ip?: string): Promise<number> {
    return transaction(this.pool, async (client) => {
      await lockManagedProperty(client, user, propertyId);
      const result = await client.query<{ id: number }>(`INSERT INTO rooms
        (property_id, room_number, floor, capacity, rent_per_bed, room_type, has_bathroom, created_at)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
      [propertyId, input.roomNumber, input.floor, input.capacity, input.rentPerBed, input.roomType,
        input.hasBathroom ? 1 : 0, new Date().toISOString()]);
      const roomId = result.rows[0].id;
      await client.query(`INSERT INTO beds (room_id, bed_number)
        SELECT $1, chr(64 + number) FROM generate_series(1, $2::int) number`, [roomId, input.capacity]);
      await audit(client, user, 'CREATE_ROOM', ip);
      return roomId;
    });
  }

  async deleteRoom(user: AuthUser, roomId: number, ip?: string): Promise<void> {
    await transaction(this.pool, async (client) => {
      const room = await client.query<{ property_id: number }>('SELECT property_id FROM rooms WHERE id = $1', [roomId]);
      if (!room.rows[0]) throw new HttpError(404, 'Room not found');
      await lockManagedProperty(client, user, room.rows[0].property_id);
      const locked = await client.query('SELECT id FROM rooms WHERE id = $1 AND property_id = $2 FOR UPDATE',
        [roomId, room.rows[0].property_id]);
      if (!locked.rowCount) throw new HttpError(404, 'Room not found');
      const tenants = await client.query<{ active: boolean; history: boolean }>(`SELECT
        EXISTS (SELECT 1 FROM tenants WHERE room_id = $1 AND status = 'active') AS active,
        EXISTS (SELECT 1 FROM tenants WHERE room_id = $1) AS history`, [roomId]);
      if (tenants.rows[0].active) throw new HttpError(400, 'Cannot delete a room with active tenants');
      if (tenants.rows[0].history) throw new HttpError(409, 'Cannot delete a room with tenant history');
      await client.query('DELETE FROM rooms WHERE id = $1', [roomId]);
      await audit(client, user, 'DELETE_ROOM', ip);
    });
  }

  async addTenant(
    user: AuthUser, propertyId: number, roomId: number, bedId: number, fields: ResidentFields, joinedDate: string, ip?: string,
  ): Promise<number> {
    return transaction(this.pool, async (client) => {
      await lockManagedProperty(client, user, propertyId);
      const bed = await client.query<{ status: string }>(`SELECT b.status FROM beds b JOIN rooms r ON r.id = b.room_id
        WHERE b.id = $1 AND b.room_id = $2 AND r.property_id = $3 FOR UPDATE OF b`, [bedId, roomId, propertyId]);
      if (!bed.rows[0] || bed.rows[0].status !== 'vacant') {
        throw new HttpError(400, 'Selected bed is already occupied or unavailable');
      }
      const inserted = await client.query<{ id: number }>(`INSERT INTO tenants
        (user_id, property_id, room_id, bed_id, name, phone, email, id_type, id_detail, emergency_name,
         emergency_phone, share_contact, rent, deposit, joined_date, created_at)
        VALUES (NULL,$1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) RETURNING id`,
      [propertyId, roomId, bedId, fields.name, fields.phone, fields.email, fields.idType, fields.idDetail,
        fields.emergencyName, fields.emergencyPhone, fields.shareContact, fields.rent, fields.deposit,
        joinedDate, new Date().toISOString()]);
      await client.query("UPDATE beds SET status = 'occupied' WHERE id = $1", [bedId]);
      await audit(client, user, 'ADD_TENANT', ip);
      return inserted.rows[0].id;
    });
  }

  async updateTenant(user: AuthUser, tenantId: number, fields: ResidentFields, ip?: string): Promise<void> {
    await transaction(this.pool, async (client) => {
      const tenant = await client.query<{ property_id: number }>('SELECT property_id FROM tenants WHERE id = $1', [tenantId]);
      if (!tenant.rows[0]) throw new HttpError(404, 'Tenant not found');
      await lockManagedProperty(client, user, tenant.rows[0].property_id);
      const locked = await client.query('SELECT id FROM tenants WHERE id = $1 AND property_id = $2 FOR UPDATE',
        [tenantId, tenant.rows[0].property_id]);
      if (!locked.rowCount) throw new HttpError(404, 'Tenant not found');
      await client.query(`UPDATE tenants SET name = $1, phone = $2, email = $3, rent = $4, deposit = $5,
        id_type = $6, id_detail = $7, emergency_name = $8, emergency_phone = $9, share_contact = $10 WHERE id = $11`,
      [fields.name, fields.phone, fields.email, fields.rent, fields.deposit, fields.idType, fields.idDetail,
        fields.emergencyName, fields.emergencyPhone, fields.shareContact, tenantId]);
      await audit(client, user, 'UPDATE_TENANT', ip);
    });
  }

  async changeTenantStay(user: AuthUser, tenantId: number, action: 'checkout' | 'restore', checkoutDate: string, ip?: string): Promise<void> {
    await transaction(this.pool, async (client) => {
      const scope = await client.query<{ property_id: number }>('SELECT property_id FROM tenants WHERE id = $1', [tenantId]);
      if (!scope.rows[0]) throw new HttpError(404, 'Tenant not found');
      await lockManagedProperty(client, user, scope.rows[0].property_id);
      const tenant = await client.query<{ user_id: number | null; bed_id: number; status: string }>(
        'SELECT user_id, bed_id, status FROM tenants WHERE id = $1 AND property_id = $2 FOR UPDATE',
        [tenantId, scope.rows[0].property_id]);
      const row = tenant.rows[0];
      if (!row) throw new HttpError(404, 'Tenant not found');
      const expectedStatus = action === 'checkout' ? 'active' : 'checkedout';
      if (row.status !== expectedStatus) throw new HttpError(404, 'Tenant not in expected state');
      const bed = await client.query<{ status: string }>('SELECT status FROM beds WHERE id = $1 FOR UPDATE', [row.bed_id]);
      if (action === 'restore' && bed.rows[0]?.status !== 'vacant') throw new HttpError(400, 'Original bed is no longer vacant');
      await client.query('UPDATE beds SET status = $1 WHERE id = $2',
        [action === 'checkout' ? 'vacant' : 'occupied', row.bed_id]);
      await client.query('UPDATE tenants SET status = $1, checkout_date = $2 WHERE id = $3',
        [action === 'checkout' ? 'checkedout' : 'active', action === 'checkout' ? checkoutDate : null, tenantId]);
      if (action === 'checkout' && row.user_id !== null) {
        await client.query('DELETE FROM auth_sessions WHERE user_id = $1', [row.user_id]);
      }
      await audit(client, user, action === 'checkout' ? 'CHECKOUT_TENANT' : 'RESTORE_TENANT', ip);
    });
  }

  async recordPayment(
    user: AuthUser, propertyId: number, tenantId: number, period: string, amount: number, date: string,
    method: PaymentMethod, ref: string | null | undefined, receiptNo: string, ip?: string,
  ): Promise<number> {
    return transaction(this.pool, async (client) => {
      await lockManagedProperty(client, user, propertyId);
      const tenant = await client.query('SELECT id FROM tenants WHERE id = $1 AND property_id = $2', [tenantId, propertyId]);
      if (!tenant.rowCount) throw new HttpError(404, 'Tenant not found');
      const result = await client.query<{ id: number }>(`INSERT INTO payments
        (property_id, tenant_id, period, amount, date, method, ref, receipt_no, created_at)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
      [propertyId, tenantId, period, amount, date, method, ref?.trim() || `TXN-${randomUUID()}`, receiptNo, new Date().toISOString()]);
      await audit(client, user, 'RECORD_PAYMENT', ip);
      return result.rows[0].id;
    });
  }

  async addExpense(user: AuthUser, propertyId: number, category: string, amount: number, date: string, note: string, ip?: string): Promise<number> {
    return transaction(this.pool, async (client) => {
      await lockManagedProperty(client, user, propertyId);
      const result = await client.query<{ id: number }>(
        'INSERT INTO expenses (property_id, category, amount, date, note, created_at) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id',
        [propertyId, category, amount, date, note, new Date().toISOString()]);
      await audit(client, user, 'ADD_EXPENSE', ip);
      return result.rows[0].id;
    });
  }

  async deleteExpense(user: AuthUser, expenseId: number, ip?: string): Promise<void> {
    await transaction(this.pool, async (client) => {
      const expense = await client.query<{ property_id: number }>('SELECT property_id FROM expenses WHERE id = $1 FOR UPDATE', [expenseId]);
      if (!expense.rows[0]) throw new HttpError(404, 'Expense not found');
      await lockManagedProperty(client, user, expense.rows[0].property_id);
      await client.query('DELETE FROM expenses WHERE id = $1', [expenseId]);
      await audit(client, user, 'DELETE_EXPENSE', ip);
    });
  }

  async postNotice(user: AuthUser, propertyId: number, title: string, message: string, priority: NoticePriority, ip?: string): Promise<number> {
    return transaction(this.pool, async (client) => {
      await lockManagedProperty(client, user, propertyId);
      const result = await client.query<{ id: number }>(
        'INSERT INTO notices (property_id, title, message, priority, created_at) VALUES ($1,$2,$3,$4,$5) RETURNING id',
        [propertyId, title, message, priority, new Date().toISOString()]);
      await audit(client, user, 'CREATE_NOTICE', ip);
      return result.rows[0].id;
    });
  }

  async updateComplaint(user: AuthUser, complaintId: number, status: ComplaintStatus, resolutionNote: string, ip?: string): Promise<void> {
    await transaction(this.pool, async (client) => {
      const complaint = await client.query<{ property_id: number }>(
        'SELECT property_id FROM complaints WHERE id = $1 FOR UPDATE', [complaintId]);
      if (!complaint.rows[0]) throw new HttpError(404, 'Complaint not found');
      await lockManagedProperty(client, user, complaint.rows[0].property_id);
      await client.query('UPDATE complaints SET status = $1, resolution_note = $2, updated_at = $3 WHERE id = $4',
        [status, resolutionNote, new Date().toISOString(), complaintId]);
      await audit(client, user, 'UPDATE_COMPLAINT', ip);
    });
  }

  async submitComplaint(user: AuthUser, title: string, description: string, category: string, priority: ComplaintPriority, ip?: string): Promise<number> {
    return transaction(this.pool, async (client) => {
      const result = await client.query<{ id: number }>(`INSERT INTO complaints
        (property_id, tenant_id, title, description, category, priority, created_at)
        SELECT property_id, id, $3, $4, $5, $6, $7 FROM tenants
        WHERE id = $1 AND user_id = $2 AND status = 'active' FOR SHARE RETURNING id`,
      [user.tenantId ?? null, user.id, title, description, category, priority, new Date().toISOString()]);
      if (!result.rows[0]) throw new HttpError(404, 'Stay not found');
      await audit(client, user, 'CREATE_COMPLAINT', ip);
      return result.rows[0].id;
    });
  }

  async submitRequest(user: AuthUser, requestType: StayRequestType, title: string, description: string, targetDate: string | null, ip?: string): Promise<number> {
    return transaction(this.pool, async (client) => {
      const result = await client.query<{ id: number }>(`INSERT INTO stay_requests
        (property_id, tenant_id, request_type, title, description, target_date, created_at)
        SELECT property_id, id, $3, $4, $5, $6, $7 FROM tenants
        WHERE id = $1 AND user_id = $2 AND status = 'active' FOR SHARE RETURNING id`,
      [user.tenantId ?? null, user.id, requestType, title, description, targetDate, new Date().toISOString()]);
      if (!result.rows[0]) throw new HttpError(404, 'Stay not found');
      await audit(client, user, 'CREATE_REQUEST', ip);
      return result.rows[0].id;
    });
  }
}
