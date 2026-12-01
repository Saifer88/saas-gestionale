#!/bin/zsh
# Playwright e2e (4 projects) for the given spec files; screenshots into ./screenshots.
cd /Users/pirrima001/coding/personal/saas-gestionale/frontend
export npm_config_cache=/tmp/gest-npm-cache
LOG=/Users/pirrima001/coding/personal/saas-gestionale/.agents/tasks/overview-full
rm -f "$LOG/fe-e2e.done"
SCREENSHOT_DIR="$LOG/screenshots" npx playwright test "$@" > "$LOG/fe-e2e.log" 2>&1
echo "exit $?" >> "$LOG/fe-e2e.log"
echo done > "$LOG/fe-e2e.done"
