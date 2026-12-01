import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBackendApp } from '../server-next/app.ts';
import { DuplicateRoomNumber } from '../server-next/storage.ts';

test('HTTP API operates through a replaceable scoped storage adapter', async () => {
  const propertyId = 'c14fb2ba-7404-4fd8-86e7-5cf6e16b214a';
  const expenseId = '96794db8-19b0-4b9e-9b01-f516f8296382';
  const calls = [];
  const store = {
    async isReady() { return true; },
    async listProperties(subject) {
      calls.push(['listProperties', subject]);
      return [{ id: propertyId, organization_id: 'org', name: 'Test property', city: null }];
    },
    async findProperty() { return null; },
    async listRooms(subject, id) {
      calls.push(['listRooms', subject, id]);
      return subject === 'allowed' && id === propertyId ? [] : null;
    },
    async createRoom(subject, id, room) {
      calls.push(['createRoom', subject, id, room.roomNumber]);
      if (subject !== 'allowed' || id !== propertyId) return null;
      if (room.roomNumber === 'duplicate') throw new DuplicateRoomNumber();
      return 'c513d0be-8c59-4aeb-8e42-43c6f700ab58';
    },
    async listNotices() { return null; },
    async createNotice() { return null; },
    async listExpenses(subject, id, period) {
      calls.push(['listExpenses', subject, id, period]);
      return subject === 'allowed' && id === propertyId ? [] : null;
    },
    async createExpense(subject, id, expense) {
      calls.push(['createExpense', subject, id, expense.category]);
      return subject === 'allowed' && id === propertyId ? expenseId : null;
    },
    async deleteExpense(subject, id, expense) {
      calls.push(['deleteExpense', subject, id, expense]);
      return subject === 'allowed' && id === propertyId && expense === expenseId;
    },
  };
  const server = createBackendApp(async (token) => ({ subject: token }), store, async () => {})
    .listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const get = (url, token = 'allowed') => fetch(base + url, { headers: { Authorization: `Bearer ${token}` } });
  const postRoom = (token, roomNumber) => fetch(`${base}/properties/${propertyId}/rooms`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ roomNumber, floor: 1, capacity: 2, rentPerBed: 100, roomType: 'Non-AC', hasBathroom: true }),
  });
  try {
    assert.equal((await fetch(`${base}/ready`)).status, 200);
    assert.deepEqual(await (await get('/properties')).json(), [
      { id: propertyId, organization_id: 'org', name: 'Test property', city: null },
    ]);
    assert.deepEqual(await (await get(`/properties/${propertyId}/rooms`)).json(), []);
    assert.equal((await get(`/properties/${propertyId}/rooms`, 'other')).status, 404);
    assert.equal((await postRoom('allowed', '101')).status, 201);
    assert.equal((await postRoom('allowed', 'duplicate')).status, 409);
    assert.equal((await postRoom('other', '102')).status, 404);
    assert.deepEqual(await (await get(`/properties/${propertyId}/expenses?period=2026-02`)).json(), []);
    assert.equal((await fetch(`${base}/properties/${propertyId}/expenses`, {
      method: 'POST',
      headers: { Authorization: 'Bearer allowed', 'Content-Type': 'application/json' },
      body: JSON.stringify({ category: ' Electricity ', amount: 10, date: '2026-02-28', note: ' Bill ' }),
    })).status, 201);
    assert.equal((await fetch(`${base}/properties/${propertyId}/expenses/${expenseId}`, {
      method: 'DELETE', headers: { Authorization: 'Bearer allowed' },
    })).status, 204);
    assert.ok(calls.some(([method, subject, id, period]) =>
      method === 'listExpenses' && subject === 'allowed' && id === propertyId && period === '2026-02'));
    assert.ok(calls.some(([method, subject, id, category]) =>
      method === 'createExpense' && subject === 'allowed' && id === propertyId && category === 'Electricity'));
    assert.ok(calls.some(([method, subject, id, expense]) =>
      method === 'deleteExpense' && subject === 'allowed' && id === propertyId && expense === expenseId));
    assert.ok(calls.some(([method, subject, id]) => method === 'listRooms' && subject === 'other' && id === propertyId));
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});
