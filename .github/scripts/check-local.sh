#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
./mvnw -B clean test
npm --prefix frontend run check:ci
node --test deploy/portainer/deploy-runner/deploy-dev.test.mjs deploy/portainer/deploy-runner/deploy-prod.test.mjs .github/scripts/native-smoke.test.mjs .github/scripts/prepare-promotion.test.mjs
