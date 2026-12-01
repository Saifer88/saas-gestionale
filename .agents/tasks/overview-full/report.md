# Report overview-full: full Panoramica (port of the Swift Overview)

No git commands were used (edits only). No schema change: `./dev.sh --reset-db` is **not** needed, `data/` untouched.
Details: `backend-results.md`, `frontend-results.md`, `plan.md`, logs in this folder, screenshots in `screenshots/`.

## 1. Swift sections and their web definitions
Gregorian calendar, week Monday to Sunday, periods half-open `[start, end)`, "today" from `StudioTime.today()` (`studio.time_zone`). All amounts are `long` cents; accounting is derived, no ledger.

| Section | Swift source | Web definition |
|---|---|---|
| Incassi Settimana/Mese/Anno | `IncomeSummary` / `BusinessReports.statement` | `AccountService.potentialIncomeCents`: completed single lessons (by session start) plus packages (by `purchasedOn`). Same events as Swift ledger payments. |
| Incassi, Futuri previsti | `OverviewSummary.forecastCents` | PLANNED sessions without package, priced participants; anchored to the real today. |
| Spese Settimana/Mese/Anno/Futuri | `IncomeSummary`, `ExpenseReports.total` | `ExpenseTotals`: non-personal; one-time by date; monthly recurring once per 1st of month from the start month (web `endDate` honoured). Year capped at end of selected month; futuri = next month to 31 Dec. |
| Conversioni | `ConversionRates` | Backend returns params and rows 600/450/60/40 euro. Bianco: base = gross x 0.96, imponibile = base x 0.78, INPS 26.07%, imposte 5% on (imponibile - INPS unrounded), HALF_UP per figure. Carta = Bianco - (1.4% + 0.10 euro). Stripe = Bianco - (1.5% + 0.25 euro). Free-input row computed by a TS calculator tested with the same golden values (60000 -> 44226 / 43376 / 43301). |
| Utile netto reale Mese/Anno | `BusinessReports.taxSummary` | neri/bianchi split by `black` on participants and packages; `OverviewTaxCalculator`; DTO also has rivalsa and expenses for the tooltip. |
| Spese personali / bilancio | `personalBalanceGroup` | balance = netto - personal expenses of the period (year capped at month end). |
| Migliori clienti | `BusinessReports.topClients` | Top 3 for month and year: lessons without package (planned or completed) plus packages bought in the period; ties by name; total 0 excluded. |
| Da incassare | `unpaidCompletedByClient`, `SettleUnpaidView` | Completed, unpaid, no package, price > 0, by client, total desc then name. New `POST /api/payments/clients/{id}/settle` only sets the existing `paid` flag in bulk (idempotent; 404 foreign/unknown; 400 non-completed or with package). |
| Netto paga oraria | `BusinessReports.netHourlyCents` | All completed sessions: package share = price / capacity (integer division); null when no valid hours; UI whole euros, "-" when null. |

API: `GET /api/overview?reference=&anchor=` (anchor defaults to reference). Tax parameters in `gestionale.overview.tax.*` (Swift defaults).

## 2. Removed and kept
- Removed: Oggi and Domani cards, weekly Lezioni/Clienti card, Swift "Appuntamenti futuri" box (backend `week`, `todayAppointments`, `tomorrowAppointments`, `OverviewMapper`).
- Kept: shortcuts, Incassi, Da incassare (now with Salda), Netto paga oraria (only top-right box).
- Not ported: Swift free-text "Note" (not in the user's list).

## 3. Layout rationale (ui-ux-pro-max)
Mobile single column, DOM order = tab order: Da incassare, Netto paga oraria, month stepper, Incassi, Spese, Utile netto reale, Spese personali, Migliori clienti, Conversioni (collapsed). Desktop: 12-column grid, right column (4/12) "as of today" (Da incassare, Netto paga oraria), left column (8/12) period figures, Conversioni full width. No charts (nothing leaks magnitudes in privacy mode). Semantic tokens only, 44px targets, no meaning by colour alone. Amounts masked in privacy mode, including popovers.

## 4. Decisions and deviations
- D1 month stepper = `anchor`; forecast, net hourly and Da incassare stay on real today; offset in URL `?mese=`.
- D2 best clients year uses the anchor's year (Swift uses real current year); differs only across years.
- D3 tax params in backend config, not per studio (postponed in PLAN.md).
- D5 Da incassare extended, not duplicated. D6 no manual payments or ledger.
- D7 Swift auto-creates card/Stripe fee expenses; the web does not, so Spese/Utile miss those fees (recorded in `frontend/BACKEND_GAPS.md`).
- D8 black flag per participant on web, per session in Swift (same for single lessons).
- D10 no schema change.
- Deviation: Netto paga oraria is second on mobile (after Da incassare), not sixth as planned, because it does not depend on the selected month and this keeps desktop DOM order equal to visual order.

## 5. Tooltips (Swift file:line -> web)
T1-T3 `OverviewView.swift:172-175` Bianco/Carta/Stripe headers -> `ConversionsCard` `InfoTip`; T4-T6 `:181-183`, `:197-202` cell steps -> each result cell is an `InfoTip`; T7 `:358` netSteps -> `NetProfitCard` InfoTip (Mese, Anno); T8 `:478` Salda help -> `UnpaidCard` button title and accessible name; T9 `:417` "N° posto" -> sr-only in `BestClientsCard`. `InfoTip` (Radix Popover): tap, hover, focus, Escape, outside tap.

## 6. Collisions with admin-users-studios
- `frontend/src/mocks/db.ts` `MOCK_DB_STORAGE_KEY` bumped to `v3` by the other workflow; `e2e/notifications.spec.ts` still reads `v2` and fails (12 tests). Not fixed here (shared file, their change).
- `features/admin/__tests__/AdminUsersPage.test.tsx` "Azioni per Studio Sud" fails (their in-progress page). Not touched.
- One full backend run had a failure in `AuthFlowTest` (IllegalAccessError on `AccountModel.passwordHash`), gone on rerun.
- Two e2e/build runs overlapped with the other workflow's runs (vite-plugin-pwa manifest error, one login failure); reruns alone were green.
- Shared files edited minimally: `openapi.json`/`schema.d.ts` (regenerated from backend, includes their admin endpoints), `BACKEND_GAPS.md`, `PLAN.md`, `application.properties`, `mocks/index.ts`.

## 7. Commands and results
- Backend `./mvnw test`: 234 tests, 0 failures (`mvn-full.log`). OpenAPI regenerated from backend (`openapi-gen.log`), `npm run gen:api` (`gen-api.log`).
- Frontend: lint, typecheck, check:gaps (0 gaps), build exit 0; `npm test` 628/629 (the one failure is the other workflow's AdminUsersPage test); e2e overview+privacy+shell 88 passed; full e2e 284 passed, 12 failed all in `notifications.spec.ts` (mock key collision above).

## 8. Screenshots
`screenshots/{mobile,desktop}-{light,dark}-overview-{visible,hidden}.png` (8 files).
