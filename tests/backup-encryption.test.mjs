import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encryptBackup, decryptBackup, MAX_BACKUP_BYTES, MAX_ENCRYPTED_BACKUP_BYTES } from '../src/services/backupEncryption.ts';

const passphrase = 'a long test-only passphrase';
const contents = new TextEncoder().encode('{"resident":"synthetic"}');

test('encrypted exports decrypt with the passphrase and use fresh randomness', async () => {
  const first = await encryptBackup(contents.buffer, passphrase);
  const second = await encryptBackup(contents.buffer, passphrase);
  assert.notEqual(first, second);
  assert.ok(!first.includes('synthetic'));
  assert.deepEqual(await decryptBackup(first, passphrase), contents);
});

test('incorrect passphrases and modified ciphertext fail authentication', async () => {
  const archive = await encryptBackup(contents.buffer, passphrase);
  await assert.rejects(decryptBackup(archive, 'another test-only passphrase'));
  const modified = JSON.parse(archive);
  modified.ciphertext = `${modified.ciphertext[0] === 'A' ? 'B' : 'A'}${modified.ciphertext.slice(1)}`;
  await assert.rejects(decryptBackup(JSON.stringify(modified), passphrase));
});

test('backup validation rejects weak passphrases and unsupported or malformed archives', async () => {
  await assert.rejects(encryptBackup(contents.buffer, 'short'));
  await assert.rejects(decryptBackup('not json', passphrase));
  const archive = JSON.parse(await encryptBackup(contents.buffer, passphrase));
  for (const altered of [
    { ...archive, iterations: 1 },
    { ...archive, version: 2 },
    { ...archive, salt: '!!!' },
    { ...archive, iv: 'AAAA' },
  ]) {
    await assert.rejects(decryptBackup(JSON.stringify(altered), passphrase));
  }
});

test('the 16 MiB limit permits recovery at the boundary and rejects larger files', async () => {
  const contentsAtLimit = new Uint8Array(MAX_BACKUP_BYTES);
  contentsAtLimit[contentsAtLimit.length - 1] = 123;
  const archive = await encryptBackup(contentsAtLimit.buffer, passphrase);
  assert.ok(archive.length <= MAX_ENCRYPTED_BACKUP_BYTES);
  assert.deepEqual(await decryptBackup(archive, passphrase), contentsAtLimit);
  await assert.rejects(encryptBackup(new ArrayBuffer(MAX_BACKUP_BYTES + 1), passphrase), /size|limit/i);
  await assert.rejects(decryptBackup(' '.repeat(MAX_ENCRYPTED_BACKUP_BYTES + 1), passphrase), /size|limit/i);
});
