from edit_util import edit

ROOT = '/Users/pirrima001/coding/personal/saas-gestionale/'

edit(ROOT + '.github/scripts/native-smoke.sh', [
('''# Checks: /q/health/ready 200, login 200 with an env-provided JWT key,
# GET /api/overview 200 with the token, /q/swagger-ui/ 404 (disabled in prod).''',
 '''# Checks: /q/health/ready 200, login 200 with an env-provided JWT key,
# GET /api/overview 200 with the token, /q/swagger-ui/ 404 (disabled in prod),
# Web Push in native mode: boot self-check logged OK, VAPID key 200, device
# subscription 201 and POST /api/push/test 200 (encrypts and signs for real;
# the delivery to the fake endpoint fails and is only logged).'''),
('''JWT_PUBLIC_KEY="$(grep -v -- ----- "$KEYDIR/jwt.pub" | tr -d '\\n')"''',
 '''JWT_PUBLIC_KEY="$(grep -v -- ----- "$KEYDIR/jwt.pub" | tr -d '\\n')"
# Throwaway VAPID pair (raw P-256, base64url) and a fake device key for the push test.
b64url() { xxd -r -p | base64 | tr '+/' '-_' | tr -d '=\\n'; }
p256_hex() { openssl ecparam -name prime256v1 -genkey -noout 2>/dev/null | openssl ec -outform DER 2>/dev/null | xxd -p | tr -d '\\n'; }
VAPID_HEX="$(p256_hex)"
VAPID_PRIVATE_KEY="$(echo "${VAPID_HEX:14:64}" | b64url)"
VAPID_PUBLIC_KEY="$(echo "${VAPID_HEX##*034200}" | b64url)"
DEVICE_HEX="$(p256_hex)"
DEVICE_P256DH="$(echo "${DEVICE_HEX##*034200}" | b64url)"
DEVICE_AUTH="$(openssl rand -hex 16 | b64url)"'''),
('''  -e JWT_PRIVATE_KEY="$JWT_PRIVATE_KEY" -e JWT_PUBLIC_KEY="$JWT_PUBLIC_KEY" \\''',
 '''  -e JWT_PRIVATE_KEY="$JWT_PRIVATE_KEY" -e JWT_PUBLIC_KEY="$JWT_PUBLIC_KEY" \\
  -e VAPID_PUBLIC_KEY="$VAPID_PUBLIC_KEY" -e VAPID_PRIVATE_KEY="$VAPID_PRIVATE_KEY" \\
  -e VAPID_SUBJECT=mailto:smoke@example.com -e PUSH_TEST_ENDPOINT=true \\'''),
('''echo "swagger-ui: 404"''', '''echo "swagger-ui: 404"
docker logs "$APP" 2>&1 | grep -q "Web Push self-check OK" || fail "Web Push self-check not OK in native mode"
echo "push self-check: OK"
code="$(curl -s -o /dev/null -w '%{http_code}' -H "Authorization: Bearer $TOKEN" "$BASE/api/push/vapid-public-key")"
[ "$code" = "200" ] || fail "GET /api/push/vapid-public-key returned $code"
code="$(curl -s -o /dev/null -w '%{http_code}' -X POST "$BASE/api/push/subscriptions" \\
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \\
  -d "{\\"endpoint\\":\\"https://push.invalid/smoke\\",\\"keys\\":{\\"p256dh\\":\\"$DEVICE_P256DH\\",\\"auth\\":\\"$DEVICE_AUTH\\"}}")"
[ "$code" = "201" ] || fail "POST /api/push/subscriptions returned $code"
code="$(curl -s -o /dev/null -w '%{http_code}' -X POST "$BASE/api/push/test" \\
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' -d '{"type":"dailySummary"}')"
[ "$code" = "200" ] || fail "POST /api/push/test returned $code"
if docker logs "$APP" 2>&1 | grep -E "NoSuchAlgorithm|NoSuchProvider|Push to .* failed: .*(Security|Crypto|Algorithm)" >&2; then
  fail "Web Push crypto error in native mode"
fi
echo "push: key 200, subscribe 201, test 200"'''),
])

edit(ROOT + 'deploy/portainer/stack.yml', [
('''#   - POSTGRES_PASSWORD, CORS_ORIGINS, JWT_PRIVATE_KEY, JWT_PUBLIC_KEY:
#     different values per environment''', '''#   - POSTGRES_PASSWORD, CORS_ORIGINS, JWT_PRIVATE_KEY, JWT_PUBLIC_KEY:
#     different values per environment
#   - VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT: Web Push key pair and
#     contact (mailto:), a different pair per environment (see stack.env.example)
#   - PUSH_TEST_ENDPOINT: "true" only on the dev stack (POST /api/push/test)'''),
('''      JWT_PUBLIC_KEY: ${JWT_PUBLIC_KEY:?JWT_PUBLIC_KEY is required}''', '''      JWT_PUBLIC_KEY: ${JWT_PUBLIC_KEY:?JWT_PUBLIC_KEY is required}
      VAPID_PUBLIC_KEY: ${VAPID_PUBLIC_KEY:?VAPID_PUBLIC_KEY is required}
      VAPID_PRIVATE_KEY: ${VAPID_PRIVATE_KEY:?VAPID_PRIVATE_KEY is required}
      VAPID_SUBJECT: ${VAPID_SUBJECT:?VAPID_SUBJECT is required (mailto:...)}
      PUSH_TEST_ENDPOINT: ${PUSH_TEST_ENDPOINT:-false}'''),
])

edit(ROOT + 'deploy/portainer/stack.env.example', [
('''JWT_PUBLIC_KEY=<single-line base64 PEM body>''', '''JWT_PUBLIC_KEY=<single-line base64 PEM body>
# Web Push (VAPID) key pair: raw P-256 keys in base64url (public = 65-byte
# uncompressed point, private = 32-byte scalar). Different pair per environment.
# Changing the pair invalidates every device subscription (users re-enable
# notifications). Required. Generate with:
#   hex=$(openssl ecparam -name prime256v1 -genkey -noout | openssl ec -outform DER | xxd -p | tr -d '\\n')
#   b64url() { xxd -r -p | base64 | tr '+/' '-_' | tr -d '=\\n'; }
#   echo "VAPID_PRIVATE_KEY=$(echo "${hex:14:64}" | b64url)"
#   echo "VAPID_PUBLIC_KEY=$(echo "${hex##*034200}" | b64url)"
VAPID_PUBLIC_KEY=<base64url, 87 chars>
VAPID_PRIVATE_KEY=<base64url, 43 chars>
# Contact sent to the push services (mailto: or https:). Required.
VAPID_SUBJECT=mailto:admin@example.com
# POST /api/push/test (sends a real test notification to the caller's devices).
# "true" only on the dev stack. Optional, default false.
PUSH_TEST_ENDPOINT=false'''),
])
print("deploy ok")
