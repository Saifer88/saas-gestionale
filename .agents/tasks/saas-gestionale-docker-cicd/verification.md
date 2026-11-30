# Verification — Docker packaging + GitHub Actions CI/CD

Iteration 1 (no review.json present). No git staging/commit/tag/push performed.

## Changed paths (`git status --short --untracked-files=all`)
```
 M .gitignore
 M PLAN.md
 M README.md
 M src/main/resources/application.properties
 D src/main/resources/jwtRS256.pub            (moved with plain mv to config/jwt/, git-ignored)
?? .dockerignore
?? .github/scripts/native-smoke.sh
?? .github/workflows/ci.yml
?? .github/workflows/ghcr-cleanup.yml
?? deploy/portainer/stack.env.example
?? deploy/portainer/stack.yml
?? src/main/docker/Dockerfile.native-multistage
?? .agents/tasks/saas-gestionale-docker-cicd/  (task files)
```
`config/jwt/` is ignored: `git check-ignore -v config/jwt/jwtRS256.pub` → `.gitignore:83:config/jwt/`.
`src/main/resources/jwtRS256.key` (was git-ignored) also moved to `config/jwt/`.
`.github/modernize/` and the existing `src/main/docker/Dockerfile.*` are untouched.

## Done-when 1: `./mvnw test` passes
- Command: `./mvnw -B clean test` (run twice: after step 1 and as final check).
- Result: `Tests run: 90, Failures: 0, Errors: 0, Skipped: 0` / `BUILD SUCCESS` / exit 0.
  Includes `AuthFlowTest` (real sign + verify with keys read from `file:config/jwt/...`).
- `ls target/classes` → `application.properties com db import.sql`: no `jwtRS256.*` on the classpath.

## Done-when 2: local dev mode starts and logs in
- Command: `LOCAL_DB_URL='jdbc:h2:file:/tmp/devcheck/gestionale;DB_CLOSE_DELAY=-1;MODE=PostgreSQL;AUTO_SERVER=TRUE' ./mvnw quarkus:dev -Dquarkus.console.enabled=false` (throwaway H2, `./data` untouched).
- `/q/health/ready` → `"status": "UP"` (log: `started in 3.465s. Listening on: http://localhost:8080`).
- Seeded studio + admin via `org.h2.tools.Shell` with an `htpasswd -bnBC 10` bcrypt hash → `(Update count: 1)` ×2.
- `POST /api/auth/login` → `login 200`, `accessToken` present (`eyJ0eXAiOiJKV1QiLCJh...`).
- `GET /api/overview` with bearer → `overview 200`.
- `GET /q/swagger-ui/` → `swagger 200` (still available in dev).
- Dev mode stopped (pkill, port 8080 → `000`), `/tmp/devcheck` removed.
- Log also shows pre-existing, unrelated messages (Testcontainers "no Docker environment" from dev services probing, Hibernate post-boot schema validation CLOB vs LONGVARCHAR on H2); app started and served requests normally.

## Done-when 3: native image (replaced per user answer 5 in plan.md)
The user does not build native locally; the native build + PostgreSQL start run in CI.
- Dockerfile `src/main/docker/Dockerfile.native-multistage` checked by inspection against `Dockerfile.native`:
  Mandrel `ubi9-quarkus-mandrel-builder-image:jdk-21` builder (`/code` owned by `quarkus`, `go-offline` layer,
  `./mvnw -B package -Dnative -DskipTests`), runtime `ubi9/ubi-minimal:9.7`, user 1001, `/work/application`,
  `ENTRYPOINT ["./application","-Dquarkus.http.host=0.0.0.0"]`. `.dockerignore` excludes `config/`, `*.key`, `*.pem`, `.env*`, so no private key reaches the build context.
- Docker daemon is not running locally (`docker info` exit 1), so `docker build --check` was skipped (Rancher Desktop not started, per plan).
- Stack template: `docker compose -f deploy/portainer/stack.yml --env-file deploy/portainer/stack.env.example config` → exit 0 (resolved `DB_URL: jdbc:postgresql://db:5432/gestionale`, image `ghcr.io/saifer88/saas-gestionale:master`, `depends_on db: service_healthy`).
  Without env: exit 1, `required variable POSTGRES_PASSWORD is missing a value`.
- CI `image` job (push to master / tag `v*`) builds the native image with `load: true`, then runs
  `.github/scripts/native-smoke.sh saas-gestionale:smoke`: postgres:16-alpine + image on a docker network, env-provided
  throwaway JWT keys, checks `/q/health/ready` 200, login 200, `GET /api/overview` 200, `/q/swagger-ui/` 404; then pushes.
  This runs on the first push to master (done by the user).
- `bash -n .github/scripts/native-smoke.sh` → exit 0; `shellcheck` v0.10.0 → exit 0 (one SC2015 info fixed).

## Done-when 4: workflow files syntactically valid
- `actionlint` 1.7.12 (downloaded to /tmp via the official script), with shellcheck on PATH:
  `/tmp/actionlint .github/workflows/ci.yml .github/workflows/ghcr-cleanup.yml` → `Found 0 errors in 2 files`, exit 0.
- `snok/container-retention-policy@v3.1.0` inputs cross-checked against its `action.yaml`
  (account, token, image-names, image-tags, tag-selection, cut-off, keep-n-most-recent, dry-run).

## Other requirements
- Swagger off in prod: `quarkus.swagger-ui.always-include=true` removed (build-time flag → UI only in dev/test builds); asserted 404 by the CI smoke test.
- JWT key at runtime: `%dev`/`%test` → `file:config/jwt/jwtRS256.{key,pub}`; `%prod` → `smallrye.jwt.sign.key=${JWT_PRIVATE_KEY}`, `mp.jwt.verify.publickey=${JWT_PUBLIC_KEY}`. No classpath key lookup remains.
- README: one-time local key step, local image build, per-env JWT key generation + single-line values, stack env var table, Portainer deploy, first-admin SQL, CI/release flow, backups/restore, GHCR cleanup. Code fences balanced (28).
- PLAN.md Phase 5 updated (JWT via secret, DB/CORS secrets via env, Swagger off in prod, Docker & CI/CD with sub-bullets checked; pool hardening and multi-operator left open).
- No processes or containers left running (dev mode killed; no containers started).
