# React/Tailwind PWA frontend, phase 1: shell, Clienti, Spese, Servizi

The change adds a `frontend/` Vite + React 19 + Tailwind v4 + shadcn/ui PWA that mirrors the SwiftUI app's Clienti, Spese and Servizi screens, plus login and Impostazioni (theme, language, password, notifications, install). The backend is treated as finished: MSW handlers run in-page in dev and mock builds, and everything the real API lacks is listed in `frontend/BACKEND_GAPS.md`, enforced by `npm run check:gaps`. Delivery adds an nginx container that serves the app and proxies `/api` on the same origin, two CI jobs, a Portainer `web` service and README sections. The recorded evidence (lint, typecheck, 248 unit tests, check:gaps, build, 90 e2e tests on 4 projects with axe) is consistent with the code read for this review.

Watch for: logging out leaves the device's push subscription registered, so the next account on that device inherits it (confirmed, latent until the push backend exists). The Java changes in the working tree belong to a separate lesson-package workflow, not this one, and the OpenAPI snapshot predates them (confirmed). The `frontend-image` CI job can publish a frontend `master` image while the backend tests fail (confirmed).

**Verdict**: APPROVED

## High-level view

The app shell follows the plan's decisions closely. Below `lg` there is a sticky large-title header and a bottom tab bar, now with 4 tabs including Servizi. At `lg` and above there is a 248px sidebar with master–detail Clienti, list plus sticky totals for Spese, and a card grid for Servizi. Editors are URL-addressable sheets with a dirty guard. The screenshots show a coherent, finished UI in both themes, using the paolamincuzzi.it palette and the Playfair/Inter pair. The palette tokens were darkened where AA failed.

Mocks never reach the production bundle. `apiFetch` routes requests through MSW handlers only when `VITE_API_MOCKS` is on, or for the gap endpoints in `dev:backend` mode, and the plan's grep check confirms the real build ships no seed data. In production the push and preferences endpoints therefore answer 404, and Settings → Notifiche shows an error with a retry button until the backend implements them. This is documented.

Clienti and Spese port the Swift domain logic one-to-one: ClientDraft validation and email rules, ClientSearch, duplicate detection, Anamnesis parse and serialize, ExpenseReports totals, and the fee guard. Several behaviours depend on backend gaps that are documented: the `status` filter, ignored preferences, and restore without `@Consumes`. Until those land, a real deployment cannot list or restore archived clients.

Servizi maps the Swift single-transaction `saveService` onto the backend's per-rate endpoints. A `planSave` diff produces ordered requests, and a `SaveProgress` ref makes a retry after a partial failure idempotent. Swift's delete and the "Attivo" toggle become archive and restore with undo, which follows the user's "archive instead of delete" instruction. The real backend orders rates by price, so "Predefinita" will mark the cheapest rate until `sortOrder` exists (documented gap).

Delivery is a non-root nginx image. It resolves the backend per request through Docker DNS, so it starts without the backend. It sends a strict CSP and correct cache headers for the SW and assets, and a smoke script runs in CI before the push. Docker was not run locally, so the image's first real check will be CI.

<details>
<summary>Issues (6)</summary>

1. **Push subscription survives logout** (minor until the push backend ships) — `logout()` clears the session but never calls `unsubscribeDevice()`. On the next login `usePushState` reports "subscribed" without POSTing the subscription for the new account. Unsubscribe and DELETE on logout, or re-POST the existing subscription after login.
2. **Frontend image not gated on backend tests** — `frontend-image` has `needs: frontend` only, so a master push with failing backend tests still moves the frontend `master` tag. Use `needs: [frontend, test]`, or accept the risk and document it.
3. **Stale OpenAPI snapshot / foreign `src/` changes** — the working tree has another workflow's lesson-package `serviceId` Java and Liquibase edits, which makes the literal FEAT-001/005 criterion "no change under src/" false and `openapi.json` outdated. Commit them separately from the frontend, then re-export the OpenAPI snapshot and run `gen:api`.
4. **Unused `cn` dependency** — `package.json` declares `cn@^0.5.2` (it ships a `bin`), but nothing imports it; `src/lib/cn.ts` uses clsx + tailwind-merge. Remove it.
5. **Login tagline mentions agenda** — `auth.json` `subtitle` says "Clienti, agenda e contabilità", but Agenda does not exist yet. Reword it for phase 1.
6. **Manifest shortcuts omit Servizi** — `vite.config.ts` shortcuts list Clienti and Spese only, although Servizi is a top-level section. Add it, or record the choice.

</details>

<details>
<summary>Details</summary>

### Push subscription lifecycle across accounts

`usePushState.enable()` is the only place that POSTs a subscription to `/api/push/subscriptions`. On load, `resolvePushState` reports `subscribed` whenever the browser holds a `PushSubscription` and permission is granted. It does not check whether the backend knows about it for the current account. Both logout paths (`SettingsPage`, `Sidebar`) call `useAuth().logout()`, which only clears localStorage and the query cache (confirmed). If one account logs out and another logs in on the same device, the backend keeps the endpoint bound to the first account, so that account's lesson-start and daily-summary pushes keep arriving on a device it left. The new account sees the switch as "on" but receives nothing. The payloads carry no names, so the exposure is limited, and today nothing sends pushes. The fix belongs in the frontend before the push backend ships: unsubscribe and DELETE on logout (best effort), or re-register the existing subscription after login. `BACKEND_GAPS.md` should also say that a POST for an existing endpoint rebinds it to the caller's account.

### Servizi save as a request plan

`planSave` orders the requests as service create/update → rate restores → rate updates → new rates → rate archives, and skips unchanged records. `runSave` stores the created service id and the created rate ids in a ref that is reset per editor session. After a partial failure, a retry turns `createService` into an update and `createRate` into an update of the rate already created. It also archives rates that were created by the failed attempt and then removed from the form. One residual risk is documented in `BACKEND_GAPS.md`: the backend sorts rates by `priceCents` and ignores the `sortOrder` the UI sends, so against the real API "Predefinita" moves to the cheapest rate after a reload.

### Delivery: CI gating and the working tree

`frontend-image` depends only on `frontend` (confirmed in `ci.yml`). On a master push where `test` fails, the backend image is not pushed but the frontend `master` and `sha-*` tags are. Because the Portainer stack uses one `IMAGE_TAG` for `app` and `web`, a redeploy can pair a new frontend with an old backend. That is harmless today, but it will matter once the API changes in step with the UI.

`git status` shows 9 main and 11 test Java files, the changelog and `PLAN.md` modified. They add `lesson_package.service_id` and package/service match rules. The final report says they come from someone else at 19:33–19:38, and their content is unrelated to the frontend, so they are out of scope here. They still make the FEAT-001/FEAT-005 criterion "git status shows no change under src/" false as written. `frontend/openapi/openapi.json` predates them, so `LessonPackageDto` in `schema.d.ts` lacks `serviceId`. Phase 1 does not use packages, but the snapshot should be regenerated once those changes land.

</details>

<details>
<summary>File map</summary>

- `frontend/src/app/*`: router, sections (Clienti, Spese, Servizi, Impostazioni), shell, tab bar, sidebar, error pages
- `frontend/src/api/*`: `apiFetch` with in-page mock routing, typed endpoint modules, generated `schema.d.ts`
- `frontend/src/mocks/*`: MSW handlers, seed data, sessionStorage-backed mock DB
- `frontend/src/auth/*`: session from JWT `exp`, 401 expiry, login page, RequireAuth
- `frontend/src/features/clients/*`: list, detail, editor, anamnesis editor, Swift-ported domain logic
- `frontend/src/features/expenses/*`: list, totals, editor, fee rules
- `frontend/src/features/services/*`: card grid, editor, save planner (new, FEAT-006)
- `frontend/src/features/notifications/*`, `pwa/*`, `sw.ts`: push state machine, prefs, install prompt, service worker
- `frontend/src/styles/globals.css`, `components/*`: palette tokens, shadcn and app components
- `frontend/Dockerfile`, `nginx/*`: static build served by unprivileged nginx with `/api` proxy and CSP
- `frontend/BACKEND_GAPS.md`, `scripts/check-gaps.mjs`: gap register and its CI check
- `frontend/e2e/*`, `playwright.config.ts`: 4-project e2e and axe suite (local only)
- `.github/workflows/ci.yml`, `ghcr-cleanup.yml`, `.github/scripts/frontend-smoke.sh`: frontend CI, image job and smoke test
- `deploy/portainer/stack.yml`, `stack.env.example`, `README.md`: `web` service, `WEB_PORT`, docs

Full diff: `git -C /Users/pirrima001/coding/personal/saas-gestionale diff` plus untracked `frontend/` and `.github/scripts/`.

</details>
