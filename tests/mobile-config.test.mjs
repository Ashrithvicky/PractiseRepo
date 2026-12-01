import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getMobileConfigError } from '../src/services/mobileConfig.ts';

test('native applications require an explicit HTTPS API endpoint', () => {
  for (const url of [undefined, '', '/api', 'http://example.test/api', 'https://your-backend.onrender.com/api', 'https://example.test', 'https://user:password@example.test/api', 'https://example.test/api?x=1', 'https://example.test/api/']) {
    assert.ok(getMobileConfigError(url, true), `should reject ${url}`);
  }
  assert.equal(getMobileConfigError('https://api.example.test/api', true), null);
});

test('web applications retain their existing API configuration', () => {
  assert.equal(getMobileConfigError(undefined, false), null);
  assert.equal(getMobileConfigError('/api', false), null);
});
