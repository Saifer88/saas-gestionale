#!/usr/bin/env bash
# Avvia in locale backend (Quarkus dev, H2 su ./data) e frontend (Vite) insieme.
#
#   ./dev.sh             backend reale + frontend con proxy /api (mock solo per i gap)
#   ./dev.sh --reset-db  come sopra, ma ricrea da zero il DB H2 locale
#   ./dev.sh --mock      solo frontend, tutto simulato (nessun backend)
#
# Al primo avvio crea un account di sviluppo (se non esiste):
#   DEV_EMAIL (default admin@example.com) / DEV_PASSWORD (default admin)
# Ctrl-C ferma entrambi.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
FRONTEND="$ROOT/frontend"
DEV_EMAIL="${DEV_EMAIL:-admin@example.com}"
DEV_PASSWORD="${DEV_PASSWORD:-admin}"
NPM_CACHE="${npm_config_cache:-/tmp/gest-npm-cache}"
H2_URL="jdbc:h2:file:$ROOT/data/gestionale;MODE=PostgreSQL;AUTO_SERVER=TRUE"

RESET_DB=false
MOCK=false
for arg in "$@"; do
  case "$arg" in
    --reset-db) RESET_DB=true ;;
    --mock) MOCK=true ;;
    -h|--help) sed -n '2,10p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) echo "Opzione sconosciuta: $arg (usa --help)" >&2; exit 1 ;;
  esac
done

die() { echo "✖ $*" >&2; exit 1; }
info() { echo "▸ $*"; }

port_busy() { lsof -nP -iTCP:"$1" -sTCP:LISTEN >/dev/null 2>&1; }

# ---- prerequisiti -----------------------------------------------------------
command -v node >/dev/null || die "node non trovato"
command -v npm >/dev/null || die "npm non trovato"
port_busy 5173 && die "La porta 5173 è già in uso (un altro Vite?)"

if [ ! -x "$FRONTEND/node_modules/.bin/vite" ]; then
  info "Installo le dipendenze del frontend (cache npm: $NPM_CACHE)"
  (cd "$FRONTEND" && npm ci --cache "$NPM_CACHE")
fi

if ! $MOCK; then
  port_busy 8080 && die "La porta 8080 è già in uso (un altro Quarkus?)"
  if command -v quarkus >/dev/null; then
    BACKEND_CMD=(quarkus dev)
  else
    BACKEND_CMD=("$ROOT/mvnw" quarkus:dev)
  fi
  # Console interattiva di Quarkus disattivata: condividerebbe il terminale con Vite.
  BACKEND_CMD+=(-Dquarkus.console.enabled=false)

  if $RESET_DB; then
    info "Ricreo il DB H2 locale (./data/gestionale*)"
    rm -f "$ROOT"/data/gestionale.mv.db "$ROOT"/data/gestionale.trace.db
  fi
  # Coppia VAPID locale per le notifiche push (git-ignored, generata una volta sola).
  VAPID_ENV="$ROOT/config/vapid/vapid.env"
  if [ ! -f "$VAPID_ENV" ]; then
    command -v openssl >/dev/null || die "openssl non trovato (serve per generare le chiavi VAPID)"
    info "Genero la coppia VAPID di sviluppo in config/vapid/"
    mkdir -p "$ROOT/config/vapid"
    vapid_hex="$(openssl ecparam -name prime256v1 -genkey -noout 2>/dev/null \
      | openssl ec -outform DER 2>/dev/null | xxd -p | tr -d '\n')"
    b64url() { xxd -r -p | base64 | tr '+/' '-_' | tr -d '=\n'; }
    # DER ECPrivateKey: 30 77 02 01 01 04 20 <32 byte privata> a0 0a ... a1 44 03 42 00 <65 byte pubblica>
    {
      echo "VAPID_PRIVATE_KEY=$(echo "${vapid_hex:14:64}" | b64url)"
      echo "VAPID_PUBLIC_KEY=$(echo "${vapid_hex##*034200}" | b64url)"
      echo "VAPID_SUBJECT=mailto:dev@localhost"
    } > "$VAPID_ENV"
    chmod 600 "$VAPID_ENV"
  fi
  set -a; . "$VAPID_ENV"; set +a
  export PUSH_TEST_ENDPOINT="${PUSH_TEST_ENDPOINT:-true}"
fi

# ---- gestione processi ------------------------------------------------------
set -m   # ogni job in background ha il suo process group: Ctrl-C li ferma tutti
PIDS=()
cleanup() {
  trap - INT TERM EXIT
  echo
  info "Arresto in corso…"
  for pid in "${PIDS[@]:-}"; do
    [ -n "$pid" ] && kill -TERM -- "-$pid" 2>/dev/null || true
  done
  wait 2>/dev/null || true
}
trap cleanup INT TERM EXIT

prefix() { awk -v p="$1" '{ print p " " $0; fflush() }'; }

# ---- backend ----------------------------------------------------------------
seed_account() {
  local jar hash
  jar="$(ls "$HOME"/.m2/repository/com/h2database/h2/*/h2-*.jar 2>/dev/null | grep -v sources | tail -1)"
  if [ -z "$jar" ]; then
    echo "[dev] h2.jar non trovato in ~/.m2: account di sviluppo non creato" >&2
    return
  fi
  # BCrypt cost 10; $2y$ e $2a$ sono lo stesso algoritmo, Elytron si aspetta $2a$.
  hash="$(htpasswd -bnBC 10 "" "$DEV_PASSWORD" | tr -d ':\n' | sed 's/^\$2y\$/$2a$/')"
  java -cp "$jar" org.h2.tools.Shell -url "$H2_URL" -user sa -password "" -sql "
    INSERT INTO studio (id, name, is_active, created_at, updated_at)
      SELECT RANDOM_UUID(), 'Studio Dev', TRUE, NOW(), NOW()
      WHERE NOT EXISTS (SELECT 1 FROM studio WHERE name = 'Studio Dev');
    INSERT INTO account (id, studio_id, email, password_hash, display_name, role_raw, is_active, created_at, updated_at)
      SELECT RANDOM_UUID(), s.id, '$DEV_EMAIL', '$hash', 'Admin Dev', 'admin', TRUE, NOW(), NOW()
      FROM studio s
      WHERE s.name = 'Studio Dev'
        AND NOT EXISTS (SELECT 1 FROM account WHERE email = '$DEV_EMAIL');
  " >/dev/null && echo "[dev] Account di sviluppo pronto: $DEV_EMAIL / $DEV_PASSWORD"
}

wait_backend_and_seed() {
  local i
  for i in $(seq 1 180); do
    if curl -fsS http://localhost:8080/q/health/ready >/dev/null 2>&1; then
      echo "[dev] Backend pronto: http://localhost:8080/api  ·  Swagger: http://localhost:8080/q/swagger-ui"
      seed_account
      return
    fi
    sleep 1
  done
  echo "[dev] Il backend non risponde dopo 3 minuti: controlla i log [be]." >&2
  echo "[dev] Se vedi un errore di checksum Liquibase, rilancia con ./dev.sh --reset-db" >&2
}

if ! $MOCK; then
  info "Avvio backend: ${BACKEND_CMD[*]}"
  ( cd "$ROOT" && "${BACKEND_CMD[@]}" < /dev/null 2>&1 | prefix "[be]" ) &
  PIDS+=($!)
  ( wait_backend_and_seed ) &
  PIDS+=($!)
fi

# ---- frontend ---------------------------------------------------------------
if $MOCK; then
  FRONTEND_SCRIPT=dev
  info "Avvio frontend con mock completi (login: qualsiasi email/password)"
else
  FRONTEND_SCRIPT=dev:backend
  info "Avvio frontend contro il backend locale (proxy /api → :8080)"
fi
( cd "$FRONTEND" && npm run "$FRONTEND_SCRIPT" < /dev/null 2>&1 | prefix "[fe]" ) &
PIDS+=($!)

info "Frontend: http://localhost:5173   ·   Ctrl-C per fermare tutto"
wait
