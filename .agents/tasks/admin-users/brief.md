# Brief: admin screen for users and studios (queued after `push-overview`)

Launch only after workflow `push-overview-backend-gaps` (wf_083dfe9e15d6b8e7) has finished:
it touches the same areas (auth, Impostazioni, navigation, push subscriptions).

## Task (medium-large: backend + frontend, security-sensitive)
Repo `/Users/pirrima001/coding/personal/saas-gestionale` (Quarkus backend `src/`, React PWA `frontend/`;
rules in `.kiro/steering/*.md`, conventions in `frontend/README.md` and the reports under `.agents/tasks/`).
Add a "Utenti e studi" management screen visible only to `admin` accounts, to create, edit and
"delete" users (accounts) and studios.

## User decisions (binding)
1. "Delete" = **deactivate**, never physical delete. `studio.is_active` and `account.is_active` already
   exist. A deactivated account cannot log in; a deactivated studio disappears from the active list,
   its accounts cannot log in, data is kept, and both can be reactivated.
2. **Temporary password + forced change on first access.** The admin creates an account with a
   temporary password; at the first login the user must set their own password before using the app.
   The admin can re-trigger this at any time for any account: set a new temporary password and force
   the change again.
3. **Admin = platform administrator**: sees and manages every studio and every account (this is already
   how `POST /api/admin/accounts` behaves). `user` = normal app user of one studio.
4. Protections:
   - an admin cannot deactivate or demote themselves, and the last active admin can never be
     deactivated or demoted;
   - a deactivated user loses access **immediately**, not at token expiry (every authenticated request
     must reject tokens of inactive accounts/studios, and of accounts whose credentials were reset
     after the token was issued);
   - deactivating an account (or its studio) removes its push subscriptions.

## Current state (verified)
- `AdminAccountResource` (`@Path("/admin/accounts")`, `@RolesAllowed("admin")`) only has
  `POST` (`RegisterAccountRequest`: studioId or studioName, email, password min 8, displayName, role).
  `AuthService.register` creates the studio when `studioId` is null. No list, edit, deactivate, reset.
- `AuthResource`: `POST /auth/login` (public), `POST /auth/change-password` (admin, user).
- JWT RS256 via smallrye-jwt, claim `studio_id`; `TenantContext` (`@RequestScoped`) is deny-by-default.
  BCrypt passwords. First admin on a fresh DB via the README SQL snippet.
- Frontend: Impostazioni has account/password sections; no admin UI. Session stores `role`.

## Scope
- Backend: endpoints to list/search accounts and studios (with active filter), create/edit studio,
  create/edit account (display name, email, role, studio), deactivate/reactivate both, reset to a new
  temporary password with forced change; login response/JWT exposes "must change password";
  every other endpoint (except change-password and logout-related ones) refuses tokens of accounts
  that must change their password; immediate revocation as in point 4. Schema changes in the
  Liquibase master changelog treated as one consolidated initial schema (v0, user decision): no
  incremental addColumn/alter changeSets; new columns go inside the table's existing createTable
  changeSet (`studio`, `account`), a new table gets its own createTable changeSet in the initial
  sequence. Tests for every rule, including cross-studio and self/last-admin cases.
- Frontend: admin-only section (hidden for `user`; direct URL redirects/403 view), mobile-first with
  desktop layout, same design system, i18n, dark mode; forced "Imposta la tua password" screen after
  login when required; confirmations for deactivation; show the temporary password once with a copy
  action. Where the section lives in navigation is a decision for the planner (respect the user's
  bottom bar: Overview, Agenda, Clienti, Pacchetti, Spese, Servizi; Corsi and Impostazioni under the
  header Menu) and must be reported.
- Open points for the planner to decide and report: temporary password generation (admin-typed vs
  generated), its expiry, how revocation is implemented (e.g. token version / issued-at check), audit
  of admin actions.

## Constraints
- Never git commit/push/stage/stash/reset/checkout; file edits only; no worktree.
- npm with `npm_config_cache=/tmp/gest-npm-cache`; write logs under `.agents/tasks/admin-users/`
  (shell and file tools may not share `/tmp`). Prod is a GraalVM native image built in CI.
- Recreating the local H2 DB will be needed if changesets change (`./dev.sh --reset-db`): say so.

## Done when
`./mvnw test` green with the new tests; in `frontend/` lint, typecheck, `npm test`, `check:gaps`,
build pass; Playwright e2e on the 4 projects with axe clean (admin flows, forced password change,
user without access); manual check with `./dev.sh`; report at
`/Users/pirrima001/coding/personal/saas-gestionale/.agents/tasks/admin-users/report.md`.
