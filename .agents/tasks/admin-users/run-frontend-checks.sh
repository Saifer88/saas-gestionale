#!/bin/sh
# Runs the frontend gates once, in order, one log per gate under .agents/tasks/admin-users/.
# Usage: sh run-frontend-checks.sh   (from anywhere)
export npm_config_cache=/tmp/gest-npm-cache
HERE="$(cd "$(dirname "$0")" && pwd)"
cd "$HERE/../../../frontend" || exit 1

run() {
  name="$1"; shift
  "$@" > "$HERE/frontend-$name.log" 2>&1
  echo "exit $?" >> "$HERE/frontend-$name.log"
}

run lint npm run lint
run typecheck npm run typecheck
run unit npm test
run gaps npm run check:gaps
run build npm run build
E2E_PORT=4181 SCREENSHOT_DIR="$HERE/screenshots" run e2e npx playwright test -c playwright.admin.config.ts --output "$HERE/e2e-results"
echo done > "$HERE/frontend-checks.done"
