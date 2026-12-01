# Frontend results: "Utenti e studi" (admin only)

No `frontend-review.json` existed, so this is the implementation pass. No git commands were run (file edits only).

## What was built (`frontend/`)
- **API layer**: `src/api/admin.ts` (all 9 `/api/admin/*` endpoints, query keys), types in `api/types.ts` (`AdminAccount`, `AdminStudio`, `AdminAccountCreated`, `TemporaryPassword`, `ApiError.code`), `ApiRequestError.code`, `changePassword` now returns `TokenResponse`.
  The OpenAPI snapshot types `POST /admin/accounts` as `unknown`, so `AdminAccountCreated` is hand-written in `types.ts`.
- **Forced password change**: `Session.mustChangePassword` (old stored sessions read as false), `AuthProvider.replaceSession`, `RequireAuth` redirects everything to `/imposta-password` (top-level route outside the shell, `?next` kept), `ForcedPasswordPage` ("Imposta la tua password", with "Esci"), `ChangePasswordForm` stores the fresh token (also used by Settings). `LoginPage` goes to the forced screen and shows a specific message for `TEMP_PASSWORD_EXPIRED`. `http.ts` turns a 403 `PASSWORD_CHANGE_REQUIRED` into a flagged session (defensive).
- **Navigation**: section `admin` (`/utenti`, `ShieldCheck`, label "Utenti e studi", group app, before Impostazioni, `adminOnly`). Not in the bottom bar (still Panoramica, Agenda, Clienti, Pacchetti, Spese, Servizi). Listed in `/altro` (header Menu) and the desktop sidebar, filtered out for `user` (`sectionsForRole`, `moreSectionsFor(compact, role)`).
- **Access guard**: `RequireAdmin` shows a 403 view ("Non hai accesso a questa sezione", link to Panoramica) for non-admins at `/utenti`.
- **Feature `src/features/admin`**: two tabs (Utenti / Studi, `?scheda=studi`), search, status filter (`?stato=`), cards on phones and table rows from `lg`, create/edit sheets (`?utente=`, `?studio=`), deactivate (confirmation, undo toast) / reactivate, reset password (confirmation), `TemporaryPasswordDialog` (shown once, monospace, copy action with fallback selection, expiry, closes only with the button, mutation `gcTime: 0` so the secret is not kept in the cache). Self protections shown (own row: deactivate/reset disabled, own role select disabled); backend error codes mapped to messages (`EMAIL_TAKEN` on the email field). i18n namespace `admin`, light and dark.
- **Mocks**: `mocks/handlers/admin.ts` implements every endpoint, rule and error code of the contract; `auth.ts` handlers log in against real mock accounts (seed: `paola@studio.it` admin, `luca@palestra.it` user, `marta@palestra.it` inactive; unknown emails still log in as Paola), expiry, `mustChangePassword`, change-password returning a token, `mcp` 403 in `requireAuth`. `db.ts` gains `studios` and `accounts` (a stored state without them is reseeded; storage key unchanged).
- **README**: new "Utenti e studi" / "Prima password" paragraph.
- Config: `playwright.admin.config.ts` (same projects, private port 4181 and `dist-e2e-admin` build, because `:4173` was owned by another workflow's preview server), added to `tsconfig.node.json`; `dist-e2e-admin` in `.gitignore` and the ESLint ignores.

## Tests added
- Unit: `domain/draft`, `domain/filter`, `AdminUsersPage` (list, filters, create + temporary password + copy + Escape does not close, new studio, duplicate email, edit, self role disabled, deactivate with confirm/cancel/reactivate, own row disabled, reset, inactive reset disabled, server error toast, retry, studios flows, menu entry for admin and user), `mocks/__tests__/admin.test.ts` (all rules/codes, 403/401, last admin, temp password expiry, first access), `ForcedPasswordPage`, `LoginTemporaryPassword`, `RequireAdmin`, `session`, `app/__tests__/sections` (bottom bar unchanged for both roles).
- e2e `e2e/admin-users.spec.ts` (4 projects, axe on list, editor, temporary password dialog, forced screen, confirmations, studios and 403 view; screenshots in `screenshots/`): navigation placement, user without access (no entry, 403 view, anonymous redirect), create user + copy + first login + forced change + old password rejected, reset re-forces the change, deactivate with confirmation and login refused, reactivate, self protections, edit + duplicate email, studios create/deactivate/reactivate. `e2e/shell.spec.ts` updated for the new menu entry.

## Gates (logs in this directory; script `run-frontend-checks.sh`)
| Gate | Result |
|---|---|
| `npm run lint` | pass (`frontend-lint.log`) |
| `npm run typecheck` | pass (`frontend-typecheck.log`) |
| `npm test` | 628/629 in the full run (`frontend-unit.log`); the 1 failure was a flaky wait in my studio test, fixed, and `src/features/admin` re-run 29/29 (`frontend-unit-admin.log`). Earlier full runs also showed 5-second timeouts in agenda/clients/packages tests under CPU load from the parallel workflows; they pass alone. |
| `npm run check:gaps` | pass, 75 mocked endpoints, 0 gaps |
| `npm run build` | pass |
| Playwright, 4 projects, all specs | 295 passed, 20 skipped (mobile/desktop only tests), 1 failed (`frontend-e2e.log`) |

The one e2e failure is `pwa.spec.ts › service worker activates…` on desktop-light: it asserts the scope `http://localhost:4173/`, and I ran on port 4181. It is caused by the private port, not by this change. All 4 projects of `admin-users.spec.ts` and `shell.spec.ts` pass with axe clean.

## Notes
- The backend `OverviewFinanceTest` failure and the shared checkout edits belong to the other workflow; shared files touched here: `api/types.ts`, `mocks/index.ts`, `mocks/handlers/utils.ts`, `i18n` (`common.json`, `auth.json`, `resources.ts`), `README.md`, `e2e/shell.spec.ts`. Prettier was run only on files I own or edited.
- Manual `./dev.sh` check not done (the user's session owns 8080/5173); after the backend change run `./dev.sh --reset-db`.
