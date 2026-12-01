#!/usr/bin/env bash
# Sequential full verification after the admin-users + overview-full workflows.
cd /Users/pirrima001/coding/personal/saas-gestionale || exit 1
OUT=.agents/tasks/integration-check
export npm_config_cache=/tmp/gest-npm-cache

./mvnw -q test > "$OUT/mvn.log" 2>&1; echo "MVN $?" > "$OUT/status.txt"
cd frontend || exit 1
npm run lint > "../$OUT/lint.log" 2>&1; echo "LINT $?" >> "../$OUT/status.txt"
npm run typecheck > "../$OUT/typecheck.log" 2>&1; echo "TC $?" >> "../$OUT/status.txt"
npm test > "../$OUT/unit.log" 2>&1; echo "UNIT $?" >> "../$OUT/status.txt"
npm run check:gaps > "../$OUT/gaps.log" 2>&1; echo "GAPS $?" >> "../$OUT/status.txt"
npm run build > "../$OUT/build.log" 2>&1; echo "BUILD $?" >> "../$OUT/status.txt"
npx playwright test --reporter=line > "../$OUT/e2e.log" 2>&1; echo "E2E $?" >> "../$OUT/status.txt"
echo "DONE" >> "../$OUT/status.txt"
