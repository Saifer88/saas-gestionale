#!/bin/zsh
# Runs ./mvnw test on a private copy of the backend (avoids racing the user's dev.sh and the
# parallel workflow on target/). Retries the sync until the tree compiles (the other workflow
# may be mid-edit), then runs the full suite once. Output: backend-test.log (+ MVN_EXIT line).
ROOT=/Users/pirrima001/coding/personal/saas-gestionale
T=$ROOT/.agents/tasks/admin-users
D=$T/build-copy
LOG=$T/backend-test.log
for i in $(seq 1 40); do
  mkdir -p "$D"
  rsync -a --delete --exclude target --exclude frontend --exclude data --exclude .git \
    --exclude .agents --exclude node_modules --exclude graphify-out "$ROOT"/ "$D"/
  if (cd "$D" && ./mvnw -q -o test-compile > "$T/compile.log" 2>&1); then
    (cd "$D" && ./mvnw -o test -Dquarkus.http.test-port=0 > "$LOG" 2>&1; echo "MVN_EXIT $?" >> "$LOG")
    exit 0
  fi
  echo "attempt $i: compile failed $(date)" >> "$T/compile-attempts.log"
  sleep 30
done
echo "MVN_EXIT compile-never-succeeded" > "$LOG"
