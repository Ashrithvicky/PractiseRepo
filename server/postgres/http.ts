import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type pg from 'pg';

type AsyncHandler = (req: Request, res: Response, next: NextFunction) => Promise<void>;

export function asyncHandler(handler: AsyncHandler): RequestHandler {
  return (req, res, next) => {
    handler(req, res, next).catch(next);
  };
}

export function parseId(value: string): number | null {
  if (!/^[1-9][0-9]*$/.test(value)) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) ? id : null;
}

export interface AuthUser {
  id: number;
  name: string;
  email: string;
  role: 'owner' | 'tenant' | 'superadmin' | 'platformowner';
  phone: string | null;
  tenantId?: number;
}

export function userFrom(res: Response): AuthUser {
  return res.locals.user as AuthUser;
}

export class HttpError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function text(value: unknown, max: number): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.trim().length <= max;
}

export function money(value: unknown, allowZero = false): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value <= 9999999999.99 &&
    (allowZero ? value >= 0 : value > 0) && Math.abs(value * 100 - Math.round(value * 100)) < 1e-7;
}

export function isoDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export async function transaction<T>(pool: pg.Pool, work: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    if (error instanceof Error && 'code' in error && error.code === '23505') {
      throw new HttpError(409, 'The requested record conflicts with existing data');
    }
    throw error;
  } finally {
    client.release();
  }
}

export async function audit(client: pg.PoolClient, user: AuthUser, action: string, ip: string | undefined): Promise<void> {
  await client.query('INSERT INTO audit_logs (user_id, action, details, ip, created_at) VALUES ($1, $2, $3, $4, $5)',
    [user.id, action, '', ip ?? '', new Date().toISOString()]);
}
