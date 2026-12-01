# Frontend phase 1: final report

Scope delivered in `frontend/`: a Vite + React 19 + TypeScript + Tailwind v4 + shadcn/ui PWA. It has login, Impostazioni (theme, language, account and password, notifications, install), Clienti (list, detail, editor, anamnesis), Spese and Servizi. Mocks stand in for the missing backend parts, which are listed in `frontend/BACKEND_GAPS.md` and checked by `npm run check:gaps`. Delivery adds an nginx container, CI jobs, a Portainer `web` service and README updates. Servizi (FEAT-006) was added during the task, after Clienti and Spese.

## Design choices

### Palette

Source: the `:root` block of `https://paolamincuzzi.it/styles.min.css`, plus the logo teal from `paola_gestionale/App/AppIcon.svg`. Contrast is WCAG 2.1, measured with the relative-luminance formula (the full table is in the `src/styles/globals.css` header comment). Where a site colour failed AA it was darkened.

| Token | Light | Source | Contrast (light) | Dark | Contrast (dark) |
|---|---|---|---|---|---|
| background | `#fbf9f6` | site `--bg-warm` | — | `#111111` | — |
| card | `#ffffff` | site | — | `#1a1a1a` | — |
| foreground | `#2d2d2d` | site text | 13.11 on bg | `#f3eee7` | 16.36 on bg |
| muted-foreground | `#6b6b6b` | site | 5.07 on bg | `#a8a29a` | 6.88 on card |
| primary (buttons) | `#a26a37` | site `--accent-strong` | white on it 4.51 | `#d4a574` | `#111` on it 8.48 |
| primary-hover | `#8c5a2d` | site | white on it 5.81 | `#c08f5a` | — |
| link / primary as text | `#805326` | site emphasis | 6.28 on bg | `#d4a574` | 7.82 on card |
| secondary (chips) | `#f0dfc8`, fg `#5c3b1c` | site `--accent-light` | 7.67 | `#29433f`, fg `#f3eee7` (site dark-soft) | 9.24 |
| decoration | `#d4a574` | site `--accent` | 2.12 (decorative only) | `#d4a574` | — |
| ring | `#a26a37` | site | 4.29 (UI ≥ 3:1) | `#d4a574` | 8.48 |
| success / "attivo" | `#137a72` | logo `#178f86` darkened (3.76 → 4.93) | 4.93 | `#3cc2b3` | 7.92 |
| warning / "da saldare" | `#9e5516` | site `#b9651e` darkened (4.04 → 5.31) | 5.31 | `#e3a35a` | 8.68 |
| destructive | `#c0392b` | — | 5.17 | `#e0675a` | 5.63 |
| info / aziendale | `#16213e` | site navy | 15.12 | `#8ea4d8` | 7.60 |
| personal (Spese personali) | `#ad2a5b` | new rose | 6.44 on card | `#ee8fb0` | 7.62 on card |
| input boundary | `#8f8a83` | — | 3.26 (UI) | `#75706a` | 3.55 on card |
| border | `#ece5db` | site `--line` | decorative | `#2d2d2d` | decorative |

Shadows come from the site's `--shadow-card`. The theme can be `system`, `light` or `dark`. It is applied before paint by `public/theme-init.js`, which also syncs `theme-color` (`#fbf9f6` / `#111111`).

### Fonts

Both fonts are self-hosted with `@fontsource-variable` and precached by the service worker (CSP `font-src 'self'`). Only Latin subsets are precached.

- Inter Variable is used for the UI and body text, with `cv11`/`ss01` and `tabular-nums` on every amount.
- Playfair Display Variable is used only for large page titles, the client name in the detail view and the wordmark. The site uses the same pair.

### Motion tokens

- Easing: `--ease-out: cubic-bezier(0.23,1,0.32,1)`, `--ease-in-out: cubic-bezier(0.77,0,0.175,1)` (site tokens), and `--ease-drawer: cubic-bezier(0.32,0.72,0,1)`.
- Durations: press 100ms (scale .97), colour 150ms, popovers 180ms, tab indicator 220ms, drawers/dialogs 280ms.
- Route change: a 200ms fade with a 4px rise via the View Transitions API (no-op where unsupported).
- Under `prefers-reduced-motion`, motion collapses to opacity-only or none.
- Loading uses skeletons, not spinners. In `npm run dev` the mock latency is 150–400ms.

### Layout per breakpoint

- **Below `lg` (1024px)** is the main target:
  - sticky header with a large Playfair title that compacts on scroll;
  - bottom tab bar with Clienti, Spese, Servizi, Impostazioni (56px + safe area);
  - editors as full-height vaul drawers that cannot be swiped away while dirty;
  - list and detail as separate pages;
  - touch targets ≥ 44px, inputs ≥ 16px font, `100dvh`, `viewport-fit=cover`.
- **`lg` and above:**
  - 248px sidebar with logo, the groups "Il tuo studio" and "Applicazione", and a user block with a theme toggle and logout;
  - content up to 1200px;
  - Clienti as master–detail (360px list | detail with a 2×2 section grid);
  - Spese as list (aligned columns) | sticky totals panel;
  - Servizi as a 2–3 column card grid;
  - editors as centred dialogs (max-w 640);
  - `/` focuses the client search.
- Editors are addressed by URL (`?editor=`, `?anamnesi=`, `?spesa=`, `?servizio=`), so the browser or hardware back button closes them. A dirty form asks "Annullare le modifiche?".

## Deviations from the Swift app

Accepted in the plan:

- No "Nuovo appuntamento"/"Nuovo pacchetto" quick actions and no account links, because those views are outside phase 1.
- Saldo shows the derived balance and history from `ClientDetailDto` instead of the lesson counters (recorded as a gap).
- Fee expense rows show the info note without a link to the session.
- Expense delete is immediate, with a 5s "Annulla" toast that re-creates the expense with a new id. Swift has no undo.
- No app lock, backup or reset, because this is a server product.

Added during implementation (details are in the FEAT-002/003/004/006 findings):

- The client list always loads `status=all` and filters on the client (Swift `ClientSearch`). The filter lives in `?filtro=`.
- The duplicate warning lists the matching names.
- Anamnesis: Swift dates are kept as raw numbers, so unchanged versions round-trip byte for byte. Legacy entries get a deterministic id. Attachments written by the web app use MIME types where Swift writes UTIs.
- Saldo shows the 6 newest movements, with "Mostra tutti". The archive button is neutral, not destructive.
- Spese: no success toast. The new amount starts empty with the placeholder "0,00" (Swift prefills "0,00"). All field errors show inline at once. The row menu is a context menu (right click or long press) plus a visible 44px trash button.
- Servizi:
  - Delete becomes archive or restore, with a 5s undo.
  - Rates have their own duration, which follows the service duration.
  - Rate name validation is split into two messages.
  - A save is several requests; a retry does not duplicate what was already created.
  - "Predefinita" marks the first rate.
  - `description` and `colorHex` cannot be edited.
- Settings order differs between mobile and desktop.
- Device push switch: on a browser without PushManager (iOS Safari outside the Home screen), the switch is replaced by install guidance.
- Notifications have no personal data in the payload, as in Swift.

## Open points

- **Backend gaps** (`frontend/BACKEND_GAPS.md`, with a summary table at the top):
  - The 6 mocked endpoints missing from OpenAPI are all push and notification endpoints: preferences GET/PUT, VAPID key, subscriptions POST/DELETE and `/push/test`. Real push also needs a scheduler and a Web Push sender.
  - Gaps on existing endpoints: the client `status` filter, `createdAt`/`updatedAt`, ignored preferences and null `birthDate` on PUT, optimistic concurrency, server-side duplicate check, unpaid counters, restore without `@Consumes`, attachments and body size (10M default), fee expense delete/edit guards, atomic service save, rate `sortOrder`, rate rules and duration range, and the auth `ApiError` bodies.
  - Not used yet: `/api/auth/me` and a refresh token.
- In the production build the gap endpoints answer 404. Settings → Notifiche then shows a load error with "Riprova" until the backend implements them.
- Playwright e2e and axe do not run in CI. CI runs lint, typecheck, unit tests, `check:gaps` and build, and the e2e suite runs locally. This is noted in both READMEs.
- The mock VAPID public key is throw-away (no private key exists). The test notification exists only with mocks.
- The Docker image and smoke script were not run locally because the Docker daemon is not running. They are verified in CI on the first push: the `frontend-image` job builds the image, runs `frontend-smoke.sh` and then pushes. The nginx config has not been checked with `nginx -t` locally. CI's smoke step is the first real check.
- The main JS chunk is about 780 kB minified, and Vite prints the >500 kB warning. Route-level `lazy()` is still a worthwhile follow-up (not in scope).
- The manifest `shortcuts` have Clienti and Spese but not Servizi (suggested by FEAT-006, not done).
- The login tagline says "Clienti, agenda e contabilità…" while Agenda is not in phase 1.
- The OpenAPI snapshot was exported before parallel backend edits to lesson packages (`service_id`). Re-export and run `npm run gen:api` before building the package views.
- `git status` shows changes under `src/` (9 main + 11 test files, plus `PLAN.md`). They were made by someone else at 19:33–19:38, before this step, and no frontend step touched them.

## Command results (FEAT-005, final state)

All run in `frontend/` unless noted.

| Command | Result |
|---|---|
| `npm_config_cache=/tmp/gest-npm-cache npm ci` | added 980 packages, ok |
| `npm run lint` | 0 problems |
| `npm run typecheck` | exit 0 |
| `npm test` | 27 files / 248 tests passed |
| `npm run check:gaps` | 29 mocked endpoints, 6 not in OpenAPI, all 6 documented, exit 0. A negative check, removing `POST /api/push/test` from a copy of the doc, exits 1 with MISSING. |
| `npm run build` | exit 0 (chunk-size warning only) |
| `SCREENSHOT_DIR=$ART/screenshots npm run test:e2e` | 90 passed, 10 skipped by design (project-specific tests), 4 projects, 45.7s, exit 0 |
| `bash -n .github/scripts/frontend-smoke.sh` + `shellcheck` (root) | ok |
| Ruby YAML parse of `ci.yml`, `ghcr-cleanup.yml` and `stack.yml` (root) | ok. Jobs are `test`, `image`, `frontend`, `frontend-image`; services are `db`, `app`, `web`, `backup`; the existing jobs and services are unchanged (no removed lines in the diff). |
| Docker build + smoke | Docker daemon not running: verified in CI |

Screenshots are in `$ART/screenshots`. Each of the 4 projects has login, settings, settings-notifications, clients-list, client-detail, client-editor, expenses-list, expense-editor, services-list and service-editor. The manual pass is in the `cli-*` files: login focus ring at 390 light, client list at 390 light, client detail at 1440 dark, Spese at 1440 dark and the expense editor at 390 dark. The pass covered spacing, focus rings, keyboard tab order on login and the empty, skeleton and error states seen in the e2e run, and found nothing to fix.
