# Backend results: admin users and studios

Status: implementation complete. All admin-users tests pass. The single remaining failure is in another workflow's test (see "Verification").

## What changed

### Schema (v0, single consolidated changelog)
- `000b-create-table-account`: new columns inside the existing `createTable`:
  `must_change_password BOOLEAN default false not null`, `temp_password_expires_at TIMESTAMP null`,
  `token_version INT default 0 not null`.
- New changeSet `019-create-table-admin-audit-log` (`createTable admin_audit_log`, index on `target_id`, no FK).
- There are no `addColumn`/`alter` changeSets. The local H2 DB must be recreated: **`./dev.sh --reset-db`**.
  The README and `dev.sh` seed SQL still work because the new columns have defaults.

### Model
- `AccountModel`: `mustChangePassword`, `tempPasswordExpiresAt`, `tokenVersion`.
- `AdminAuditModel` plus the enums `AdminAuditAction` and `AdminAuditTarget`, each with an `AttributeConverter` (`raw()` values).

### Errors
- `ApiError` gains an optional `code` (omitted from JSON when null) and an `ofCode(...)` factory; `ApiError.of(...)` is unchanged.
- `BusinessRuleException` gains an optional `code`, `conflict(code, msg)` and `forbidden(code, msg)`. The mapper passes the code through.

### Auth
- `TokenResponse` gains `mustChangePassword`. The JWT carries the claims `tv` (token version) and `mcp` (must change password).
- `login`: the 401 stays generic for an unknown or inactive account, a wrong password, or an **inactive studio**. A correct but
  expired temporary password returns 401 with code `TEMP_PASSWORD_EXPIRED`. This check runs only after BCrypt matches, so it reveals nothing about which emails exist.
- `POST /auth/change-password` now returns **200 `TokenResponse`** (it used to return 204). It rejects a new password equal to the current one (400),
  clears the flag and the expiry, and runs `tokenVersion++`, which logs out the other devices.
- `AuthService.register` and `RegisterAccountRequest` are removed. Provisioning now lives in `AdminUserService`.

### Revocation and forced change (`com.pirris.security`)
- `AccountStatusAugmentor` (`SecurityIdentityAugmentor`): on every request with a JWT, it runs one JPQL query by primary key over account and studio.
  The request gets a 401 when the account is missing or inactive, the studio is inactive, or `tv` is missing or differs from the stored version. Non-JWT identities from `@TestSecurity` are skipped.
- `PasswordChangeRequiredFilter` (`@ServerRequestFilter`): a token with `mcp=true` gets 403 with code `PASSWORD_CHANGE_REQUIRED` on every endpoint
  except `POST /auth/change-password` and `DELETE /push/subscriptions`.
- Custom claims can arrive as `JsonNumber`/`JsonValue`, so both classes parse them leniently.

### Admin API (role `admin`; resource interfaces + `impl/` with repeated `@Path`)
- `AdminStudioResource` `/admin/studios`: list (`q`, `status` default `active`), create, get, update (name, IANA `timeZone`),
  deactivate, reactivate.
- `AdminAccountResource` `/admin/accounts`: list (`q` over email, display name and studio name; `status` default `all`; `studioId`; `role`),
  create (`studioId` XOR `studioName`, server-generated temporary password returned once), get, update (displayName, email,
  role, studioId), deactivate, reactivate, reset-password.
- DTOs in `com.pirris.dto.admin`: `AdminStudioDto`, `AdminStudioDraftDto`, `AdminAccountDto`, `AdminAccountCreateDto`,
  `AdminAccountUpdateDto`, `AdminAccountCreatedDto`, `TemporaryPasswordDto`.
- Services: `AdminUserService`, `AdminStudioService`, `AdminAuditService`, and `TemporaryPasswordGenerator` (12 characters from `SecureRandom`,
  with no look-alike glyphs). The temporary-password lifetime is set by `gestionale.auth.temp-password-hours=72`.
- Rules and their error codes:
  - `EMAIL_TAKEN` (409): duplicate email, compared trimmed and case-insensitively.
  - `STUDIO_INACTIVE` (409): creating an account in, moving an account to, or reactivating an account of an inactive studio.
  - `SELF_DEACTIVATION` (409): deactivating your own account or your own studio.
  - `SELF_DEMOTION` (409): removing your own admin role.
  - `SELF_RESET` (409): resetting your own password.
  - `ACCOUNT_INACTIVE` (409): resetting the password of an inactive account.
  - `LAST_ADMIN` (409): deactivating or demoting the last active admin, or deactivating the studio that holds it.
    Only an active admin account in an active studio counts as an active admin.
  - An invalid role, an invalid status filter, an invalid time zone, both `studioId` and `studioName`, or neither all return 400. An unknown id returns 404.
- These actions run `tokenVersion++`: reset, deactivate, role change, studio move, and the user's own password change.
- Push subscriptions are deleted when an account is deactivated, when a studio is deactivated (all of its accounts), and when an account moves to another studio.
  The deletion goes through `TenantRunner` and the new `PushSubscriptionRepository.deleteByAccounts`, in the same transaction. Reactivation does not restore subscriptions.
- Audit: every mutation writes one `admin_audit_log` row in the same transaction. `detail` holds field names and role or studio transitions only, never secrets.
  Idempotent no-ops and refused requests write nothing.

### Docs
- `README.md`: the list of admin endpoints and rules, a note that the seed SQL still works, and the `./dev.sh --reset-db` reminder.

## Tests added or updated
- `AuthFlowTest` (updated): an admin creates an account, it logs in with `mustChangePassword=true`, a wrong password gives 401, change-password gives 200 with a new token,
  and afterwards the old temporary password gives 401.
- `AdminAccountApiTest`: create (new or existing studio, defaults, normalization), validation 400s, `EMAIL_TAKEN`, list filters
  `q`/`status`/`studioId`/`role` (cross-studio), edit name/email/role/studio, `STUDIO_INACTIVE`, deactivate and reactivate (idempotent),
  reactivation blocked by an inactive studio, reset (new password, flag and expiry set, the old temporary password is rejected), `ACCOUNT_INACTIVE`, 404s,
  no secrets in the DTO, role `user` gets 403 and anonymous gets 401 on all 13 admin endpoints.
- `AdminStudioApiTest`: create (default zone, invalid zone, blank name), edit, 404, the default list hides inactive studios and
  `status=all|inactive` shows them, an admin sees studios created by another admin, account counts, idempotency.
- `AdminProtectionsTest`: `SELF_DEACTIVATION` (account and studio), `SELF_DEMOTION`, `SELF_RESET`, `LAST_ADMIN` (deactivate, demote,
  and via studio deactivation), two admins (one can be deactivated or demoted), an admin of an inactive studio does not count.
- `AccountRevocationTest`: 401 for the token of a deactivated account (still 401 after reactivation), for the token of an account in a deactivated studio,
  for a token issued before a reset, after a role change or studio move, for a token without `tv`, and for an unknown account. An `mcp` token gets 403
  `PASSWORD_CHANGE_REQUIRED` on the clients, overview and POST clients endpoints, while change-password and DELETE push subscriptions still work. The full temporary-password flow is covered: the old token
  is revoked, and other devices are logged out. A new password equal to the current one is rejected. `TEMP_PASSWORD_EXPIRED` is returned only with the correct password. Login returns the generic 401
  for a deactivated account or a deactivated studio, and login works again after reactivation.
- `AdminPushCleanupTest`: deactivating an account or a studio, or moving an account, removes only the affected subscriptions. Reactivation does not restore them.
- `AdminAuditTest`: each of the 9 actions writes one row with the right actor and target, no row contains a temporary password,
  and refused requests and no-ops write nothing.
- `TemporaryPasswordGeneratorTest` (unit): length, alphabet, and uniqueness over 2000 draws.
- `ResourceRegistrationSmokeTest`: the admin resources are registered (admin gets 200, anonymous gets 401).
- `support/TestTokens` now issues `tv` from the DB and `mcp=false`, with overloads for the role and for explicit `tv`/`mcp`. New helper `support/AdminApi`.

## OpenAPI snapshot
Regenerated from the current backend with
`./mvnw -q -o -DskipTests package -Dquarkus.smallrye-openapi.store-schema-directory=<repo>/frontend/openapi`,
then `rm -f frontend/openapi/openapi.yaml`. The result (`EXIT 0`) is in `openapi-gen.log`. `frontend/openapi/openapi.json` now contains all 9
`/api/admin/*` paths and `TokenResponse.mustChangePassword`. The snapshot also includes the parallel overview workflow's
backend changes as they stood at generation time. `npm run gen:api` is left to the frontend step. The `package` build also
proves the jar builds; the native-image smoke test runs only in CI.

## Verification
- The working tree is shared with the user's `./dev.sh` (PID on 8080, which writes `target/`) and with the parallel overview workflow.
  So the suite runs on a private rsync copy of the backend, via `.agents/tasks/admin-users/run-tests.sh`:
  `./mvnw -o test -Dquarkus.http.test-port=0` (test profile, H2 in-memory, random port). The script retries the sync while the
  other workflow's half-done edits break compilation. One such break, a duplicate `TrainingSessionRepository.listByStatus`, was reported to the orchestrator, which fixed it.
- Run 1 (`backend-test-run1.log`): 232 tests, 3 failures.
  - Two were mine: test fixtures with the non-BCrypt hash `"x"` reaching `change-password` (`AuthFlowTest`, `AccountRevocationTest`). I fixed the tests to set a real BCrypt hash.
  - One was `OverviewFinanceTest` (see below).
- Run 2 (`backend-test.log`): **234 tests, 1 failure, 0 errors** (`MVN_EXIT 1`).
  - All new and updated tests pass: AccountRevocationTest 14/14, AdminAccountApiTest 14/14, AdminStudioApiTest 5/5,
    AdminProtectionsTest 10/10, AdminPushCleanupTest 4/4, AdminAuditTest 4/4, AuthFlowTest 5/5,
    TemporaryPasswordGeneratorTest 2/2, ResourceRegistrationSmokeTest, SchemaMappingTest (Liquibase on H2 plus the mapping), and all pre-existing suites.
  - The only failure is `OverviewFinanceTest.previousMonthAnchorMovesPeriodFiguresButNotTheForecast`: `period.weekStart` was expected to be
    `2038-02-07` but was `2038-02-08`. It is an untracked test of the parallel `overview-full-swift-parity` workflow, about week-start date
    logic in the Overview, and it does not touch auth or admin code. I left it alone, as the orchestrator instructed.
- Local H2 has to be recreated after this change: `./dev.sh --reset-db`, run by the user in their own session.
