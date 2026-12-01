# Backend review: admin users and studios
Verdict: APPROVED. No blockers.

Evidence checked (diff read, recorded results read, suites not re-run):
- Authorization: `AdminAccountResource` and `AdminStudioResource` are `@RolesAllowed("admin")` at interface level. The impls repeat `@Path`. `/api/*` is `authenticated`, and only `/api/auth/login` is public. Tests cover user 403 and anonymous 401 on all admin endpoints.
- Revocation: `AccountStatusAugmentor` runs on every JWT request and rejects (401) a missing or inactive account, an inactive studio, and a missing or different `tv`. Deactivation, reset, role change, studio move and password change all bump `tokenVersion`. Covered by `AccountRevocationTest`.
- Forced change: `PasswordChangeRequiredFilter` returns 403 `PASSWORD_CHANGE_REQUIRED` for `mcp=true` tokens on every endpoint except change-password and DELETE push subscriptions. Login's 401 is generic, and the expired-temp-password code appears only after the BCrypt match.
- Protections: `SELF_DEACTIVATION` (account and studio), `SELF_DEMOTION`, `SELF_RESET`, and `LAST_ADMIN` (counting only active admins in active studios, including the studio-deactivation path). Each is tested in `AdminProtectionsTest`.
- Deactivate, not delete: no physical delete exists. Reactivation is supported.
- Push removal: through `TenantRunner` and the tenant-aware `deleteByAccounts`, in the same transaction. It runs on account deactivation, studio deactivation and studio move. `AdminPushCleanupTest` checks that only the affected subscriptions are removed.
- v0 changelog: the new account columns sit inside the existing `000b` createTable. `019` is a new createTable (no alter or addColumn). The seed SQL still works because the columns have defaults.
- Secrets: the audit `detail` never holds a password. The temporary password is returned once and only the hash is stored.

Residual notes (not blockers):
- Reactivating a studio makes still-unexpired tokens of its accounts valid again, because studio deactivation does not bump the accounts' `tv`. Account deactivation does bump it.
- `OverviewFinanceTest.previousMonthAnchor...` fails in the recorded run. It belongs to the parallel overview workflow and touches no admin or auth code. All admin-users tests pass (234 tests, 1 unrelated failure).
