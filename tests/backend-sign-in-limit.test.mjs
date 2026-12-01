import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSignInLimiter } from '../server/postgres/signInLimit.ts';

test('sign-in budget is isolated by source, bounded, and resets after the window', () => {
  let now = 0;
  const limit = createSignInLimiter({ attempts: 2, windowMs: 1000, sources: 2, now: () => now });
  assert.equal(limit('a'), 0);
  assert.equal(limit('a'), 0);
  assert.equal(limit('a'), 1);
  assert.equal(limit('b'), 0);
  assert.equal(limit('c'), 1);
  now = 1000;
  assert.equal(limit('c'), 0);
  assert.equal(limit('a'), 0);
});
