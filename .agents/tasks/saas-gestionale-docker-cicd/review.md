# Review — Docker packaging + GitHub Actions CI/CD (pass 1)

Verdict: APPROVED. No blockers.

Evidence checked:
- Diff and untracked files (`.dockerignore`, `.github/workflows/ci.yml`, `.github/workflows/ghcr-cleanup.yml`, `.github/scripts/native-smoke.sh`, `deploy/portainer/stack.yml`, `deploy/portainer/stack.env.example`, `src/main/docker/Dockerfile.native-multistage`, `.gitignore`, `application.properties`, README, PLAN) against the brief and plan.md (user answers: master as dev branch, vX.Y.Z tags, images `master`+`sha-<7>` / `X.Y.Z`+`X.Y`, backup container, GHCR cleanup, native check moved to CI). `.github/modernize/` and the existing Dockerfiles are untouched.
- verification.md: `./mvnw clean test` 90/0/0 green; dev mode on a throwaway H2 DB logged in (login 200, overview 200, swagger 200 in dev); `docker compose config` exit 0 with the example env and exit 1 without required vars; actionlint 1.7.12 0 errors on both workflows; shellcheck clean. The native build plus PostgreSQL smoke test run in CI on push to master, as the user accepted in answer 5.
- JWT: `application.properties:98-105` drops every classpath lookup. dev/test read `file:config/jwt/…`, and prod reads `${JWT_PRIVATE_KEY}`/`${JWT_PUBLIC_KEY}` inline. `config/jwt/` is git-ignored, and `.dockerignore` excludes `config/`, `*.key` and `*.pem`. The CI test job generates its own throwaway pair.
- Spot-checks for two specific doubts:
  1. Could an unresolved `${JWT_*}` break the build? A prod `./mvnw package -DskipTests` with JWT_* unset succeeded, and the packaged app jar contains no `jwtRS256.*`.
  2. Does SmallRye accept the README's single-line, header-less PEM format? `KeyUtils.tryAsPemSigningPrivateKey` and `KeyUtils.decodePublicKey` (smallrye-jwt 4.6.4) both parse openssl-generated bodies stripped with `grep -v -- ----- | tr -d '\n'` (result: RSA/RSA). `JwtSignatureImpl` uses `tryAsPemSigningPrivateKey` for inline key content.
- Swagger UI: `quarkus.swagger-ui.always-include` is removed, so the UI is in dev/test builds only. The smoke test asserts 404. `/q/*` is permitted, so a missing UI gives 404, not 401.
- Stack (`stack.yml`):
  - The db service uses a persistent volume and a `pg_isready` healthcheck.
  - The app waits for `service_healthy`, publishes only `APP_PORT`, and requires its secrets via `:?`.
  - The backup service is `postgres-backup-local:16` with env-driven retention.
  - There is no Watchtower, webhook or proxy, and no `container_name`, so dev and prod can share the host.
- CI (`ci.yml`):
  - The test job runs on every PR and every push to master, `release/**` and `v*.*.*` tags.
  - The image job runs only for a push to master or a `v` tag. It builds with load, runs the smoke test, then pushes with `provenance`/`sbom` off.
  - Metadata tags match the agreed scheme, and `latest` is disabled.
- Cleanup (`ghcr-cleanup.yml`): only `sha-*` images older than 30 days are deleted, keeping the 10 most recent, plus untagged versions. Version tags and `master` are never matched. Without the token the job is skipped.
- Docs: the README covers the local image build, key generation and single-line values, the env var table, the Portainer deploy, the first admin, the release and hotfix flow, backup and restore, and the cleanup PAT. PLAN.md Phase 5 is updated as requested.

Residual risk, not a blocker: the native build and its runtime behaviour are proven only by the CI smoke test on the first push to master, by user decision.
