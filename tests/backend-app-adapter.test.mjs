import { test } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { createAuthRouter } from '../server/postgres/auth.ts';
import { HttpError } from '../server/postgres/http.ts';
import { createPropertiesRouter } from '../server/postgres/properties.ts';
import { createOccupancyRouter } from '../server/postgres/occupancy.ts';
import { createApp } from '../server/postgres/app.ts';

test('authentication routes use the domain persistence port without a database client', async () => {
  const calls = [];
  const identity = { id: 7, name: 'Owner', email: 'owner@example.invalid', role: 'owner', phone: null, propertyIds: [3] };
  const persistence = {
    async signIn(email, password, ip) {
      calls.push(['signIn', email, password, ip]);
      return { tokenId: 'session-one', user: identity };
    },
    async authenticate(tokenId, userId, now) {
      calls.push(['authenticate', tokenId, userId, Number.isInteger(now)]);
      return { id: 7, name: 'Owner', email: 'owner@example.invalid', role: 'owner', phone: null };
    },
    async signOut(sessionId, userId) { calls.push(['signOut', sessionId, userId]); },
    async updateProfile(user, sessionId, profile, ip) { calls.push(['updateProfile', user.id, sessionId, profile, ip]); },
    async changePassword() { throw new Error('not expected'); },
    async getMe(user) { calls.push(['getMe', user.id]); return { tenantDetails: null, properties: [{ id: 3 }] }; },
  };
  const app = express();
  app.use(express.json());
  app.use('/api/auth', createAuthRouter(persistence, 'test-only-secret-not-for-production-use'));
  app.use((error, _req, res, _next) => {
    res.status(error instanceof HttpError ? error.status : 500).json({ error: error.message });
  });

  test('property routes use the read persistence port and retain management scope checks', async () => {
    const calls = [];
    const user = { id: 8, name: 'Owner', email: 'owner@example.invalid', role: 'owner', phone: null };
    const persistence = {
      async listProperties(forUser) {
        calls.push(['listProperties', forUser.id]);
        return [{ id: 4, name: 'Property' }];
      },
      async listManagedRooms(forUser, propertyId) {
        calls.push(['listManagedRooms', forUser.id, propertyId]);
        return null;
      },
    };
    const app = express();
    app.use((_req, res, next) => { res.locals.user = user; next(); });
    app.use('/api/properties', createPropertiesRouter(persistence));
    const server = app.listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    try {
      const base = `http://127.0.0.1:${server.address().port}/api/properties`;
      const properties = await fetch(base);
      assert.equal(properties.status, 200);
      assert.deepEqual(await properties.json(), [{ id: 4, name: 'Property' }]);
      const unauthorized = await fetch(`${base}/9/rooms`);
      assert.equal(unauthorized.status, 403);
      assert.deepEqual(calls, [['listProperties', 8], ['listManagedRooms', 8, 9]]);
    } finally {
      await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    }
  });

  test('occupancy routes dispatch validated writes through the domain persistence port', async () => {
    const calls = [];
    const user = { id: 8, name: 'Owner', email: 'owner@example.invalid', role: 'owner', phone: null };
    const persistence = {
      async createProperty(...args) { calls.push(args); return 42; },
    };
    const app = express();
    app.use(express.json());
    app.use((_req, res, next) => { res.locals.user = user; next(); });
    app.use(createOccupancyRouter(persistence));
    app.use((error, _req, res, _next) => {
      res.status(error instanceof HttpError ? error.status : 500).json({ error: error.message });
    });

    test('application accepts domain persistence adapters without a PostgreSQL pool', async () => {
      const app = createApp('test-only-secret-not-for-production-use', {
        auth: {}, reads: {}, writes: {},
      });
      const server = app.listen(0, '127.0.0.1');
      await new Promise((resolve) => server.once('listening', resolve));
      try {
        const response = await fetch(`http://127.0.0.1:${server.address().port}/api/health`);
        assert.equal(response.status, 200);
        assert.equal((await response.json()).name, 'StayDesk API');
      } finally {
        await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
      }
    });
    const server = app.listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    try {
      const response = await fetch(`http://127.0.0.1:${server.address().port}/properties`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Test Property' }),
      });
      assert.equal(response.status, 201);
      assert.deepEqual(await response.json(), { id: 42, message: 'Property created successfully' });
      assert.equal(calls[0][0].id, user.id);
      assert.deepEqual(calls[0].slice(1, 4), ['Test Property', '', '']);
    } finally {
      await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    }
  });
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  try {
    const base = `http://127.0.0.1:${server.address().port}/api/auth`;
    const login = await fetch(`${base}/sign-in`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'owner@example.invalid', password: 'a password' }),
    });
    assert.equal(login.status, 200);
    const session = await login.json();
    assert.deepEqual(session.user.propertyIds, [3]);
    const headers = { Authorization: `Bearer ${session.token}` };
    const me = await fetch(`${base}/me`, { headers });
    assert.equal(me.status, 200);
    assert.deepEqual((await me.json()).properties, [{ id: 3 }]);
    const profile = await fetch(`${base}/profile`, {
      method: 'PUT',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'New Owner', phone: '+1 123 456 7890' }),
    });
    assert.equal(profile.status, 200);
    assert.ok(calls.some(([name]) => name === 'authenticate'));
    assert.ok(calls.some(([name]) => name === 'getMe'));
    assert.ok(calls.some(([name, userId, sessionId]) => name === 'updateProfile' && userId === 7 && sessionId === 'session-one'));
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});
