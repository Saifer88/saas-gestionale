#!/usr/bin/env bash
# Smoke test of the frontend image (nginx + static PWA build), without a backend.
# Usage: .github/scripts/frontend-smoke.sh <image-ref>
# Checks: /healthz 200, / and /clienti 200 with the app root (SPA fallback),
# manifest content type, sw.js no-cache, hashed /assets/*.js immutable, security headers,
# /api/clients 502/504 (nginx starts and answers even when the upstream does not exist).
set -euo pipefail
IMAGE="${1:?usage: frontend-smoke.sh <image-ref>}"
NET=frontend-smoke
WEB=frontend-smoke-web
PORT="${SMOKE_PORT:-8088}"
BASE="http://localhost:$PORT"
TMP="$(mktemp -d)"
cleanup() {
  local rc=$?
  if [ "$rc" -ne 0 ]; then
    echo "::group::frontend-smoke-web logs"
    docker logs "$WEB" 2>&1 || true
    echo "::endgroup::"
  fi
  docker rm -f "$WEB" >/dev/null 2>&1 || true
  docker network rm "$NET" >/dev/null 2>&1 || true
  rm -rf "$TMP"
  exit "$rc"
}
trap cleanup EXIT
fail() { echo "SMOKE FAIL: $*" >&2; exit 1; }

# User-defined network: the embedded DNS (127.0.0.11) exists and answers NXDOMAIN for "app".
docker network create "$NET" >/dev/null
docker run -d --name "$WEB" --network "$NET" -p "$PORT:8080" \
  -e APP_IMAGE_TAG=1.2.3 "$IMAGE" >/dev/null

ready=""
for _ in $(seq 1 30); do
  if [ "$(curl -s -o /dev/null -w '%{http_code}' "$BASE/healthz" || true)" = "200" ]; then
    ready=1; break
  fi
  sleep 1
done
[ -n "$ready" ] || fail "/healthz not 200 within 30s"
echo "healthz: 200"

# fetch <path> -> body in $TMP/body, headers in $TMP/headers, status in $code
fetch() {
  code="$(curl -s -D "$TMP/headers" -o "$TMP/body" -w '%{http_code}' "$BASE$1")"
}
header() { grep -i "^$1:" "$TMP/headers" | head -n1 | cut -d: -f2- | tr -d '\r' | sed 's/^ *//'; }

fetch /deployment.js
[ "$code" = "200" ] || fail "/deployment.js returned $code"
[ "$(header Cache-Control)" = "no-store" ] || fail "/deployment.js must not be cached"
[ "$(cat "$TMP/body")" = 'window.__APP_IMAGE_TAG__ = "1.2.3";' ] || fail "wrong deployment tag"

fetch /
[ "$code" = "200" ] || fail "/ returned $code"
grep -q '<div id="root">' "$TMP/body" || fail "/ does not contain <div id=\"root\">"
[ "$(header Cache-Control)" = "no-cache" ] || fail "/ Cache-Control is '$(header Cache-Control)'"
[ "$(header X-Content-Type-Options)" = "nosniff" ] || fail "/ lacks X-Content-Type-Options nosniff"
header Content-Security-Policy | grep -q "frame-ancestors 'none'" || fail "/ lacks the CSP"
echo "index: 200, no-cache, security headers"
ASSET="$(grep -o '/assets/[^"]*\.js' "$TMP/body" | head -n1)"
[ -n "$ASSET" ] || fail "no /assets/*.js referenced by index.html"

fetch /clienti
[ "$code" = "200" ] || fail "/clienti returned $code"
grep -q '<div id="root">' "$TMP/body" || fail "/clienti is not the index.html fallback"
echo "spa fallback /clienti: 200"

fetch /manifest.webmanifest
[ "$code" = "200" ] || fail "/manifest.webmanifest returned $code"
header Content-Type | grep -q '^application/manifest+json' || fail "manifest Content-Type is '$(header Content-Type)'"
echo "manifest: application/manifest+json"

fetch /sw.js
[ "$code" = "200" ] || fail "/sw.js returned $code"
[ "$(header Cache-Control)" = "no-cache" ] || fail "/sw.js Cache-Control is '$(header Cache-Control)'"
echo "sw.js: no-cache"

fetch "$ASSET"
[ "$code" = "200" ] || fail "$ASSET returned $code"
header Cache-Control | grep -q immutable || fail "$ASSET Cache-Control is '$(header Cache-Control)'"
echo "asset $ASSET: immutable"

fetch /assets/does-not-exist.js
[ "$code" = "404" ] || fail "missing asset returned $code, expected 404"
echo "missing asset: 404"

fetch /api/clients
case "$code" in
  502|504) echo "api without upstream: $code" ;;
  *) fail "/api/clients returned $code, expected 502/504 without a backend" ;;
esac

echo "SMOKE OK"
