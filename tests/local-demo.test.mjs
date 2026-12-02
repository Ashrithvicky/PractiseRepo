import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const bash = process.env.STAYDESK_TEST_BASH || (process.platform === 'win32' ? null : 'bash');
const script = fileURLToPath(new URL('../deploy/start-local-demo.sh', import.meta.url));
const root = fileURLToPath(new URL('..', import.meta.url));
const image = `ghcr.io/example/staydesk@sha256:${'a'.repeat(64)}`;

function run({ ack = 'synthetic-data-only', ref = image, dataDir = 'tests/fixtures/demo-mount', pullStatus = 0 } = {}) {
  const command = `
    docker() { printf '%s\\n' "$*"; if [[ "$*" == *" pull "* ]]; then return "$PULL_STATUS"; fi; }
    source "$1"
  `;
  return spawnSync(bash, ['-c', command, 'local-demo-test', script], {
    cwd: root,
    env: { ...process.env, STAYDESK_UNENCRYPTED_DEMO_ACK: ack, STAYDESK_APP_IMAGE: ref,
      STAYDESK_LOCAL_DATA_DIR: dataDir, STAYDESK_SECRETS_DIR: '.', PULL_STATUS: String(pullStatus) },
    encoding: 'utf8',
  });
}

test('local synthetic demo pulls pinned images then starts', { skip: !bash }, () => {
  const result = run();
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(result.stdout.trim().split('\n'), [
    'compose -f deploy/compose.local-demo.yaml pull --policy missing db app',
    'compose -f deploy/compose.local-demo.yaml up --no-build --pull never --wait --wait-timeout 180',
  ]);
});

test('local demo fails closed without acknowledgment, pinned image or existing data', { skip: !bash }, () => {
  for (const result of [run({ ack: '' }), run({ ack: 'yes' }), run({ ref: 'ghcr.io/example/staydesk:latest' }),
    run({ dataDir: 'tests/fixtures/no-such-directory' })]) {
    assert.notEqual(result.status, 0);
    assert.equal(result.stdout, '');
  }
  const failedPull = run({ pullStatus: 9 });
  assert.equal(failedPull.status, 9);
  assert.equal(failedPull.stdout.trim(), 'compose -f deploy/compose.local-demo.yaml pull --policy missing db app');
});
