# Frontend results (overview-full)

No git commands were used; edits only. No schema change, so `./dev.sh --reset-db` is not needed.

## Elements removed and kept (current web screen, checked on the mock build screenshots)
- **Removed**: the "Oggi" and "Domani" appointment cards (`overview-today`, `overview-tomorrow`, `DayList`, `AppointmentRow`, `sessionLink`) and the "Questa settimana" card (`overview-week`, counters "Lezioni" and "Clienti"). These are the web versions of the Swift top-right boxes "Appuntamenti futuri" and "Clienti settimana" (`OverviewView.upcomingColumn`).
- **Kept**: the shortcuts (Appuntamento, Cliente, Pacchetto), Incassi (Settimana, Mese, Anno, Previsti), Da incassare (now with "Salda"), and **Netto paga oraria** (the one Swift top-right box the user asked to keep).
- **Added**: month stepper (‹ mese › + Oggi, `?mese=<offset>`), Spese (Settimana/Mese/Anno/Futuri), Utile netto reale (Mese and Anno: Neri, Bianchi, Rivalsa INPS, INPS, Imposte, Spese, Netto), Spese personali (bilancio personale + spese personali, Mese/Anno), Migliori clienti (top 3, Mese/Anno), Netto paga oraria, Conversioni (4 fixed rows + free amount).
- **Not ported**: Swift "Note generali" (not in the user's list).

## Layout (ui-ux-pro-max rules applied)
The `skill::ui-ux-pro-max` rules applied: priority 1 accessibility (contrast checked by axe, `aria-label` on icon buttons, keyboard navigation, focus rings), priority 2 touch (44×44 hit areas on InfoTip, period buttons and Salda; nothing depends on hover alone), priority 5 layout (mobile-first, a dedicated `lg` layout, no horizontal scroll at 360px), priority 6 (semantic tokens only, `tabular` figures), priority 8 (progressive disclosure: Conversioni is collapsed on phones, explanations sit behind InfoTip), priority 10 (no colour-only meaning). The layout has no charts (D9).
- **Mobile, one column; DOM order = reading order = tab order**: Da incassare (the action needed) → Netto paga oraria → month stepper (with helper text, `aria-live` announcement) → Incassi → Spese → Utile netto reale → Spese personali → Migliori clienti → Conversioni (collapsed).
- **Desktop ≥1024px**: a 12-column grid. The right column (4/12) holds the "as of today" group: Da incassare, then Netto paga oraria, which takes the place of the Swift top-right box. The left column (8/12) holds the stepper, then Incassi | Spese side by side, then Utile netto, Spese personali and Migliori clienti, each with Mese and Anno side by side. Conversioni spans the full width and is open.
- **Deviation from the plan's mobile order**: Netto paga oraria comes right after Da incassare instead of 6th. It does not depend on the selected month, so it belongs with the "today" group, ahead of the stepper. This also keeps the desktop DOM order equal to the visual order.

## Tooltips (Swift → web)
| # | Swift | Web |
|---|---|---|
| T1–T3 | `OverviewView.swift:172-175` header Bianco/Carta/Stripe (`ConversionRates.whiteFormula/cardFormula/stripeFormula`) | `ConversionsCard.tsx` `formulaRows` → `InfoTip` next to each column header (`conversion-{white,card,stripe}-info`) |
| T4–T6 | `:181-183` (fixed rows) and `:197-202` (input row) cells (`whiteSteps/cardSteps/stripeSteps`) | `ConversionsCard.tsx` `ResultCell` + `stepRows`: each cell is an `InfoTip` trigger (the value is the button) |
| T7 | `:358` Netto (`TaxBreakdown.netSteps`) | `NetProfitCard.tsx` `netSteps` → `InfoTip` next to each Netto (`overview-net-{month,year}-info`) |
| T8 | `:478` `.help("Segna come pagate tutte le lezioni di …")` | `UnpaidCard.tsx` Salda button `title` + accessible name "Salda <nome>"; sheet description |
| T9 | `:417` `accessibilityLabel("N° posto")` | `BestClientsCard.tsx` sr-only "N° posto" (the visible "1°/2°/3°" is aria-hidden) |

`InfoTip` (`components/app/InfoTip.tsx`, Radix Popover) opens on tap/click, on mouse hover and on keyboard focus (`:focus-visible`), and closes on Escape, an outside tap or a second tap. The focus stays on the trigger. The content is a `<table>` with `th scope`; the operators are `aria-hidden`, and each one has an sr-only word ("più", "meno", "per", "uguale"). Amounts use `MoneyText peek={false}`, so they are masked in privacy mode. Percentages stay visible.

## Privacy
- Every amount, including those in the popovers, the Salda sheet and the free conversion row, goes through `MoneyText`.
- While amounts are hidden, the sign of Utile and Bilancio is neutral: `tone="auto"` turns muted, and the trend icon and the sr-only words "Utile/Perdita" and "Avanzo/Disavanzo" are not rendered.
- No new translation key interpolates an amount, and the strings contain no `€` (only the "Altro importo (€)" label). `privacy/__tests__/guard.test.ts` is unchanged and green. The conversion input uses `tryParseMoney`, so no `INPUT_MODULES` entry was needed.
- In `e2e/overview.spec.ts` the leak check ignores percentages (`26,07%`) and also scans attributes.

## Files
- New: `src/api/payments.ts`; `src/components/app/InfoTip.tsx` (+ test); `src/features/overview/{BestClientsCard,ConversionsCard,FinanceCards,NetHourlyStat,NetProfitCard,PeriodSwitcher,SettleSheet,UnpaidCard,parts}.tsx`; `domain/conversions.ts` (+ test with the backend golden vectors); `src/mocks/handlers/payments.ts` (GET unpaid, POST settle).
- Changed: `src/api/types.ts` (only the Overview block, plus a Payments block at the end); `src/api/overview.ts` (`anchor`); `features/overview/{OverviewPage.tsx,useOverview.ts,__tests__/OverviewPage.test.tsx}`; `mocks/handlers/overview.ts` (backend rules); `mocks/__tests__/overview.test.ts` (hand-computed scenario + settle); `mocks/index.ts` (+2 lines); `i18n/locales/it/overview.json`; `e2e/overview.spec.ts`; `frontend/README.md` (Panoramica paragraph); `PLAN.md` (one line in Phase 3b).
- `BACKEND_GAPS.md`, `common.json`, `sections.ts`, router and auth/admin/settings files are untouched by this step. The settle endpoint is in the OpenAPI snapshot, so `check:gaps` reports 0 gaps.

## Commands run (frontend/, `npm_config_cache=/tmp/gest-npm-cache`; logs in this folder)
- `npm run lint`: exit 0 (`fe-lint.log`). Earlier runs showed errors only in the other workflow's files (`features/admin/TemporaryPasswordDialog.tsx`, `mocks/handlers/auth.ts`); they are fixed in the later runs.
- `npm run typecheck`: exit 0 (`fe-typecheck.log`).
- `npm test`: 628/629 passed (`fe-test.log`). The one failure is `features/admin/__tests__/AdminUsersPage.test.tsx` ("Azioni per Studio Sud"), the other workflow's in-progress admin page, which this step must not touch. A previous full run, 594/594, was green before their test landed. All Overview, InfoTip, mocks and privacy-guard tests pass.
- `npm run check:gaps`: exit 0 (75 mocked endpoints, 0 not in OpenAPI).
- `npm run build`: exit 0 (`fe-build.log`). One run failed with the vite-plugin-pwa error "Unable to find a place to inject the manifest" while another build was writing `dist/` at the same time; the rerun alone passed.
- After the last change (conversions label layout): lint, typecheck, check:gaps, build exit 0; `e2e/overview.spec.ts` 26 passed (4 projects, 2 skipped by design); screenshots regenerated.
- `npx playwright test e2e/overview.spec.ts e2e/privacy.spec.ts e2e/shell.spec.ts` (4 projects): **88 passed** (`fe-e2e.log`). This covers axe-clean checks visible and hidden, no amount left while hidden (popover included), 360px with no overflow, InfoTip by tap on mobile and by hover/focus/Escape on desktop, the month stepper with the URL, and Salda end to end.
- Full e2e suite (earlier run, same Overview code apart from the last conversions-layout tweak): 284 passed, 12 failed, all in `e2e/notifications.spec.ts`. That spec reads `sessionStorage['gestionale.mockdb.v2']`, but the admin-users workflow bumped `MOCK_DB_STORAGE_KEY` to `v3` in `mocks/db.ts`. This is a collision on their side and is not fixed here, because the mocks are a shared file and the change is theirs.
- One e2e run failed at login on the desktop projects ("Accesso non riuscito") while the other workflow's Playwright run was active at the same time. The rerun after it finished was green.

Screenshots (final Overview, mobile/desktop × light/dark × visible/hidden) are in `screenshots/` as `<project>-overview-{visible,hidden}.png`.
