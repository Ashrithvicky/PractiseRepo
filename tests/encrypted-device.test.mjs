import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const shell = process.env.STAYDESK_TEST_BASH || (process.platform === 'win32' ? null : 'sh');
const helper = fileURLToPath(new URL('../deploy/crypt-guard.sh', import.meta.url));

function run(command, ...args) {
  return spawnSync(shell, ['-c', `. "$1"; shift; ${command}`, 'guard-test', helper, ...args], { encoding: 'utf8' });
}

test('Linux device numbers resolve to the correct sysfs major and minor', { skip: !shell }, () => {
  assert.equal(run('device_numbers "$1"', '64768').stdout.trim(), '253:0');
  assert.equal(run('device_numbers "$1"', '1113345').stdout.trim(), '253:257');
  assert.notEqual(run('device_numbers "$1"', 'invalid').status, 0);
});

test('only LUKS-backed device-mapper UUIDs are accepted', { skip: !shell }, () => {
  for (const uuid of ['CRYPT-LUKS1-0123456789abcdef-test', 'CRYPT-LUKS2-0123456789abcdef-test']) {
    assert.equal(run('is_luks_uuid "$1"', uuid).status, 0);
  }
  for (const uuid of ['', 'LVM-something', 'CRYPT-PLAIN-something', 'prefix-CRYPT-LUKS2-fake']) {
    assert.notEqual(run('is_luks_uuid "$1"', uuid).status, 0);
  }
});

test('database guard fails closed for unverified storage and external tablespaces', { skip: !shell }, async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'staydesk-crypt-test-'));
  try {
    const data = path.join(dir, 'pgdata');
    const sys = path.join(dir, 'sys');
    await mkdir(data);
    const dm = path.join(sys, 'dev', 'block', 'test-device', 'dm');
    await mkdir(dm, { recursive: true });
    const check = () => run('device_numbers() { printf "test-device\\n"; }; verify_pgdata_on_luks "$1" "$2"', data, sys);
    assert.notEqual(check().status, 0);
    await writeFile(path.join(dm, 'uuid'), 'LVM-not-encrypted\n');
    assert.notEqual(check().status, 0);
    await writeFile(path.join(dm, 'uuid'), 'CRYPT-LUKS2-synthetic\n');
    assert.equal(check().status, 0);
    await mkdir(path.join(data, 'pg_tblspc'));
    await writeFile(path.join(data, 'pg_tblspc', 'external'), '');
    assert.notEqual(check().status, 0);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
