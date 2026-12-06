import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { test } from 'node:test'

function runSmoke(mode) {
  const dir = mkdtempSync(join(tmpdir(), 'native-smoke-test-'))
  const command = (name, body) =>
    writeFileSync(join(dir, name), `#!/usr/bin/env bash\nset -eu\n${body}\n`, { mode: 0o755 })
  try {
    command('docker', `
case "$1" in
  logs)
    if [[ "$2" == smoke-push-* ]]; then
      if [ "$SMOKE_LOG_MODE" != unreachable ]; then echo "push delivery: 410"; fi
      exit 0
    fi
    if [ "$SMOKE_LOG_MODE" != missing ]; then
      echo "Web Push self-check OK (VAPID signature and aes128gcm encryption)."
    fi
    # More than a pipe buffer: grep -q must not interrupt this producer.
    for ((i=0; i<20000; i++)); do
      printf 'Startup log line %s: database migrations and application configuration\\n' "$i"
    done
    if [ "$SMOKE_LOG_MODE" = crypto ]; then
      echo "NoSuchAlgorithm: simulated crypto failure"
    fi
    ;;
  inspect) cat "$SMOKE_TEST_DIR/health" ;;
  port) echo 127.0.0.1:8080 ;;
  stop) echo unhealthy > "$SMOKE_TEST_DIR/health" ;;
  start) echo healthy > "$SMOKE_TEST_DIR/health" ;;
esac`)
    command('curl', `
output=""
url=""
while [ "$#" -gt 0 ]; do
  case "$1" in
    -o) output="$2"; shift ;;
    http://*) url="$1" ;;
  esac
  shift
done
code=200
body='{}'
case "$url" in
  */auth/login) body='{"accessToken":"smoke-token","mustChangePassword":true}' ;;
  */auth/change-password) body='{"accessToken":"smoke-token","mustChangePassword":false}' ;;
  */admin/accounts) code=201; body='{"account":{"email":"user@smoke.local"},"temporaryPassword":"test","temporaryPasswordExpiresAt":"2030-01-01T12:00:00"}' ;;
  */swagger-ui/) code=404 ;;
  */push/subscriptions) code=201 ;;
  */push/test)
    if [ -f "$SMOKE_TEST_DIR/sent" ]; then
      if [ "$SMOKE_LOG_MODE" != alwaysAccepted ]; then code=503; fi
    elif [ "$SMOKE_LOG_MODE" = alwaysRejected ]; then
      code=503
    fi
    touch "$SMOKE_TEST_DIR/sent"
    ;;
esac
if [ -n "$output" ]; then printf '%s' "$body" > "$output"; fi
printf '%s' "$code"`)
    writeFileSync(join(dir, 'health'), 'healthy\n')
    return spawnSync('bash', ['.github/scripts/native-smoke.sh', 'test-image'], {
      cwd: new URL('../..', import.meta.url),
      env: {
        ...process.env,
        PATH: `${dir}:${process.env.PATH}`,
        SMOKE_TEST_DIR: dir,
        SMOKE_LOG_MODE: mode,
      },
      encoding: 'utf8',
      maxBuffer: 8 * 1024 * 1024,
      timeout: 30_000,
    })
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

test('native smoke accepts a successful push self-check in large Docker logs', () => {
  const result = runSmoke('success')
  assert.ifError(result.error)
  assert.equal(result.status, 0, result.stderr)
  assert.match(result.stdout, /SMOKE OK/)
})

test('native smoke rejects logs without the push self-check', () => {
  const result = runSmoke('missing')
  assert.ifError(result.error)
  assert.equal(result.status, 1)
  assert.match(result.stderr, /SMOKE FAIL: Web Push self-check not OK/)
})

test('native smoke still rejects push crypto errors', () => {
  const result = runSmoke('crypto')
  assert.ifError(result.error)
  assert.equal(result.status, 1)
  assert.match(result.stderr, /SMOKE FAIL: Web Push crypto error/)
})

for (const [mode, error] of [
  ['alwaysRejected', /returned 503, expected 200/],
  ['alwaysAccepted', /returned 200, expected 503/],
  ['unreachable', /push rejection did not reach the provider/],
]) {
  test(`native smoke rejects ${mode}`, () => {
    const result = runSmoke(mode)
    assert.ifError(result.error)
    assert.equal(result.status, 1)
    assert.match(result.stderr, error)
  })
}
