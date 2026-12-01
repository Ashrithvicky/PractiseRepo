import express from 'express';
import { asyncHandler, HttpError, isoDate, money, parseId, text, userFrom } from './http.ts';
import type { ResidentFields, WritePersistence } from './writePersistence.ts';

function residentFields(body: Record<string, unknown>): ResidentFields {
  const optional = (snake: string, camel: string, max: number): string => {
    const value = body[snake] ?? body[camel];
    if (value === undefined || value === null) return '';
    if (typeof value !== 'string' || value.length > max) throw new HttpError(400, 'Invalid resident details');
    return value.trim();
  };
  if (!text(body.name, 150) || !text(body.phone, 30) || !money(body.rent) ||
      (body.deposit !== undefined && !money(body.deposit, true))) throw new HttpError(400, 'Invalid resident details');
  const share = body.share_contact ?? body.shareContact ?? false;
  if (share !== true && share !== false && share !== 0 && share !== 1) throw new HttpError(400, 'Invalid resident details');
  return {
    name: body.name.trim(), phone: body.phone.trim(), email: optional('email', 'email', 254) || null,
    idType: optional('id_type', 'idType', 100) || 'Not recorded', idDetail: optional('id_detail', 'idDetail', 200),
    emergencyName: optional('emergency_name', 'emergencyName', 150),
    emergencyPhone: optional('emergency_phone', 'emergencyPhone', 30), shareContact: share ? 1 : 0,
    rent: body.rent, deposit: body.deposit ?? 0,
  };
}

export function createOccupancyRouter(persistence: WritePersistence): express.Router {
  const router = express.Router();
  router.post('/properties', asyncHandler(async (req, res) => {
    const user = userFrom(res);
    const { name, address, city, ownerId } = req.body || {};
    if (user.role === 'tenant') throw new HttpError(403, 'Insufficient permissions');
    if (!text(name, 150) || (address !== undefined && typeof address !== 'string') ||
        (city !== undefined && typeof city !== 'string') ||
        (ownerId !== undefined && (!Number.isSafeInteger(ownerId) || ownerId <= 0))) {
      throw new HttpError(400, 'Invalid property details');
    }
    const id = await persistence.createProperty(user, name.trim(), address ?? '', city ?? '', ownerId, req.ip);
    res.status(201).json({ id, message: 'Property created successfully' });
  }));
  router.post('/properties/:propertyId/rooms', asyncHandler(async (req, res) => {
    const user = userFrom(res);
    const propertyId = parseId(req.params.propertyId);
    const { roomNumber, floor, capacity, rentPerBed, roomType, hasBathroom } = req.body || {};
    if (!propertyId || !text(roomNumber, 50) || !Number.isInteger(floor) ||
        !Number.isInteger(capacity) || capacity < 1 || capacity > 12 || !money(rentPerBed, true) ||
        !text(roomType, 50) || typeof hasBathroom !== 'boolean') throw new HttpError(400, 'Invalid room details');
    const id = await persistence.createRoom(user, propertyId, {
      roomNumber: roomNumber.trim(), floor, capacity, rentPerBed, roomType: roomType.trim(), hasBathroom,
    }, req.ip);
    res.status(201).json({ id, message: 'Room created successfully with beds' });
  }));
  router.delete('/rooms/:id', asyncHandler(async (req, res) => {
    const user = userFrom(res);
    const id = parseId(req.params.id);
    if (!id) throw new HttpError(404, 'Room not found');
    await persistence.deleteRoom(user, id, req.ip);
    res.json({ message: 'Room deleted successfully' });
  }));
  router.post('/properties/:propertyId/tenants', asyncHandler(async (req, res) => {
    const user = userFrom(res);
    const propertyId = parseId(req.params.propertyId);
    const body = req.body || {};
    if (!propertyId ||
        !Number.isSafeInteger(body.roomId) || body.roomId <= 0 || !Number.isSafeInteger(body.bedId) || body.bedId <= 0 ||
        !isoDate(body.joinedDate)) {
      throw new HttpError(400, 'Invalid resident details');
    }
    const fields = residentFields(body);
    if (body.createPortalAccount) throw new HttpError(503, 'Tenant portal account provisioning is not available yet.');
    const id = await persistence.addTenant(user, propertyId, body.roomId, body.bedId, fields, body.joinedDate, req.ip);
    res.status(201).json({ id, message: 'Tenant added and assigned successfully' });
  }));
  router.put('/tenants/:id', asyncHandler(async (req, res) => {
    const user = userFrom(res);
    const id = parseId(req.params.id);
    if (!id) throw new HttpError(404, 'Tenant not found');
    const fields = residentFields(req.body || {});
    await persistence.updateTenant(user, id, fields, req.ip);
    res.json({ message: 'Tenant updated successfully' });
  }));
  router.post('/tenants/:id/:action(checkout|restore)', asyncHandler(async (req, res) => {
    const user = userFrom(res);
    const id = parseId(req.params.id);
    const action = req.params.action as 'checkout' | 'restore';
    if (!id) throw new HttpError(404, 'Tenant not found');
    const checkoutDate = req.body?.checkoutDate || new Date().toISOString().slice(0, 10);
    if (action === 'checkout' && !isoDate(checkoutDate)) throw new HttpError(400, 'Invalid checkout date');
    await persistence.changeTenantStay(user, id, action, checkoutDate, req.ip);
    res.json({ message: action === 'checkout' ? 'Tenant checked out and bed freed successfully' : 'Tenant restored successfully' });
  }));
  return router;
}
