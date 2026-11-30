# Implementation Plan — Docker packaging + GitHub Actions CI/CD

Repo: `/Users/pirrima001/coding/personal/saas-gestionale` (no worktree, work in place).
Hard rules: NEVER run `git commit`, `git push`, `git tag`, `git add`, `git mv`, `git rm` or any
other staging operation. Use plain `mv`/`rm` for file moves. Do not touch `.github/modernize/`,
the existing `src/main/docker/Dockerfile.*` files, or anything unrelated.

## User answers to the open points (verbatim)

> 1. Yes, the backup container as recommended.
> 2. Tag format as recommended: vX.Y.Z; prod images X.Y.Z + X.Y, no latest; dev images main + sha-<7>.
> 3. Yes, GHCR cleanup as recommended.
> 4. KEEP `master`. Workflows trigger on `master`; it plays the role of the always-working dev branch. Use "master" wherever the plan said "main", including the dev image's moving tag (e.g. `master`, or keep the name `dev` if clearer; your call, document it).
> 5. The user does NOT build native locally; local work is JVM only (quarkus dev). The native image build and the docker verification run in CI, from pushes to master. So drop the "build the native image locally and start it against PostgreSQL" acceptance check. Replace it with these checks: the Dockerfile/workflow are correct by inspection; the workflow is valid (actionlint if available); the stack template is valid (`docker compose config` if docker is available, otherwise skip); ./mvnw test passes; dev mode still starts and logs in with the relocated key. Consider adding a CI smoke step after the build: start the image against a postgres service container and hit /q/health. Do not depend on Rancher Desktop running locally.
> 6. As recommended: a README SQL snippet, no code change.
> 7. JWT keys plan OK.

The recommendations those answers accept:
- (1) Backup: a `prodrigestivill/postgres-backup-local` service in the same stack template. It runs a daily pg_dump to a dedicated volume and keeps 7 daily, 4 weekly and 6 monthly dumps. Schedule and retention are set by stack env vars.
- (2) Releases: git tags `vX.Y.Z`. A hotfix gets a new patch tag on the same `release/*` branch, and tags are never moved. Prod images are tagged `X.Y.Z` and `X.Y`, with no `latest`.
- (3) GHCR cleanup: a weekly workflow that deletes `sha-*` images older than 30 days while keeping the 10 most recent, plus untagged versions. It never touches version tags or the moving dev tag.
- (6) Admin bootstrap: a README SQL snippet run from the db container console. No code change.
- (7) JWT keys:
  - The local key pair moves to `config/jwt/` (git-ignored, outside the classpath).
  - CI generates a throwaway pair for the tests.
  - Dev and prod stacks pass `JWT_PRIVATE_KEY`/`JWT_PUBLIC_KEY` as single-line PEM body env vars.

## Decisions taken in this plan

- **Dev image tags:** `master` (moving tag) plus `sha-<7 chars>`. I picked `master` over `dev` so the tag names the branch the image comes from, which keeps it consistent with point 4. The README documents this.
- **JWT config by profile:**
  - `%dev`/`%test` read `file:config/jwt/jwtRS256.key` and `file:config/jwt/jwtRS256.pub`. The paths are relative to the working directory, which is the project root for `quarkus:dev` and surefire. SmallRye's `ResourceUtils` handles the `file:` prefix, checked in smallrye-jwt-common 4.6.4.
  - `%prod` reads the key contents inline from env: `smallrye.jwt.sign.key=${JWT_PRIVATE_KEY}` and `mp.jwt.verify.publickey=${JWT_PUBLIC_KEY}`.
  - The base (profile-less) `*.location` lines are removed, so no key is looked up on the classpath anywhere.
  - Both keys come from env because the user wants a different key per environment. A tracked public key would not match those private keys.
  - `src/main/resources/jwtRS256.pub` moves to `config/jwt/` with the private key. `config/jwt/` is git-ignored as a whole.
- **Swagger UI off in prod:** remove `quarkus.swagger-ui.always-include=true`. This is a build-time flag, so without it the UI is included only in dev/test builds. The OpenAPI schema at `/q/openapi` stays, which the brief does not forbid.
- **Dockerfile:** a new multi-stage `src/main/docker/Dockerfile.native-multistage` with build context at the repo root.
  - Builder: `quay.io/quarkus/ubi9-quarkus-mandrel-builder-image:jdk-21`, running `./mvnw -B package -Dnative -DskipTests`.
  - Runtime: `registry.access.redhat.com/ubi9/ubi-minimal:9.7`, the same base and layout (user 1001, `/work/application`) as the existing `Dockerfile.native`.
  - The Dockerfile has no arch pin. CI passes `--platform linux/amd64`.
- **CI image build:**
  - The job builds with `load: true`, runs a smoke test, then pushes with the same tags and the GHA cache, so the push step is a cache hit.
  - `provenance: false` and `sbom: false` produce a single-manifest image. Without that, buildx creates untagged attestation children, which would conflict with the untagged-version cleanup.
  - The smoke test starts postgres:16-alpine and the image on a docker network and waits for `/q/health/ready`. It inserts an admin with pgcrypto `crypt(...,gen_salt('bf'))`. That produces `$2a$` hashes, which Elytron `ModularCrypt` accepts (checked). It then logs in, calls `GET /api/overview` with the token (expects 200), and checks that `/q/swagger-ui` is not served (expects 404).
- **GHCR cleanup token:** `snok/container-retention-policy@v3.1.0` with a classic PAT stored as the secret `GHCR_CLEANUP_TOKEN` (scopes `read:packages`, `delete:packages`). Its README says tag filters (`image-tags: "sha-*"`) do not work with `GITHUB_TOKEN`. If the secret is missing, the job skips with a notice instead of failing.
- **Stack:** one template, `deploy/portainer/stack.yml`, used for both dev and prod, plus `deploy/portainer/stack.env.example`.
  - It has no `container_name`, because dev and prod share one host and Portainer prefixes volumes and networks per stack.
  - Each stack sets its own `APP_PORT`.
  - Required vars use `${VAR:?…}`.
- **Postgres version:** 16 for db, backup image tag and smoke test.

## Steps

- [ ] 1. Relocate the JWT keys and make the config profile-aware; turn Swagger UI off in prod.
      - Run `mkdir -p config/jwt && mv src/main/resources/jwtRS256.key src/main/resources/jwtRS256.pub config/jwt/` with plain `mv` (no `git mv`).
      - In `.gitignore`, after the JWT comment block, add `config/jwt/` and update the comment: keys live in `config/jwt/` locally, and in the stacks they come from `JWT_PRIVATE_KEY`/`JWT_PUBLIC_KEY`.
      - In `application.properties`, replace the two base key lines with:
        ```
        %dev.mp.jwt.verify.publickey.location=file:config/jwt/jwtRS256.pub
        %dev.smallrye.jwt.sign.key.location=file:config/jwt/jwtRS256.key
        %test.mp.jwt.verify.publickey.location=file:config/jwt/jwtRS256.pub
        %test.smallrye.jwt.sign.key.location=file:config/jwt/jwtRS256.key
        # prod (native image): PEM body (base64, single line, PKCS#8 private key) from env
        %prod.mp.jwt.verify.publickey=${JWT_PUBLIC_KEY}
        %prod.smallrye.jwt.sign.key=${JWT_PRIVATE_KEY}
        ```
        Update the comments to match. Delete `quarkus.swagger-ui.always-include=true` and rewrite its comment ("Swagger UI only in dev/test builds; excluded from the prod/native build").
      - Keep `mp.jwt.verify.issuer`.
      - If the native build later rejects a missing `${JWT_*}` at build time (it should not, because these are runtime properties), fall back to `${JWT_PRIVATE_KEY:}` and record it.
      Files: `src/main/resources/application.properties`, `.gitignore`, key files moved to `config/jwt/`.
      Verify: `./mvnw test`. All 90 tests pass, including `AuthFlowTest.adminRegistersThenAccountLogsIn`, which signs and verifies a real token with the relocated keys. Also confirm `ls target/classes/jwtRS256.*` finds nothing after `./mvnw clean test`.

- [ ] 2. Verify that local dev mode starts and logs in with the relocated key, on a throwaway H2 DB so the user's `./data` is untouched.
      ```
      LOCAL_DB_URL='jdbc:h2:file:/tmp/devcheck/gestionale;DB_CLOSE_DELAY=-1;MODE=PostgreSQL;AUTO_SERVER=TRUE' \
        nohup ./mvnw quarkus:dev -Dquarkus.console.enabled=false > /tmp/devcheck.log 2>&1 &
      ```
      - Wait until `curl -s localhost:8080/q/health/ready` returns UP.
      - Hash a password with `htpasswd -bnBC 10 "" devpass | tr -d ':\n'`. The `$2y$` prefix is accepted by Elytron.
      - Insert a studio and an admin account through the H2 shell: `java -cp ~/.m2/repository/com/h2database/h2/2.4.240/h2-2.4.240.jar org.h2.tools.Shell -url '<same url>' -user sa -password '' -sql "INSERT INTO studio(id,name,is_active,created_at,updated_at) VALUES (RANDOM_UUID(),'Dev check',TRUE,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP); INSERT INTO account(id,studio_id,email,password_hash,display_name,role_raw,is_active,created_at,updated_at) SELECT RANDOM_UUID(),id,'admin@devcheck.local','<hash>','Admin','admin',TRUE,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP FROM studio WHERE name='Dev check';"`.
      - `POST /api/auth/login` with that email and password must return 200 with `accessToken`.
      - `GET /api/overview` with `Authorization: Bearer <token>` must return 200.
      - `/q/swagger-ui/` must still return 200 in dev.
      - Stop dev mode (kill the PID) and run `rm -rf /tmp/devcheck`.
      Files: none.
      Verify: the three HTTP status codes above.

- [ ] 3. Add the native multi-stage Dockerfile and a root `.dockerignore`.
      - `src/main/docker/Dockerfile.native-multistage`:
        - Header comment with the build command: `docker build -f src/main/docker/Dockerfile.native-multistage --platform linux/amd64 -t saas-gestionale:local .`. Note that this is slow under emulation on Apple Silicon and that CI is the normal build path.
        - Stage `build` (Mandrel `jdk-21` builder): `USER root` only if needed for chown, `COPY --chown=quarkus:quarkus mvnw pom.xml ./`, `.mvn/`, then `RUN ./mvnw -B dependency:go-offline -q` for layer caching, then `COPY src src` and `RUN ./mvnw -B package -Dnative -DskipTests`.
        - Runtime stage: copy the existing `Dockerfile.native` body, using `COPY --from=build --chown=1001:root --chmod=0755 /code/target/*-runner /work/application`, `EXPOSE 8080`, `USER 1001` and `ENTRYPOINT ["./application","-Dquarkus.http.host=0.0.0.0"]`. Set WORKDIR `/code` in the build stage.
      - `.dockerignore` excludes: `target/`, `data/`, `.data/`, `config/`, `.git/`, `.github/`, `.agents/`, `.kiro/`, `graphify-out/`, `*.key`, `*.pem`, `.env*`, `.idea/`, `.vscode/`. With `config/jwt` excluded, no private key can reach the build context.
      Files: `src/main/docker/Dockerfile.native-multistage`, `.dockerignore`.
      Verify: review it by eye against `Dockerfile.native`. If a docker daemon is running, run `docker build --check -f src/main/docker/Dockerfile.native-multistage .` (lint only). Do not start Rancher Desktop for this. The real build is verified by the CI job from step 5.

- [ ] 4. Add the Portainer stack template and env example.
      - `deploy/portainer/stack.yml` services:
        - `db`: `postgres:16-alpine`, `restart: unless-stopped`, env `POSTGRES_DB/USER/PASSWORD` (required, `${POSTGRES_PASSWORD:?…}`), volume `pgdata:/var/lib/postgresql/data`, healthcheck `pg_isready -U $${POSTGRES_USER} -d $${POSTGRES_DB}` (interval 10s, retries 10, start_period 20s). No published port.
        - `app`: `ghcr.io/saifer88/saas-gestionale:${IMAGE_TAG:?…}`, `restart: unless-stopped`, `depends_on: db: condition: service_healthy`, `ports: "${APP_PORT:-8080}:8080"`. Env: `DB_URL=jdbc:postgresql://db:5432/${POSTGRES_DB}`, `DB_USER`, `DB_PASSWORD` (mapped from the POSTGRES_* values), `CORS_ORIGINS` (required), `JWT_PRIVATE_KEY` (required), `JWT_PUBLIC_KEY` (required).
        - `backup`: `prodrigestivill/postgres-backup-local:16`, `restart: unless-stopped`, `depends_on` db healthy. Env: `POSTGRES_HOST=db`, the DB, user and password, `SCHEDULE=${BACKUP_SCHEDULE:-@daily}`, `BACKUP_KEEP_DAYS=${BACKUP_KEEP_DAYS:-7}`, `BACKUP_KEEP_WEEKS=${BACKUP_KEEP_WEEKS:-4}`, `BACKUP_KEEP_MONTHS=${BACKUP_KEEP_MONTHS:-6}`, `HEALTHCHECK_PORT=8080`. Volume `pgbackups:/backups`.
        - Named volumes `pgdata` and `pgbackups`. No `container_name`, no reverse proxy, no Watchtower.
      - Header comments: one template for dev and prod; set per stack `IMAGE_TAG` (`master` for dev, `X.Y.Z` for prod) and a distinct `APP_PORT`.
      - `deploy/portainer/stack.env.example`: every variable with placeholder values and comments. JWT values are shown as `<single-line base64 PEM body>`.
      Files: `deploy/portainer/stack.yml`, `deploy/portainer/stack.env.example`.
      Verify: `docker compose -f deploy/portainer/stack.yml --env-file deploy/portainer/stack.env.example config` prints the resolved config with exit 0 (compose parsing needs no daemon). Also check that the command without `--env-file` fails on the required vars. If the `docker` CLI is missing, skip and say so.

- [ ] 5. Add the CI workflow and the smoke-test script.
      - `.github/scripts/native-smoke.sh` (bash, `set -euo pipefail`, takes the image ref as `$1`):
        - Create network `smoke`.
        - Start `postgres:16-alpine` as `smoke-db` (DB, user `gestionale`, password `smoke`) and wait for `pg_isready` (up to 60s).
        - Generate an RSA 2048 PKCS#8 key pair with `openssl genpkey`/`openssl pkey -pubout` in a temp dir and turn each into a single-line body with `grep -v -- ----- | tr -d '\n'`.
        - Run the image as `smoke-app` with `-p 8080:8080` and `DB_URL=jdbc:postgresql://smoke-db:5432/gestionale`, DB_USER, DB_PASSWORD, `CORS_ORIGINS=http://localhost`, JWT_PRIVATE_KEY and JWT_PUBLIC_KEY.
        - Poll `http://localhost:8080/q/health/ready` until 200 (up to 90s).
        - `docker exec smoke-db psql -U gestionale -d gestionale -v ON_ERROR_STOP=1 -c "CREATE EXTENSION IF NOT EXISTS pgcrypto; INSERT INTO studio … gen_random_uuid() …; INSERT INTO account … crypt('smoke-pass', gen_salt('bf',10)) …"`, using the column lists from the `studio`/`account` changeSets.
        - `POST /api/auth/login` must return 200 with `accessToken`, extracted with `jq -r .accessToken`. `GET /api/overview` with the bearer token must return 200. `/q/swagger-ui/` must return 404.
        - A `trap` on EXIT prints `docker logs smoke-app` on failure and removes the containers and network.
      - `.github/workflows/ci.yml`:
        - `on: push: branches [master, 'release/**'], tags ['v*.*.*']; pull_request:`.
        - `concurrency: ${{ github.workflow }}-${{ github.ref }}` with cancel-in-progress.
        - Top-level `permissions: contents: read`.
        - Job `test` (ubuntu-latest): `actions/checkout@v4`, `actions/setup-java@v4` (temurin 21, `cache: maven`), a step that generates `config/jwt/jwtRS256.key`/`.pub` with the same openssl commands as the README, then `./mvnw -B test`.
        - Job `image`:
          - `needs: test`, `if: github.event_name == 'push' && (github.ref == 'refs/heads/master' || startsWith(github.ref, 'refs/tags/v'))`, `permissions: contents: read, packages: write`, `timeout-minutes: 60`.
          - Steps: checkout, `docker/setup-buildx-action@v3`, `docker/login-action@v3` (ghcr.io, `github.actor`, `secrets.GITHUB_TOKEN`).
          - `docker/metadata-action@v5` with images `ghcr.io/saifer88/saas-gestionale`, `flavor: latest=false` and tags `type=raw,value=master,enable={{is_default_branch}}`, `type=sha,prefix=sha-,format=short,enable={{is_default_branch}}`, `type=semver,pattern={{version}}`, `type=semver,pattern={{major}}.{{minor}}`. Default branch is master, checked: `origin/HEAD -> origin/master`.
          - `docker/build-push-action@v6` (file `src/main/docker/Dockerfile.native-multistage`, `platforms: linux/amd64`, `load: true`, `push: false`, `tags: saas-gestionale:smoke`, `cache-from: type=gha`, `cache-to: type=gha,mode=max`, `provenance: false`, `sbom: false`).
          - `run: .github/scripts/native-smoke.sh saas-gestionale:smoke`.
          - A second `docker/build-push-action@v6` with the same file, platform, cache and attestation flags, plus `push: true` and the metadata tags and labels.
        - Release branches and PRs run only `test`.
      Files: `.github/workflows/ci.yml`, `.github/scripts/native-smoke.sh` (`chmod +x`).
      Verify:
      - Run `actionlint` on the workflows dir. If it is not installed, run `brew install actionlint` first. If installing is not possible, use the official download script into `/tmp`: `bash <(curl -sSfL https://raw.githubusercontent.com/rhysd/actionlint/main/scripts/download-actionlint.bash) latest /tmp` and run `/tmp/actionlint`. Expect exit 0; actionlint also runs shellcheck on `run:` blocks if shellcheck is present.
      - `bash -n .github/scripts/native-smoke.sh` and `shellcheck` if available.
      - The real native build and smoke test run in CI on the first push to master, which the user does.

- [ ] 6. Add the GHCR cleanup workflow.
      - `.github/workflows/ghcr-cleanup.yml`: `on: schedule: cron '0 3 * * 1'` (weekly, Monday 03:00 UTC) plus `workflow_dispatch` with a boolean `dry-run` input (default false). Job `permissions: packages: write`.
      - First step: check whether `secrets.GHCR_CLEANUP_TOKEN` is empty (through `env:`). If it is, emit `::notice::` and set an output that skips the next steps.
      - Step `snok/container-retention-policy@v3.1.0` with `account: user`, `token: ${{ secrets.GHCR_CLEANUP_TOKEN }}`, `image-names: saas-gestionale`, `image-tags: "sha-*"`, `tag-selection: tagged`, `cut-off: 30d`, `keep-n-most-recent: 10`, and `dry-run` from the input (false on schedule).
      - Second snok step: `tag-selection: untagged`, `cut-off: 1d`, same names.
      - Version tags (`X.Y.Z`, `X.Y`) and `master` never match `sha-*`.
      Files: `.github/workflows/ghcr-cleanup.yml`.
      Verify: `actionlint` exits 0 on both workflow files.

- [ ] 7. Update the docs (in Italian, matching the existing README/PLAN style).
      - `README.md`:
        - Quick Start: replace the "Dev mode" section with a one-time JWT key setup. Give the existing-user `mv` command and, for a fresh clone, the `mkdir -p config/jwt && openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 -out config/jwt/jwtRS256.key && openssl pkey -in config/jwt/jwtRS256.key -pubout -out config/jwt/jwtRS256.pub` commands. Keep `./mvnw quarkus:dev`/`quarkus dev`, and note that Swagger is available only in dev.
        - New section "🐳 Docker & CI/CD" with these parts:
          (a) Build the image locally with the `docker build` command from step 3. It needs no local GraalVM, is amd64, and is slow on Apple Silicon.
          (b) Generate the per-environment JWT keys and their single-line values for Portainer: the `grep -v -- ----- file | tr -d '\n'` command for each key. Use different keys for dev and prod.
          (c) A table of the stack env vars, using the step 4 variables, with required/default per variable.
          (d) Deploy in Portainer CE: Stacks → Add stack → paste `deploy/portainer/stack.yml` → env vars. Make the GHCR package public after the first push (Package settings → visibility), or add registry credentials. Updating a stack means re-pulling the image.
          (e) First-admin SQL snippet for the db container console, with `CREATE EXTENSION IF NOT EXISTS pgcrypto` and studio and account inserts using `crypt('<password>', gen_salt('bf',10))`.
          (f) Release flow: `master` = dev, and every push builds `master` + `sha-xxxxxxx`. `git switch -c release/X.Y master` → `git tag vX.Y.0` → push → image `X.Y.0` + `X.Y`. Hotfix commits go on `release/X.Y`, then tag `vX.Y.1`. Merge the release branch back to master manually once prod is stable. Release branches run only the tests.
          (g) Backups: the volume `pgbackups`, retention, and the restore command with `gunzip -c … | psql`.
          (h) GHCR cleanup: the `GHCR_CLEANUP_TOKEN` classic PAT with `read:packages` and `delete:packages`, and what gets deleted.
      - `PLAN.md` Phase 5:
        - Split "Hardening config PostgreSQL (pool, segreti via env) e chiave JWT via secret" so that "chiave JWT via secret (env, fuori dal classpath)" and "segreti DB/CORS via env dello stack" are `[x]`.
        - Mark "Dockerizzazione e CI/CD" `[x]`, with sub-bullets: immagine nativa multi-stage, CI test + push GHCR, stack Portainer con Postgres + backup, cleanup GHCR.
        - Add `[x] Swagger UI disattivata in prod`.
        - Leave "Più operatori per studio" unchecked.
      Files: `README.md`, `PLAN.md`.
      Verify: read both files once rendered (headings and code fences balanced). Every command in the README matches the files from steps 1–6 (paths, env var names, image name `ghcr.io/saifer88/saas-gestionale`).

- [ ] 8. Final verification.
      - Run `./mvnw clean test` and confirm it is green (90 tests).
      - Re-run `actionlint` and `docker compose … config` from steps 4–6.
      - Run `git status --short` and confirm only the intended paths changed: `.gitignore`, `application.properties`, `src/main/resources/jwtRS256.pub` deleted (moved), `README.md`, `PLAN.md`, `.dockerignore`, `src/main/docker/Dockerfile.native-multistage`, `deploy/`, `.github/workflows/`, `.github/scripts/`. `config/jwt/` must not appear because it is ignored.
      - Stage nothing.

## How each Done-when criterion is verified

| Criterion | Verification |
|---|---|
| `./mvnw test` passes | Steps 1 and 8: `./mvnw clean test`, 90 tests green with keys from `config/jwt/` |
| Local dev mode starts and can log in | Step 2: `quarkus:dev` on a throwaway H2 file DB, admin inserted, `POST /api/auth/login` 200, `GET /api/overview` 200 |
| Native image builds via Docker and starts against PostgreSQL, login with env key (replaced per user answer 5) | Locally: Dockerfile and stack checked by eye, `docker compose config` exit 0. In CI, on push to master: `image` job builds the native image, then `native-smoke.sh` starts it against postgres:16 with env-provided JWT keys and checks health 200, login 200, overview 200, swagger 404 |
| Workflow files syntactically valid | Steps 5, 6 and 8: `actionlint` exit 0 |
| Swagger off in prod | Removing `always-include` (step 1); smoke test asserts `/q/swagger-ui/` 404 on the native image |

## Digest

- `src/main/resources/application.properties`:
  - OpenAPI block: `quarkus.swagger-ui.always-include=true` (delete it) plus comment "keep it available in prod too".
  - JWT block: `mp.jwt.verify.publickey.location=jwtRS256.pub` and `smallrye.jwt.sign.key.location=jwtRS256.key` (replace them with the profile lines from step 1). `mp.jwt.verify.issuer` stays.
  - `%prod` DB_URL/DB_USER/DB_PASSWORD and `CORS_ORIGINS` are already env-driven, so leave them.
  - `/q/*` is permitted (health is open).
  - Covered by `AuthFlowTest` (real sign/verify).
- `src/main/resources/jwtRS256.key` (git-ignored, PKCS#8 `BEGIN PRIVATE KEY`) and `jwtRS256.pub` (tracked): move both to `config/jwt/`.
- `.gitignore`: already ignores `*.key`, `*.pem`, `.env`, `.env.*.local`, then `!*.pub`. Add `config/jwt/` after `!*.pub`. `stack.env.example` is not matched by any ignore rule.
- `src/main/docker/Dockerfile.native`: runtime pattern to copy (ubi9-minimal:9.7, `/work`, chown 1001:root, `ENTRYPOINT ["./application","-Dquarkus.http.host=0.0.0.0"]`). Leave it unchanged. `.mvn/wrapper/maven-wrapper.properties` exists.
- `pom.xml`: `native` profile activated by `-Dnative` (sets `quarkus.native.enabled=true`, jar disabled). Quarkus 3.39.5, Java 21. No change.
- DB schema for the admin inserts (`db.changelog-master.xml`):
  - `studio(id UUID, name, is_active, created_at, updated_at)`
  - `account(id, studio_id, email UNIQUE, password_hash, display_name, role_raw, is_active, created_at, updated_at)`
- `AuthService.login` uses `BcryptUtil.matches`. Elytron `ModularCrypt` decodes `$2a$`/`$2y$`.
- Endpoints: `POST /api/auth/login` (public), `GET /api/overview` (`@RolesAllowed admin,user`, optional `reference`).
- `README.md` (119 lines): sections Quick Start/Prerequisiti/Dev mode/Test/Migrazioni, Architettura, Stato & Roadmap, Schema. `PLAN.md` "## Phase 5: Produzione 🚀" is at lines 145–149.
- Environment facts:
  - git branch `master`, remote `Saifer88/saas-gestionale`, `origin/HEAD -> origin/master`.
  - Host is arm64. The docker CLI is present (Rancher Desktop) but the daemon is down; `docker compose config` still works without it.
  - `actionlint` is not installed. `htpasswd` and `openssl` are available. The H2 jar is at `~/.m2/repository/com/h2database/h2/2.4.240/h2-2.4.240.jar`.
- Verified today: the repo state was read. I did not run the test suite in this step; the brief reports 90 green with `./mvnw test`.
