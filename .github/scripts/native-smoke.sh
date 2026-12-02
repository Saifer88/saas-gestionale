#!/usr/bin/env bash
# Smoke test of the native image against a PostgreSQL container.
# Usage: .github/scripts/native-smoke.sh <image-ref>
# Checks: /q/health/ready 200, login 200 with an env-provided JWT key,
# GET /api/overview 200 with the token, /q/swagger-ui/ 404 (disabled in prod),
# Web Push in native mode: boot self-check logged OK, VAPID key 200, device
# subscription 201 and POST /api/push/test 200 (encrypts and signs for real;
# FCM rejects the fake token: the outcome is only logged, the row is removed on 404/410).
set -euo pipefail

IMAGE="${1:?usage: native-smoke.sh <image-ref>}"
NET=smoke
DB=smoke-db
APP=smoke-app
BASE=http://localhost:8080
KEYDIR="$(mktemp -d)"

cleanup() {
  local rc=$?
  if [ "$rc" -ne 0 ]; then
    echo "::group::smoke-db logs"
    docker logs "$DB" 2>&1 || true
    echo "::endgroup::"
    echo "::group::smoke-app logs"
    docker logs "$APP" 2>&1 || true
    echo "::endgroup::"
  fi
  docker rm -f "$APP" "$DB" >/dev/null 2>&1 || true
  docker network rm "$NET" >/dev/null 2>&1 || true
  rm -rf "$KEYDIR"
  exit "$rc"
}
trap cleanup EXIT

fail() { echo "SMOKE FAIL: $*" >&2; exit 1; }

docker network create "$NET" >/dev/null

docker run -d --name "$DB" --network "$NET" \
  -e POSTGRES_DB=gestionale -e POSTGRES_USER=gestionale -e POSTGRES_PASSWORD=smoke \
  postgres:16-alpine >/dev/null

db_ready=""
for _ in $(seq 1 60); do
  if docker exec "$DB" pg_isready -h 127.0.0.1 -U gestionale -d gestionale >/dev/null 2>&1; then
    db_ready=1; break
  fi
  sleep 1
done
[ -n "$db_ready" ] || fail "postgres not ready"

# Throwaway RSA key pair, passed as single-line PEM bodies (as in the stacks).
openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 -out "$KEYDIR/jwt.key" 2>/dev/null
openssl pkey -in "$KEYDIR/jwt.key" -pubout -out "$KEYDIR/jwt.pub"
JWT_PRIVATE_KEY="$(grep -v -- ----- "$KEYDIR/jwt.key" | tr -d '\n')"
JWT_PUBLIC_KEY="$(grep -v -- ----- "$KEYDIR/jwt.pub" | tr -d '\n')"
# Throwaway VAPID pair (raw P-256, base64url) and a fake device key for the push test.
b64url() { xxd -r -p | base64 | tr '+/' '-_' | tr -d '=\n'; }
p256_hex() { openssl ecparam -name prime256v1 -genkey -noout 2>/dev/null | openssl ec -outform DER 2>/dev/null | xxd -p | tr -d '\n'; }
VAPID_HEX="$(p256_hex)"
VAPID_PRIVATE_KEY="$(echo "${VAPID_HEX:14:64}" | b64url)"
VAPID_PUBLIC_KEY="$(echo "${VAPID_HEX##*034200}" | b64url)"
DEVICE_HEX="$(p256_hex)"
DEVICE_P256DH="$(echo "${DEVICE_HEX##*034200}" | b64url)"
DEVICE_AUTH="$(openssl rand -hex 16 | b64url)"

docker run -d --name "$APP" --network "$NET" -p 8080:8080 \
  -e DB_URL=jdbc:postgresql://"$DB":5432/gestionale \
  -e DB_USER=gestionale -e DB_PASSWORD=smoke \
  -e CORS_ORIGINS=http://localhost \
  -e JWT_PRIVATE_KEY="$JWT_PRIVATE_KEY" -e JWT_PUBLIC_KEY="$JWT_PUBLIC_KEY" \
  -e VAPID_PUBLIC_KEY="$VAPID_PUBLIC_KEY" -e VAPID_PRIVATE_KEY="$VAPID_PRIVATE_KEY" \
  -e VAPID_SUBJECT=mailto:smoke@example.com -e PUSH_TEST_ENDPOINT=true \
  "$IMAGE" >/dev/null

ready=""
for _ in $(seq 1 90); do
  if [ "$(curl -s -o /dev/null -w '%{http_code}' "$BASE/q/health/ready" || true)" = "200" ]; then
    ready=1; break
  fi
  sleep 1
done
[ -n "$ready" ] || fail "/q/health/ready not 200 within 90s"
echo "health ready: 200"

# Liquibase has migrated the schema at start: seed a studio and an admin.
docker exec "$DB" psql -U gestionale -d gestionale -v ON_ERROR_STOP=1 -q -c "
CREATE EXTENSION IF NOT EXISTS pgcrypto;
INSERT INTO studio (id, name, is_active, created_at, updated_at)
  VALUES (gen_random_uuid(), 'Smoke studio', TRUE, now(), now());
INSERT INTO account (id, studio_id, email, password_hash, display_name, role_raw, is_active, created_at, updated_at)
  SELECT gen_random_uuid(), id, 'admin@smoke.local', crypt('smoke-pass', gen_salt('bf', 10)),
         'Smoke admin', 'admin', TRUE, now(), now()
  FROM studio WHERE name = 'Smoke studio';"

login_body="$(mktemp)"
code="$(curl -s -o "$login_body" -w '%{http_code}' -X POST "$BASE/api/auth/login" \
  -H 'Content-Type: application/json' \
  -d '{"email":"admin@smoke.local","password":"smoke-pass"}')"
[ "$code" = "200" ] || { cat "$login_body" >&2; fail "login returned $code"; }
TOKEN="$(jq -r .accessToken "$login_body")"
rm -f "$login_body"
if [ -z "$TOKEN" ] || [ "$TOKEN" = "null" ]; then fail "login response has no accessToken"; fi
echo "login: 200"

code="$(curl -s -o /dev/null -w '%{http_code}' -H "Authorization: Bearer $TOKEN" "$BASE/api/overview")"
[ "$code" = "200" ] || fail "GET /api/overview returned $code"
echo "overview: 200"

code="$(curl -s -o /dev/null -w '%{http_code}' "$BASE/q/swagger-ui/")"
[ "$code" = "404" ] || fail "/q/swagger-ui/ returned $code, expected 404 in prod"
echo "swagger-ui: 404"
docker logs "$APP" 2>&1 | grep -q "Web Push self-check OK" || fail "Web Push self-check not OK in native mode"
echo "push self-check: OK"
code="$(curl -s -o /dev/null -w '%{http_code}' -H "Authorization: Bearer $TOKEN" "$BASE/api/push/vapid-public-key")"
[ "$code" = "200" ] || fail "GET /api/push/vapid-public-key returned $code"
code="$(curl -s -o /dev/null -w '%{http_code}' -X POST "$BASE/api/push/subscriptions" \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d "{\"endpoint\":\"https://fcm.googleapis.com/fcm/send/smoke-invalid-token\",\"keys\":{\"p256dh\":\"$DEVICE_P256DH\",\"auth\":\"$DEVICE_AUTH\"}}")"
[ "$code" = "201" ] || fail "POST /api/push/subscriptions returned $code"
code="$(curl -s -o /dev/null -w '%{http_code}' -X POST "$BASE/api/push/test" \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' -d '{"type":"dailySummary"}')"
[ "$code" = "200" ] || fail "POST /api/push/test returned $code"
if docker logs "$APP" 2>&1 | grep -E "NoSuchAlgorithm|NoSuchProvider|Push to .* failed: .*(Security|Crypto|Algorithm)" >&2; then
  fail "Web Push crypto error in native mode"
fi
echo "push: key 200, subscribe 201, test 200"

echo "SMOKE OK"
