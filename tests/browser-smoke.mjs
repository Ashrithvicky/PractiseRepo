import assert from 'node:assert/strict';
import { once } from 'node:events';
import { resolve } from 'node:path';
import { test } from 'node:test';
import express from 'express';
import { chromium } from 'playwright';
import { createApp } from '../server/postgres/app.ts';
import { createPostgresPersistence } from '../server/postgres/persistence.ts';
import { createAppTestDatabase } from './postgres-test-helpers.mjs';

test('built web interfaces read live PostgreSQL data with role isolation', { timeout: 90_000 }, async (t) => {
  const db = await createAppTestDatabase();
  t.after(() => db.close());
  await db.pool.query(`INSERT INTO users (name, email, password_hash, role, created_at)
    SELECT 'Browser test owner', 'browser-owner@example.invalid', password_hash, 'platformowner', created_at
    FROM users WHERE email = 'superadmin@staydesk.in'`);
  await db.pool.query("UPDATE organizations SET name = 'Browser Fixture PG' WHERE name = 'Demo PG'");
  await db.pool.query("UPDATE properties SET name = 'Browser Fixture Property' WHERE name = 'Demo Property'");

  const app = createApp('browser-test-secret-not-for-production', createPostgresPersistence(db.pool));
  app.use(express.static(resolve('dist')));
  const server = app.listen(0, '127.0.0.1');
  t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch();
  t.after(() => browser.close());

  async function check(title, viewport, run) {
    await t.test(title, async () => {
      const page = await browser.newPage({ viewport });
      page.setDefaultTimeout(10_000);
      try {
        await run(page);
      } finally {
        await page.close();
      }
    });
  }

  async function signIn(page, email, password) {
    await page.locator('input[type=email]').fill(email);
    await page.locator('input[type=password]').fill(password);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  }

  async function openRole(page, role) {
    await page.goto(base);
    await page.getByRole('button', { name: new RegExp(`^${role}\\b`) }).click();
    await page.getByRole('dialog').getByRole('link', { name: `Sign in as ${role}`, exact: true }).click();
  }

  for (const [role, email, password] of [
    ['Tenant', 'arun@staydesk.in', 'Tenant@123'],
    ['Admin', 'owner@staydesk.in', 'Owner@123'],
    ['Super Admin', 'superadmin@staydesk.in', 'SuperAdmin@123'],
  ]) {
    await check(`${role} signs in and sees their PostgreSQL property`, { width: 390, height: 844 }, async (page) => {
      await openRole(page, role);
      await signIn(page, email, password);
      const property = page.getByText(/\bBrowser Fixture Property\b/).filter({ visible: true }).first();
      await property.waitFor();
    });
  }

  await check('product owner sees the organization tree and can revoke their session', { width: 1280, height: 900 }, async (page) => {
    await page.goto(`${base}/owner.html`);
    const login = page.waitForResponse(response => response.url() === `${base}/api/auth/sign-in`);
    await signIn(page, 'browser-owner@example.invalid', 'SuperAdmin@123');
    const session = await login;
    assert.equal(session.status(), 200);
    const headers = { Authorization: `Bearer ${(await session.json()).token}` };
    await page.getByText('Browser Fixture PG', { exact: true }).click();
    for (const text of ['Demo super administrator', 'Demo owner', '2 active residents']) {
      await page.getByText(text, { exact: true }).waitFor();
    }
    assert.equal(await page.getByText('Demo resident', { exact: true }).count(), 0);
    assert.equal((await page.request.get(`${base}/api/properties`, { headers })).status(), 403);
    const signOut = page.waitForResponse(response => response.url() === `${base}/api/auth/sign-out`);
    await page.getByRole('button', { name: 'Sign out', exact: true }).click();
    assert.equal((await signOut).ok(), true);
    await page.getByRole('heading', { name: 'Sign in to your workspace' }).waitFor();
    const revoked = await page.request.get(`${base}/api/platform/organizations`, { headers });
    assert.equal(revoked.status(), 403);
    assert.deepEqual(await revoked.json(), { error: 'Invalid or expired token' });
  });
});
