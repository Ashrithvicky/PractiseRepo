import type { NewExpense, NewNotice, NewRoom } from './storage.ts';

export function parseNewRoom(input: unknown): NewRoom | null {
  if (!input || typeof input !== 'object') return null;
  const data = input as Record<string, unknown>;
  if (typeof data.roomNumber !== 'string' || !data.roomNumber.trim() || data.roomNumber.trim().length > 50 ||
      typeof data.floor !== 'number' || !Number.isInteger(data.floor) || data.floor < -2147483648 || data.floor > 2147483647 ||
      typeof data.capacity !== 'number' || !Number.isInteger(data.capacity) || data.capacity < 1 || data.capacity > 12 ||
      typeof data.rentPerBed !== 'number' || !Number.isFinite(data.rentPerBed) ||
      data.rentPerBed < 0 || data.rentPerBed > 99999999.99 || !/^\d+(\.\d{1,2})?$/.test(String(data.rentPerBed)) ||
      typeof data.roomType !== 'string' || !data.roomType.trim() || data.roomType.trim().length > 50 ||
      typeof data.hasBathroom !== 'boolean') return null;
  return {
    roomNumber: data.roomNumber.trim(),
    floor: data.floor,
    capacity: data.capacity,
    rentPerBed: data.rentPerBed,
    roomType: data.roomType.trim(),
    hasBathroom: data.hasBathroom,
  };
}

export function parseNewNotice(input: unknown): NewNotice | null {
  if (!input || typeof input !== 'object') return null;
  const data = input as Record<string, unknown>;
  if (typeof data.title !== 'string' || !data.title.trim() || data.title.trim().length > 200 ||
      typeof data.message !== 'string' || !data.message.trim() || data.message.trim().length > 4000 ||
      (data.priority !== 'normal' && data.priority !== 'high' && data.priority !== 'urgent')) return null;
  return { title: data.title.trim(), message: data.message.trim(), priority: data.priority };
}

export function isExpensePeriod(value: string): boolean {
  return /^(?!0000)\d{4}-(0[1-9]|1[0-2])$/.test(value);
}

export function parseNewExpense(input: unknown): NewExpense | null {
  if (!input || typeof input !== 'object') return null;
  const data = input as Record<string, unknown>;
  if (typeof data.category !== 'string' || !data.category.trim() || data.category.trim().length > 100 ||
      typeof data.amount !== 'number' || !Number.isFinite(data.amount) ||
      data.amount <= 0 || data.amount > 99999999.99 || !/^\d+(\.\d{1,2})?$/.test(String(data.amount)) ||
      typeof data.date !== 'string' || !/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(data.date) ||
      typeof data.note !== 'string' || !data.note.trim() || data.note.trim().length > 1000) return null;
  const parsedDate = new Date(`${data.date}T00:00:00.000Z`);
  if (!Number.isFinite(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== data.date) return null;
  return { category: data.category.trim(), amount: data.amount, date: data.date, note: data.note.trim() };
}
