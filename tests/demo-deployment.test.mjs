import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const bash = process.env.STAYDESK_TEST_BASH || (process.platform === 'win32' ? null : 'bash');
const script = fileURLToPath(new URL('../deploy/start-demo.sh', import.meta.url));
const image = `ghcr.io/example/staydesk@sha256:${'a'.repeat(64)}`;
const prefix = 'compose -f deploy/compose.demo.yaml';

function run(imageRef, device = 'crypt', pullStatus = 0) {
  const command = `
    mountpoint() { return 0; }
    realpath() { printf '%s\\n' .; }
    findmnt() { printf '%s\\n' /dev/test-device; }
    lsblk() { printf '%s\\n' "$TEST_DEVICE"; }
    docker() { printf '%s\\n' "$*"; if [[ "$*" == *" pull "* ]]; then return "$PULL_STATUS"; fi; }
    source "$1"
  `;
  return spawnSync(bash, ['-c', command, 'demo-test', script], {
    cwd: fileURLToPath(new URL('./fixtures/demo-mount/', import.meta.url)),
    env: { ...process.env, STAYDESK_APP_IMAGE: imageRef, STAYDESK_ENCRYPTED_DATA_DIR: '.',
      STAYDESK_SECRETS_DIR: '.', TEST_DEVICE: device, PULL_STATUS: String(pullStatus) },
    encoding: 'utf8',
  });
}

test('registry rollout pulls both images and starts without building', { skip: !bash }, () => {
  const result = run(image);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(result.stdout.trim().split('\n'), [
    `${prefix} pull --policy missing db app`,
    `${prefix} up --no-build --pull never --wait --wait-timeout 180`,
  ]);
});

test('rollout does not start with a mutable reference, unverified disk or failed pull', { skip: !bash }, () => {
  for (const [result, error] of [
    [run('ghcr.io/example/staydesk:latest'), /digest/],
    [run(image, 'disk'), /dm-crypt/],
  ]) {
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, error);
    assert.equal(result.stdout, '');
  }
  const failed = run(image, 'crypt', 17);
  assert.equal(failed.status, 17);
  assert.equal(failed.stdout.trim(), `${prefix} pull --policy missing db app`);
});

test('local rollout still builds from source', { skip: !bash }, () => {
  const result = run('');
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout.trim(), `${prefix} up --build --wait --wait-timeout 180`);
});
