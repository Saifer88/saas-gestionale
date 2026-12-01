#!/bin/zsh
# Runs the given npm scripts in frontend/ one after the other; logs to fe-<script>.log.
cd /Users/pirrima001/coding/personal/saas-gestionale/frontend
export npm_config_cache=/tmp/gest-npm-cache
LOG=/Users/pirrima001/coding/personal/saas-gestionale/.agents/tasks/overview-full
rm -f "$LOG/fe-run.done"
for step in "$@"; do
  npm run "$step" > "$LOG/fe-$step.log" 2>&1
  echo "exit $?" >> "$LOG/fe-$step.log"
done
echo done > "$LOG/fe-run.done"
