import express from 'express';
import { asyncHandler, parseId, userFrom } from './http.ts';
import type { ApplicationReadPersistence } from './readPersistence.ts';

export function createPropertiesRouter(persistence: ApplicationReadPersistence): express.Router {
  const router = express.Router();
  router.get('/', asyncHandler(async (_req, res) => {
    res.json(await persistence.listProperties(userFrom(res)));
  }));
  router.get('/:propertyId/rooms', asyncHandler(async (req, res) => {
    const user = userFrom(res);
    const propertyId = parseId(req.params.propertyId);
    if (!propertyId || user.role === 'tenant') {
      res.status(403).json({ error: 'Access denied to this property' });
      return;
    }
    const rooms = await persistence.listManagedRooms(user, propertyId);
    if (!rooms) {
      res.status(403).json({ error: 'Access denied to this property' });
      return;
    }
    res.json(rooms.map((room) => ({ ...room, vacant: room.capacity - room.occupied })));
  }));
  return router;
}
