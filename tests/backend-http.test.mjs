import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBackendApp } from '../server-next/app.ts';
import { InvalidAccessToken } from '../server-next/identity.ts';
import { createDevelopmentPool } from '../server-next/database.ts';

test('development database URLs cannot override the local host through query parameters', async () => {
  const pool = createDevelopmentPool('postgresql://staydesk@127.0.0.1:55432/staydesk_dev');
  await pool.end();
  assert.throws(() => createDevelopmentPool('postgresql://staydesk@127.0.0.1/staydesk_dev?host=example.com'));
  assert.throws(() => createDevelopmentPool('postgresql://staydesk@127.0.0.1/staydesk_dev?host=%2Ftmp'));
});

test('database-free backend protects session and does not report itself ready', async () => {
  const app = createBackendApp(async (token) => {
    if (token === 'invalid') throw new InvalidAccessToken();
    if (token === 'unavailable') throw new Error('provider unavailable');
    return { subject: 'verified-user' };
  });
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const url = `http://127.0.0.1:${server.address().port}`;
  try {
    assert.equal((await fetch(`${url}/api/health`)).status, 200);
    assert.equal((await fetch(`${url}/api/ready`)).status, 503);
    assert.equal((await fetch(`${url}/api/session`)).status, 401);
    assert.equal((await fetch(`${url}/api/session`, { headers: { Authorization: 'Basic secret' } })).status, 401);
    assert.equal((await fetch(`${url}/api/session`, { headers: { Authorization: 'Bearer invalid' } })).status, 401);
    assert.equal((await fetch(`${url}/api/session`, { headers: { Authorization: 'Bearer unavailable' } })).status, 503);
    const response = await fetch(`${url}/api/session`, { headers: { Authorization: 'Bearer valid' } });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { subject: 'verified-user' });
    assert.equal((await fetch(`${url}/api/properties`, { headers: { Authorization: 'Bearer valid' } })).status, 503);
    const options = { headers: { Authorization: 'Bearer valid' } };
    assert.equal((await fetch(`${url}/api/properties/123/notices`, options)).status, 503);
    assert.equal((await fetch(`${url}/api/properties/123/notices`, { ...options, method: 'POST' })).status, 503);
    assert.equal((await fetch(`${url}/api/properties/123/expenses`, options)).status, 503);
    assert.equal((await fetch(`${url}/api/properties/123/expenses`, { ...options, method: 'POST' })).status, 503);
    assert.equal((await fetch(`${url}/api/properties/123/expenses/456`, { ...options, method: 'DELETE' })).status, 503);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test('expense endpoints reject malformed IDs and fail closed during database outages', async () => {
  const unavailable = async () => { throw new Error('test database outage'); };
  const storage = { listExpenses: unavailable, createExpense: unavailable, deleteExpense: unavailable };
  const server = createBackendApp(async () => ({ subject: 'verified-user' }), storage).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}/api/properties`;
  const valid = '4d0b5430-8155-4902-9f23-4f151db4e173';
  const headers = { Authorization: 'Bearer valid', 'Content-Type': 'application/json' };
  const request = (property, method, expense = '') => fetch(`${base}/${property}/expenses${expense}`, {
    method, headers, ...(method === 'POST' ? { body: JSON.stringify({ category: 'Test', amount: 10, date: '2026-02-28', note: 'Test' }) } : {}),
  });
  try {
    for (const method of ['GET', 'POST', 'DELETE']) {
      assert.equal((await request('invalid', method, method === 'DELETE' ? `/${valid}` : '')).status, 400);
      assert.equal((await request(valid, method, method === 'DELETE' ? `/${valid}` : '')).status, 503);
    }
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test('notice endpoints reject bad IDs and fail closed during database outages', async () => {
  const unavailable = async () => { throw new Error('test database outage'); };
  const storage = { listNotices: unavailable, createNotice: unavailable };
  const server = createBackendApp(async () => ({ subject: 'verified-user' }), storage).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}/api/properties`;
  const headers = { Authorization: 'Bearer valid', 'Content-Type': 'application/json' };
  const request = (id, method) => fetch(`${base}/${id}/notices`, {
    method, headers, ...(method === 'POST' ? { body: JSON.stringify({ title: 'Test', message: 'Test', priority: 'normal' }) } : {}),
  });
  try {
    assert.equal((await request('invalid', 'GET')).status, 400);
    assert.equal((await request('invalid', 'POST')).status, 400);
    const valid = '4d0b5430-8155-4902-9f23-4f151db4e173';
    assert.equal((await request(valid, 'GET')).status, 503);
    assert.equal((await request(valid, 'POST')).status, 503);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});
