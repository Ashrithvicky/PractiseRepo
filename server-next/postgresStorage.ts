import pg from 'pg';
import { latestMigrationVersion } from './database.ts';
import { findAccessibleProperty, listAccessibleProperties } from './properties.ts';
import { createManagedRoom, listManagedRooms } from './rooms.ts';
import { createNotice, listNotices } from './notices.ts';
import { createExpense, deleteExpense, listExpenses } from './expenses.ts';
import { DuplicateRoomNumber, type BackendStorage } from './storage.ts';

export function createPostgresStorage(pool: pg.Pool): BackendStorage {
  return {
    async isReady() {
      const result = await pool.query('SELECT version FROM staydesk_schema_migrations WHERE version = $1', [latestMigrationVersion]);
      return result.rowCount === 1;
    },
    listProperties: (subject) => listAccessibleProperties(pool, subject),
    findProperty: (subject, propertyId) => findAccessibleProperty(pool, subject, propertyId),
    listRooms: (subject, propertyId) => listManagedRooms(pool, subject, propertyId),
    async createRoom(subject, propertyId, room) {
      try {
        return await createManagedRoom(pool, subject, propertyId, room);
      } catch (error) {
        if (error instanceof pg.DatabaseError && error.constraint === 'rooms_property_id_room_number_key') {
          throw new DuplicateRoomNumber();
        }
        throw error;
      }
    },
    listNotices: (subject, propertyId) => listNotices(pool, subject, propertyId),
    createNotice: (subject, propertyId, notice) => createNotice(pool, subject, propertyId, notice),
    listExpenses: (subject, propertyId, period) => listExpenses(pool, subject, propertyId, period),
    createExpense: (subject, propertyId, expense) => createExpense(pool, subject, propertyId, expense),
    deleteExpense: (subject, propertyId, expenseId) => deleteExpense(pool, subject, propertyId, expenseId),
  };
}
