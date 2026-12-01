# Frontend phase 2 — final report

Scope: Agenda, Pacchetti, Corsi, the client history page and the client detail quick actions,
on top of phase 1 (Clienti, Spese, Servizi, Impostazioni). All work is in
`frontend/` and is uncommitted, with no git commands run and no backend Java changed.
Plan: `plan.md`; per-feature notes: `task-frontend-phase2/features/FEAT-001…006.json`;
convergence: `converge-log.md`; review: `final-review.md`, `verdict.json`.

**Final verdict: APPROVED**, with three non-blocking findings (listed under "Open points").
All six FEATs are `done` with no blocked reason. The convergence iteration found every check green
and changed no code.

## What was delivered

| Feature  | Content                                                                                                                                                                                                                                                  |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| FEAT-001 | API modules and types for agenda, packages and courses; mock DB v2 (`gestionale.mockdb.v2`) with seed, derived accounting and handlers that copy the backend rules and messages; navigation with 5 mobile tabs (Agenda, Clienti, Corsi, Pacchetti, Altro); `ClientCombobox`, `ChoiceChips` |
| FEAT-002 | Pacchetti: list with client filter and "solo disponibili", detail (uses, bookings), purchase/edit/delete editor                                                                                                                                         |
| FEAT-003 | Agenda: day/week/month views, mobile week strip, desktop week grid, session cards, totals, session detail sheet, unavailability editor                                                                                                                  |
| FEAT-004 | Session editor (client first, proposal, packages compatible with the service, quick days/hours, overlaps, 409 → "Salva come provvisorio"), reschedule sheet, desktop drag reschedule                                                                    |
| FEAT-005 | Corsi: list, detail, editor, enrollment, lesson generation, upcoming lessons, deactivate/reactivate                                                                                                                                                     |
| FEAT-006 | Client detail quick actions "Nuovo appuntamento" / "Nuovo pacchetto", Saldo links "Pacchetti e utilizzi" / "Storico appuntamenti", `ClientSessionsPage`, notification deep link checked end to end, full e2e run, manual browser pass, docs |

## Design choices

- **Same building blocks as phase 1.** Every new screen uses `PageHeader` (large Playfair title that collapses into the sticky bar), `ResponsiveSheet` (vaul drawer below `lg`, dialog above), `SectionCard`, `EmptyState`, `ListSkeleton`, `SegmentedControl`, `DurationStepper` and the form primitives. No phase-1 section was restyled.
- **URL-driven state.** Views, dates, filters and every sheet live in search params (table in `frontend/README.md`, "Aree, route e sheet"). Back closes a sheet, reload keeps the state, and deep links work: `/agenda?vista=giorno&data=&sessione=` opens the day with the session detail.
- **Master–detail on desktop.** Clienti, Pacchetti and Corsi keep the 360px list beside the detail at ≥ 1024px. `/clienti/:id/appuntamenti` is a child of the clients layout, so the list stays visible and the client stays selected.
- **Mobile first.** The Agenda opens on "Giorno" with a 7-day strip (swipe, dots on busy days) and 44px targets. The desktop opens on "Settimana" with a time grid, context menus and drag reschedule. The client quick actions are two equal tiles (icon above label) on phones and inline buttons from `sm` up.
- **Route-agnostic editors.** `SessionEditor` and `PackageEditor` read only their own params and take `clientId` (locked client) and `onSaved` props. The client detail mounts both, and the toast after saving offers "Apri in agenda" / "Apri pacchetto".
- **Derived data refreshed everywhere.** Agenda, package and course writes call `invalidateBusinessData`, so balance, credits and labels update on every screen.
- **Rules checked before the request.** The UI applies the backend rules itself (compatible packages, completion credits, enrollment eligibility, the 26-week limit) and shows the Swift message without calling the server. Server 400/409 messages are still shown, with client UUIDs replaced by names.
- **Status colours as dots.** The client history marks each status with a coloured dot next to a neutral label, so every status label passes contrast in light and dark mode.

## Deviations from the Swift app

Decided in the plan:

- One weekday per course (backend) and explicit lesson generation instead of virtual occurrences.
- Course enrollment also accepts LESSONS packages (backend). TIME packages are listed first and preselected. A course requires a service.
- No "Salva comunque" on overlaps and no drag swap (backend 409). The editor offers "Salva come provvisorio" instead.
- The Bianco/Nero flag is per participant (backend), not per session. The card dot toggles every participant who pays directly.
- Payment methods are CASH/CARD/TRANSFER/OTHER only, with no Stripe or PayPal.
- The unavailability editor lives in the Agenda (Swift only displays the blocks, and edits them in Impostazioni).
- No invoices (Contabilità, fatture e report: rinviato su richiesta dell'utente) and no "last appointment" fallback in the session proposal.
- Packages have a required service, which cannot change after purchase.

Added while building (from the FEAT findings):

- **Packages (FEAT-002):** "Tipo" is a segmented control on purchase. TIME packages are edited through "Ultimo giorno utilizzabile" instead of the 1/3/6-month picker. There are extra validation messages (invalid date, last day before purchase, capacity below the used lessons). There is no toast after a purchase or an edit, only after a delete.
- **Agenda views (FEAT-003):**
  - Day and week views share one WEEK calendar query.
  - NO_SHOW sessions are shown muted as "Assenza" (Swift hides them in the day rows).
  - On desktop, the paid toggle and the Bianco/Nero switch live in the detail sheet.
  - The detail buttons use action labels ("Annulla appuntamento", "Registra assenza", "Riporta a programmata").
  - The detail overlaps also list unavailability.
  - Empty 30-minute grid cells are mouse-only; keyboard users use "Nuovo appuntamento".
- **Session editor (FEAT-004):**
  - The proposal takes its service from the client's snapshot package; with a preset start, the time notices are skipped.
  - Notes are kept when a client is picked (Swift clears them).
  - A quick day without free hours keeps the current time.
  - "Modalità di pagamento" shows whenever any participant pays directly.
  - Drag sends only the new start, keeping the duration.
- **Courses (FEAT-005):**
  - The list loads each course's detail to count enrollments (gap).
  - Clients already enrolled are not offered in the enrollment picker.
  - "Elimina corso" becomes Disattiva/Riattiva (the backend delete only deactivates).
  - Enrollments are managed from the detail, not the editor.
  - Cancelled lessons are hidden from "Prossime lezioni".
- **Client detail and history (FEAT-006):**
  - Of the Swift account links, only "Pacchetti e utilizzi" (→ `/pacchetti?cliente=`) and "Storico appuntamenti" are ported. "Saldo e cronologia movimenti" stays the Saldo section itself, and "Estratto conto ed esportazione" is out of scope.
  - The quick actions are hidden for archived clients (Swift rule).
  - "Storico appuntamenti" opens a session in the Agenda instead of a dedicated session page.
  - The status filter is kept in `?stato=`.
  - An empty filtered list offers "Mostra tutti gli stati".

## Open points

- **Review findings (non-blocking, not fixed yet).** From `final-review.md` / `verdict.json`:
  1. *Edit of CANCELLED/NO_SHOW sessions (confirmed).* `SessionDetailSheet` offers "Modifica" for every status except COMPLETED. In the editor, "Provvisorio" gets a backend 400 "Transizione di stato non consentita: CANCELLED → PROVISIONAL." and "Programma" silently reopens the session as PLANNED. Suggested fix: hide "Modifica" for those states (the "Riporta a programmata" action already exists), or keep the stored status and hide "Provvisorio". This changes what the user sees, so it needs a product decision.
  2. *Agenda totals without `CalendarSlotDto.participants` (likely).* On the real backend, `accountingTotals` would count only package purchases and present them as the period total. `PeriodTotals` should hide the amounts or mark them unavailable when slots lack `participants`. The BACKEND_GAPS row says "no totals", which is not what the code does today.
  3. *Non-atomic Bianco/Nero toggle (confirmed, minor).* The card dot sends one `PUT` per direct-paying participant in sequence, so a failure midway leaves a mixed state with a single error toast. Only group sessions are affected. Report the partial failure in the toast, or note it next to the concurrency gap in `BACKEND_GAPS.md`.

  Also untested (review): editing a CANCELLED/NO_SHOW session, the Agenda with slots lacking `participants`, the partial failure of the toggle, deleting an unused package end to end (unit-tested only).
- **Notification deep links (decided: yes).** The mock payload of `POST /api/push/test` carries `lessonStart.url = /agenda?vista=giorno&data=<today>&sessione=<id of the next PLANNED session today>` (or without `sessione` when there is none) and `dailySummary.url = /agenda?vista=giorno&data=<today>`. Session ids are opaque, so the payload holds no personal data. The real Web Push sender must follow the same URL contract (BACKEND_GAPS.md, Web Push sender row). `e2e/notifications.spec.ts` checks the payload URL with a fixed 08:00 clock, then opens it and sees the session sheet. Headless Chromium cannot click a system notification, so the service worker's `notificationclick` navigation (`src/sw.ts`) is simulated by opening the same URL.
- **`DEFAULT_PATH` is still `/clienti`.** Landing on the Agenda is a product decision for later (there is no Overview yet).
- **Backend gaps** (`frontend/BACKEND_GAPS.md`, all checked by `npm run check:gaps`). The mocked endpoints missing from the backend are:
  - `GET /api/agenda/sessions`, used by the client history, package uses and course lessons.
  - `PUT /api/packages/{id}` and `DELETE /api/packages/{id}`.
  - The notification and Web Push endpoints.

  Gaps on existing endpoints:
  - `CalendarSlotDto.participants` and the client preference snapshot.
  - Client UUIDs in the completion messages.
  - No `allowOverlap` and no swap.
  - Free-slot granularity and the studio time zone.
  - The expiry semantics (`T23:59:59`) and `expiresOn` not required for TIME packages.
  - Enrollment propagation, generation skipping expired packages, and no enrolled count in the course list.
  - No concurrency tokens.

  FEAT-006 adds one note: the client history also asks for the studio sessions in the client's date range, to compute the overlap badge. A `conflict` flag on `SessionDetailDto` would save that request.
- **Not caught by any automated check:**
  - On phones, the toast after an enrollment can cover the top of the generate sheet for a few seconds (FEAT-005).
  - On a 390px screen, a provisional mobile card with a direct payer truncates long client names ("Lorenzo Ri…"). The full name is in the detail sheet.
  - The phone quick action "Nuovo appuntamento" wraps onto two lines inside its tile. Both tiles keep the same height.
- **No CI e2e.** Playwright runs locally only (phase 1 decision). Run `npm run test:e2e` before merging UI changes.

## Verification

All commands run in `frontend/` with `npm_config_cache=/tmp/gest-npm-cache`. FEAT-006 ran the full set,
and the convergence iteration (`converge-log.md`, logs in `/tmp/gest-conv/`) ran it again on the same
tree with identical results. The review did not re-run anything.

| Command | FEAT-006 final run | Convergence run |
| ------- | ------------------ | --------------- |
| `npm run lint` (`eslint .`) | exit 0 | exit 0, no problems |
| `npm run typecheck` | exit 0 | exit 0 |
| `npm test` | exit 0: 59 files, 476 tests (468 before FEAT-006 + 8 new) | 59 files, 476 passed, 0 failed |
| `npm run check:gaps` | exit 0: 59 mocked endpoints, 9 not in OpenAPI, all documented | exit 0, same counts |
| `npm run build` | exit 0 | exit 0 (only the existing >500 kB chunk warning and zod comment notices) |
| `SCREENSHOT_DIR=…/frontend-phase2/screenshots npm run test:e2e` (mobile-light, mobile-dark, desktop-light, desktop-dark) | exit 0: 184 tests, 172 passed, 12 skipped, 0 failed, axe clean on all 4 projects | exit 0: 184 tests, 172 passed, 12 skipped, 0 failed, 1.6 min, axe clean on all 4 projects |
| Manual browser pass | `playwright-cli` on `npm run preview:mock`, 390×844 and 1440×900, light and dark: 13 screens × 4 = 52 shots, visible focus ring on first Tab, no horizontal overflow | script on `vite preview --mode mock`, Pixel 7 and 1440×900, light and dark: 10 screens × 4 = 40 shots, 0 px overflow, `dark` class correct, 0 console/page errors |

The 12 e2e skips are project-gated on purpose: desktop drag in `agenda.spec.ts` and the desktop list check in
`clients.spec.ts` skip on the 2 mobile projects, the mobile back-closes-drawer test skips on the 2 desktop
projects, and the 2 `pwa.spec.ts` tests run only on desktop-light (6 skips).

## Screenshots

Folder: `/Users/pirrima001/coding/personal/saas-gestionale/.agents/tasks/frontend-phase2/screenshots` (222 files).

- `<mobile|desktop>-<light|dark>-<screen>.png` (130): e2e shots for every project. Phase 2 screens: `agenda-day`, `agenda-week`, `agenda-month`, `agenda-detail`, `agenda-editor`, `agenda-reschedule`, `agenda-unavailability`, `packages-list`, `package-detail`, `package-editor`, `courses-list`, `course-detail`, `course-editor`, `course-enroll`, `course-generate`, `client-quick-actions`, `client-quick-appointment`, `client-quick-package`, `client-sessions`, `notification-deep-link`; plus the phase-1 screens and `mobile-*-more` (Altro page).
- `cli-<mobile|desktop>-<light|dark>-<screen>.png` (52): FEAT-006 manual pass.
- `conv-<mobile|desktop>-<light|dark>-<screen>.png` (40): convergence browser pass.

Good starting points: `mobile-light-agenda-day.png`, `mobile-dark-packages-list.png`, `desktop-dark-agenda-week.png`,
`desktop-light-course-detail.png`, `mobile-light-agenda-editor.png`, `desktop-light-agenda-reschedule.png`,
`mobile-light-client-quick-actions.png`, `mobile-light-notification-deep-link.png`.
