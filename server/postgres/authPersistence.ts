import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import type pg from 'pg';
import { audit, type AuthUser, transaction } from './http.ts';
import { AuthPersistenceError, type AuthPersistence, type AuthIdentity, type TenantProfile, type AuthMe } from './authContract.ts';
import { managedPropertyScope } from './scope.ts';

import { SESSION_SECONDS } from './sessionPolicy.ts';

export class PostgresAuthPersistence implements AuthPersistence {
  private readonly pool: pg.Pool;

  constructor(pool: pg.Pool) {
    this.pool = pool;
  }

  async signIn(email: string, password: string, ip?: string): Promise<{ tokenId: string; user: AuthIdentity }> {
    const tokenId = randomUUID();
    const now = Math.floor(Date.now() / 1000);
    const account = await transaction(this.pool, async (client) => {
      const result = await client.query<AuthUser & { password_hash: string }>(
        'SELECT id, name, email, password_hash, role, phone FROM users WHERE lower(email) = lower($1) FOR UPDATE',
        [email.trim()],
      );
      const found = result.rows[0];
      if (!found || !await bcrypt.compare(password, found.password_hash)) {
        throw new AuthPersistenceError('invalid-credentials');
      }
      await client.query('INSERT INTO auth_sessions (id, user_id, expires_at) VALUES ($1, $2, $3)',
        [tokenId, found.id, now + SESSION_SECONDS]);
      await audit(client, found, 'USER_SIGN_IN', ip);
      return found;
    });

    let tenantId: number | undefined;
    let propertyIds: number[] = [];
    if (account.role === 'tenant') {
      const tenant = await this.pool.query<{ id: number; property_id: number }>(
        "SELECT id, property_id FROM tenants WHERE user_id = $1 ORDER BY (status = 'active') DESC, id LIMIT 1", [account.id],
      );
      tenantId = tenant.rows[0]?.id;
      if (tenant.rows[0]) propertyIds = [tenant.rows[0].property_id];
    } else if (account.role === 'owner') {
      const properties = await this.pool.query<{ id: number }>(
        'SELECT id FROM properties WHERE owner_id = $1 ORDER BY id', [account.id],
      );
      propertyIds = properties.rows.map(({ id }) => id);
    }

    const { password_hash: _passwordHash, ...user } = account;
    return { tokenId, user: { ...user, tenantId, propertyIds } };
  }

  async authenticate(tokenId: string, userId: number, now: number): Promise<AuthUser | null> {
    const result = await this.pool.query<AuthUser>(`
      SELECT u.id, u.name, u.email, u.role, u.phone
      FROM auth_sessions s JOIN users u ON u.id = s.user_id
      WHERE s.id = $1 AND s.user_id = $2 AND s.expires_at > $3`, [tokenId, userId, now]);
    const user = result.rows[0];
    if (!user) return null;
    if (user.role === 'tenant') {
      const tenant = await this.pool.query<{ id: number }>(
        "SELECT id FROM tenants WHERE user_id = $1 ORDER BY (status = 'active') DESC, id LIMIT 1", [user.id],
      );
      user.tenantId = tenant.rows[0]?.id;
    }
    return user;
  }

  async signOut(sessionId: string, userId: number): Promise<void> {
    await this.pool.query('DELETE FROM auth_sessions WHERE id = $1 AND user_id = $2', [sessionId, userId]);
  }

  async updateProfile(user: AuthUser, sessionId: string, profile: TenantProfile, ip?: string): Promise<void> {
    await transaction(this.pool, async (client) => {
      const session = await client.query<{ role: string }>(`SELECT u.role FROM users u JOIN auth_sessions s ON s.user_id = u.id
        WHERE u.id = $1 AND s.id = $2 AND s.expires_at > $3 FOR UPDATE OF u, s`,
      [user.id, sessionId, Math.floor(Date.now() / 1000)]);
      if (!session.rows[0] || session.rows[0].role !== user.role) throw new AuthPersistenceError('forbidden');
      const tenants = user.role === 'tenant'
        ? (await client.query<{ id: number }>('SELECT id FROM tenants WHERE user_id = $1 FOR UPDATE', [user.id])).rows
        : [];
      const hasEmergency = Object.prototype.hasOwnProperty.call(profile, 'emergencyPhone');
      if (tenants.length > 1 || (hasEmergency && user.role === 'tenant' && tenants.length !== 1)) {
        throw new AuthPersistenceError('conflict');
      }
      await client.query('UPDATE users SET name = $1, phone = $2 WHERE id = $3', [profile.name, profile.phone, user.id]);
      if (tenants.length === 1) {
        await client.query('UPDATE tenants SET name = $1, phone = $2 WHERE id = $3 AND user_id = $4',
          [profile.name, profile.phone, tenants[0].id, user.id]);
        if (hasEmergency) {
          await client.query('UPDATE tenants SET emergency_phone = $1 WHERE id = $2 AND user_id = $3',
            [profile.emergencyPhone ?? null, tenants[0].id, user.id]);
        }
      }
      await audit(client, user, 'USER_PROFILE_UPDATED', ip);
    });
  }

  async changePassword(
    user: AuthUser, sessionId: string, currentPassword: string, newPassword: string, ip?: string,
  ): Promise<void> {
    await transaction(this.pool, async (client) => {
      const result = await client.query<{ password_hash: string }>(`SELECT u.password_hash FROM users u
        JOIN auth_sessions s ON s.user_id = u.id WHERE u.id = $1 AND s.id = $2 AND s.expires_at > $3 FOR UPDATE OF u, s`,
      [user.id, sessionId, Math.floor(Date.now() / 1000)]);
      if (!result.rows[0]) throw new AuthPersistenceError('forbidden');
      if (!await bcrypt.compare(currentPassword, result.rows[0].password_hash)) {
        throw new AuthPersistenceError('incorrect-password');
      }
      const passwordHash = await bcrypt.hash(newPassword, 10);
      await client.query('UPDATE users SET password_hash = $1 WHERE id = $2', [passwordHash, user.id]);
      await client.query('DELETE FROM auth_sessions WHERE user_id = $1', [user.id]);
      await audit(client, user, 'USER_PASSWORD_CHANGED', ip);
    });
  }

  async getMe(user: AuthUser): Promise<AuthMe> {
    if (user.role === 'tenant') {
      const tenant = await this.pool.query(`SELECT t.*, t.rent::float8 AS rent, t.deposit::float8 AS deposit,
        r.room_number, b.bed_number, p.name AS property_name, p.address AS property_address
        FROM tenants t JOIN rooms r ON r.id = t.room_id JOIN beds b ON b.id = t.bed_id
        JOIN properties p ON p.id = t.property_id WHERE t.user_id = $1 ORDER BY (t.status = 'active') DESC, t.id LIMIT 1`, [user.id]);
      return { tenantDetails: tenant.rows[0] ?? null, properties: [] };
    }
    const properties = await this.pool.query(
      `SELECT p.* FROM properties p WHERE ${managedPropertyScope('p', '$1', '$2')} ORDER BY p.id`,
      [user.role, user.id],
    );
    return { tenantDetails: null, properties: properties.rows };
  }
}
