import type pg from 'pg';
import { managedPropertyPredicate } from './propertyScope.ts';
import type { NewRoom, RoomView } from './storage.ts';

export async function listManagedRooms(pool: pg.Pool, subject: string, propertyId: string) {
  const result = await pool.query<{ rooms: RoomView[] }>(`
    SELECT COALESCE((
      SELECT json_agg(json_build_object(
        'id', r.id, 'property_id', r.property_id, 'room_number', r.room_number,
        'floor', r.floor, 'capacity', r.capacity, 'rent_per_bed', r.rent_per_bed,
        'room_type', r.room_type, 'has_bathroom', r.has_bathroom, 'created_at', r.created_at,
        'beds', COALESCE((SELECT json_agg(json_build_object(
          'id', b.id, 'room_id', b.room_id, 'bed_number', b.bed_number,
          'status', CASE WHEN EXISTS (
            SELECT 1 FROM resident_assignments a WHERE a.bed_id = b.id AND a.ended_on IS NULL
          ) THEN 'occupied' ELSE b.status END
        ) ORDER BY b.bed_number) FROM beds b WHERE b.room_id = r.id), '[]'::json)
      ) ORDER BY r.floor, r.room_number, r.id)
      FROM rooms r WHERE r.property_id = p.id
    ), '[]'::json) AS rooms
    FROM properties p WHERE p.id = $2 AND ${managedPropertyPredicate}
  `, [subject, propertyId]);
  return result.rows[0]?.rooms ?? null;
}

export async function createManagedRoom(pool: pg.Pool, subject: string, propertyId: string, room: NewRoom) {
  const result = await pool.query<{ id: string }>(`
    WITH inserted AS (
      INSERT INTO rooms (property_id, room_number, floor, capacity, rent_per_bed, room_type, has_bathroom)
      SELECT p.id, $3, $4, $5, $6, $7, $8 FROM properties p
      WHERE p.id = $2 AND ${managedPropertyPredicate}
      RETURNING id, capacity
    ), inserted_beds AS (
      INSERT INTO beds (room_id, bed_number)
      SELECT inserted.id, chr(64 + bed_number)
      FROM inserted CROSS JOIN generate_series(1, inserted.capacity) AS bed_number
    )
    SELECT id FROM inserted
  `, [subject, propertyId, room.roomNumber, room.floor, room.capacity, room.rentPerBed, room.roomType, room.hasBathroom]);
  return result.rows[0]?.id ?? null;
}
