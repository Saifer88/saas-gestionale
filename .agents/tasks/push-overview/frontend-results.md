# Frontend results (push-overview)

No git state was changed (no commit/stage/stash/reset/checkout). No dev server left running
(the Playwright preview server on :4173 is started and stopped by Playwright; stray ones were killed).
npm used `npm_config_cache=/tmp/gest-npm-cache`. Logs are in this directory.

## Decisions for the user to confirm

- **Navigation (plan D14, binding user decision recorded in the plan):** Panoramica is the first tab.
  Mobile bar: Panoramica, Agenda, Clienti, Pacchetti, Spese, Servizi (your five tabs keep their order,
  Panoramica is added in front). Corsi and Impostazioni stay under the header «Menu» button (`/altro`).
  Desktop sidebar: Panoramica first.
- **Compact threshold (plan D15, changed after measurement):** the plan asked for `(max-width: 371.98px)`
  and to raise it to `399.98px` if the 375 px check failed. At 375 px the «Panoramica» label is
  truncated (e2e `expectTabsFit`), so `COMPACT_TABS_QUERY = '(max-width: 399.98px)'`. Effect: phones
  narrower than 400 px (iPhone SE/mini/13/14/15 at 375–393 px, 360 px Androids) get Panoramica, Agenda,
  Clienti, Pacchetti + «Altro» (Spese, Servizi, Corsi, Impostazioni); 400 px and wider (Pixel 7 at 412,
  iPhone Plus/Pro Max at 428–440) keep six tabs. **Please confirm**; the alternative is a shorter label
  (e.g. «Home») that would let 375 px keep six tabs.
- **Landing page (plan D16):** `DEFAULT_PATH = '/panoramica'` (was `/clienti`). Also used for `/`,
  «Torna all'inizio», the login redirect without `next` (`src/auth/next.ts`), the PWA `start_url`
  and the service-worker fallback URL. **Please confirm.**

## Commands and results (final run)

| Command | Result | Log |
|---|---|---|
| `npm run gen:api` | ok (schema regenerated from the backend snapshot) | — |
| `npm run typecheck` | pass (exit 0) | `fe-typecheck.log` |
| `npm run lint` | pass (exit 0) | `fe-lint.log` |
| `npm test` | pass, see counts below | `fe-test.log` |
| `npm run check:gaps` | pass: 60 mocked endpoints, 0 not in `openapi/openapi.json` | `fe-gaps.log` |
| `npm run build` | pass (exit 0) | `fe-build.log` |
| `npx playwright test --workers=3` (4 projects) | see below | `e2e.log` |

E2E history: the first full run (`e2e-run1.log`, default workers) had 39 failures: ~30 were test
timeouts from machine load (they pass with `--workers=3`, `e2e-run2.log`), the rest were real and fixed:
login without `next` still landed on `/clienti` (`safeNext`), «Panoramica» truncated at 375 px
(threshold, above), axe contrast on the «Da incassare» count badge, and a horizontal overflow of the
Overview at 360 px (grid items without `min-w-0`, the page widened to 409 px and the card covered the
«Altro» tab). `e2e-run3.log` re-ran shell + overview after the first fixes.

Final counts (all on the same code):
- `npm test`: 64 files, 521 tests passed (exit 0).
- `npx playwright test --workers=3`: 244 passed, 20 skipped (project-specific tests such as the mobile-only tab checks and desktop-only layout checks), 0 failed, exit 0, 4.0 min (`e2e.log`). axe clean on every screen checked, including the Overview (light/dark, mobile/desktop, privacy on) and Settings → Notifiche.

## What changed

Types and real endpoints (B1, B2)
- `src/api/schema.d.ts` regenerated; `src/api/types.ts`: GAP types replaced by generated ones
  (`ClientDetail.createdAt/updatedAt`, `ServiceRate.sortOrder`, `ServiceRateItem`, `TrainingServiceDraft.rates`,
  `PackageUpdateDraft`, `VapidPublicKey.testEnabled`, `NotificationPreferences.dailySummary.includeAmount`,
  new `Overview`, `TodayAppointment`, `UnpaidByClient`).
- `src/mocks/index.ts`: `gapHandlers` is now empty (export kept for `browser.ts`/`dev:backend`); `handlers`
  keeps every handler, so `./dev.sh --mock`, unit tests and e2e still run fully mocked. Mocks follow the
  final contracts: services atomic save with `rates[]` + distinct names + last-rate 409 + duration ≤ 1440,
  TIME packages need `expiresOn`, `CourseSummary.enrolledCount`, preferences `includeAmount`,
  `testEnabled: true`, new `GET /api/overview` handler (`src/mocks/handlers/overview.ts`, derived from the
  mock db with the `OverviewService` rules).
- Service editor: one atomic `POST/PUT /api/services` with `rates` (`buildServiceDraft`); the
  request-per-change `planSave`, the retry/progress code, the «partially saved» message and their tests
  were removed (new tests: one request, failure saves nothing, retry creates once).
- Corsi list uses `enrolledCount` (no per-course detail requests).
- GAP comments removed from the fixed API calls.
- `BACKEND_GAPS.md`: 22 fixed rows removed (Clienti status/createdAt/preferences/birthDate/restore,
  Spese fees ×2, Servizi atomic/sortOrder/rules/duration, Agenda sessions list/snapshot/time zone,
  Pacchetti PUT/DELETE/TIME expiry, Corsi propagation/expired/enrolledCount, Auth 401/400 bodies) plus the
  whole «Notifiche e Web Push» section; summary rewritten; open rows kept with their reasons
  (concurrency, duplicate check, unpaid counters, attachments blob storage — body limit note updated,
  expense summary, undo, completion 400, allowOverlap/swap, free-slot granularity, Stripe/PayPal,
  expiry semantics, one weekday per course, `auth/me`, `auth/refresh`); a «Resolved (push-overview phase)»
  list at the end.

Notifications (B3)
- Settings → Notifiche: «Incasso previsto nel testo» switch under the daily summary
  (`dailySummary.includeAmount`), with the hint that privacy mode cannot hide it on the lock screen and
  that the OS settings control it.
- Test buttons «Prova: inizio lezione» / «Prova: riepilogo» shown only when the device is subscribed and
  `GET /api/push/vapid-public-key` answers `testEnabled: true`. With the real backend the push comes from
  the push service; only with mocks is the payload shown locally.
- Re-POST after login and DELETE on logout were already in `AuthProvider` (`rebindDeviceAfterLogin`,
  `detachDeviceOnLogout`): unchanged. `sw.ts` handles the real payload `{type,title,body,url,tag}`;
  only the fallback URL changed to `/panoramica`. Deep links unchanged:
  `/agenda?vista=giorno&data=<day>&sessione=<id>` and `/agenda?vista=giorno&data=<day>`.

Overview (B4, B5)
- `src/api/overview.ts` (`GET /api/overview?reference=<local today>`), `overviewKeys` invalidated by
  `invalidateBusinessData`.
- `src/features/overview/OverviewPage.tsx`: header with the date and three shortcuts (new appointment
  `/agenda?appuntamento=new`, new client `/clienti?editor=new`, new package
  `/pacchetti?pacchetto=new&tipo=lezioni`); «Oggi» and «Domani» lists (names from the clients list
  `status=all`, course name for course lessons, «N partecipanti» above two, finished lessons of today
  muted, provisional badge, rows link to the Agenda day with the session sheet); «Incassi» (settimana,
  mese, anno, previsti); «Questa settimana» (lezioni, clienti); «Da incassare» per client linking to the
  client. Mobile one column (appointments first), desktop ≥ lg counters 2/3 left and appointments 1/3
  right (Swift layout). Skeleton, empty and error/retry states, dark mode through tokens, i18n
  namespace `overview`. All amounts via `MoneyText` (guard test green).
- Deferred (with Contabilità e report, postponed by the user): spese attività, conversioni, utile
  netto/INPS/imposte, bilancio personale, migliori clienti, note generali, «Salda» from the overview.

Navigation (B6): `sections.ts` (`overview` first, `/panoramica`, `LayoutGrid`), `TAB_SECTION_IDS`,
`COMPACT_TABS_QUERY`, `DEFAULT_PATH`, router route, `nav.overview` «Panoramica», comments in
`BottomTabBar`; `safeNext` default; PWA `start_url`.

Docs (B8): `frontend/README.md` (start with real endpoints and `./dev.sh`/`--mock`, tabs, landing, route
table, Overview section, push flow, test buttons, `includeAmount`); Contabilità/fatture/report marked
«rinviato su richiesta dell'utente» in `.agents/tasks/frontend-phase2/plan.md` and `final-report.md`
(root `PLAN.md` was already updated by the backend step).

Tests added/updated
- Unit: `features/overview/__tests__/OverviewPage.test.tsx` (landing, loading→data, deep links, names and
  client links, privacy hides all amounts, error/retry, shortcuts), `mocks/__tests__/overview.test.ts`,
  notifications (`includeAmount` PUT, test buttons only with `testEnabled`, no local `showNotification`
  without mocks), services atomic save and rollback, TIME expiry, last-rate 409, login default.
- E2E: new `e2e/overview.spec.ts` (4 projects: render + layout check + no horizontal overflow + screenshot
  + axe; 360 px overflow; privacy mode; shortcut; row → Agenda sheet); `e2e/notifications.spec.ts`
  (test buttons, `includeAmount` toggle with screenshot + axe); `e2e/shell.spec.ts` (tab order, landing
  `/panoramica`, 360 px compact, 375 px compact with labels not truncated and ≥ 44 px, 400 px six tabs);
  `e2e/pwa.spec.ts` (`start_url`). Screenshots in `screenshots/`.
