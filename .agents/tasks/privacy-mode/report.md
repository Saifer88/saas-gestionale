# Privacy mode (hide amounts) + agenda icon controls

No git commands were run; all changes are uncommitted file edits in `frontend/`.
Screenshots: this folder, `<project>-<screen>-{hidden,visible}.png` for clients list/detail, packages list/detail, agenda day/week/month, session detail, expenses, services, courses list/detail, settings, for the 4 projects (mobile/desktop x light/dark). Mobile card icons: `<project>-session-card-icons.png` and `<project>-agenda-card-icons.png` (mobile only).

## Placement
- Mobile (< lg): `PageHeader` always renders `<PrivacyToggle>` (44x44 icon button, `lg:hidden`) in the actions slot, before the Menu button. So it is on every page, including detail pages with a back button (where Menu is not shown) and `/altro`. Order on Agenda: `+`, `⋮`, eye, Menu.
- Desktop (>= lg): `Sidebar` footer, a full-width labelled row (h-11, icon + "Nascondi importi", `aria-pressed` styled) above the user/theme/logout row. A row was chosen over a 36px icon button to meet the 44px target and show the name.
- Impostazioni: new "Privacy" section with a Switch ("Nascondi importi") and the explanation (device only, tap an amount to peek 5 s).
- Toggle: fixed accessible name "Nascondi importi" + `aria-pressed` (APG toggle button: label does not change with state); open eye = visible, crossed eye = hidden; tooltip; focus ring.

## Storage
`localStorage gestionale.hideAmounts` = `1` when hidden (key removed when visible). Default visible. Read synchronously in the `useState` initializer: the app is client-rendered, so amounts never paint before the preference (no init script needed). `storage` event syncs tabs. Logout does not touch it. Files: `src/privacy/*`.

## Masking
`MoneyText` is the single decision point (`useAmountsHidden`). While hidden the real value is never rendered: a `•••• €` placeholder (tabular, `aria-label` "Importo nascosto", text `aria-hidden`). Sign and `auto` tint are neutralised (no direction leak). Strings (select options, i18n interpolations, dialog body) use `useAmountFormatter()` which returns the same mask.

## Quick peek
Masked amount = button (name "Importo nascosto", title "Tocca per mostrare l'importo per 5 secondi", hit area enlarged to ~44px with a pseudo-element). Click/Enter reveals that one amount for 5 s (`PEEK_MS`), then auto re-hides; press again to hide earlier; the global toggle is untouched. Inside links/buttons (`peek={false}`): Clienti list row (balance), Expenses edit-button row, Agenda week-grid block, mobile PeriodTotals header (it is an expand button). There the mask is `role="img"` plain text, so the row keeps its own action (tested: clicking a masked balance in a client row navigates). No transitions are used for peek, so `prefers-reduced-motion` is respected trivially; icon colour transitions have `motion-reduce:transition-none`.

## Guard
`src/privacy/__tests__/guard.test.ts` (runs in `npm test`): fails if `formatCents` is used outside `MoneyText`/`privacy/usePrivacy.ts`; if `style:'currency'`/`currency:`/`toLocaleString`/`Intl.NumberFormat` (except `lib/money.ts` and the file-size formatter) or a `€` literal appears in code; if `editableMoney` leaves the form modules; if a translation uses `€` other than in "(€)" labels; and it pins the exact list of i18n keys that interpolate an amount (`rateOption`, `confirmIncome.body`, `lessons_*`, `row.purchase`), so a new one must be reviewed. README section "Modalità privacy" documents it.

## Places found and handling
- MoneyText users (peek where allowed): clients row/balance/history, expense rows (rows: no peek; fee row peek) and totals, package detail price, agenda session card / detail participant price, PeriodTotals (total/white/black), week-grid block payment (no peek), service card rates, ServiceEditor archived rate price.
- Strings -> `useAmountFormatter`: ClientEditor + client detail preferred-rate option, PackageEditor "Registrare pacchetto e incasso?" body, PackageRow purchase line, `packageLabel` (pickers in SessionEditor participant billing, EnrollSheet, CourseDetailPage; function now takes the formatter), `serviceLabel` (SessionEditor), rate option in ParticipantFields.
- Agenda white/black ratio bar and its `aria-label` percentages: replaced by a neutral decorative bar (`totals-ratio-hidden`) while hidden (proportions would leak magnitudes).
- Removed unused translation key `clients.list.dueLabel` (`{{amount}}`).
- Toasts: none quote an amount (checked all `toast.*`); ConfirmDialog descriptions: only the package income one (masked). Page `<title>` is static. aria-labels/titles quoting amounts: none found (guard + e2e DOM scan of text and attributes).
- Inputs: values typed/prefilled in fields stay visible (user decision); `placeholder="0,00"` is a hint and ignored by the e2e scan; error messages never quote amounts.

## Agenda icon controls (separate item)
- Card participant row: name · price (MoneyText, muted) · icon control. Paid toggle: 28px circle with a 44px hit area (pseudo-element, no layout shift); unpaid = outlined circle + `Euro`, paid = solid green circle + `Check`; `aria-pressed`, name "Pagato: {name}", title tooltip, press scale 0.97 (`pressable`), 150ms ease-out colour transition.
- Package user: non-interactive `Layers` in a soft green circle, `role="img"` "Pagato con pacchetto" (new key `card.packagePaidIcon`), `data-testid="package-paid"` kept.
- Bianco/Nero: 18px disc (white = Bianco, black = Nero, border keeps >= 3:1 in dark), 44px button, moved to the right end of the first row (time · service) with negative vertical margin so the card has no extra line; it sits inside the content column, so it does not overlap the provisional-confirm column. `data-testid="accounting-dot"`, `data-black`, aria-label/title unchanged.
- Detail sheet reuses the components; it keeps visible text beside the icons for package ("Pagato (con pacchetto)") and for the accounting disc ("Nero"/"Bianco").
- Desktop week grid: read-only icons (`role="img"` with names "Pagato"/"Da pagare", "Contabilità: nero/bianco", `data-black`).
- Tests updated to accessible names / `aria-pressed` / `data-black` (AgendaPage, SessionDetailSheet unit tests, `e2e/agenda.spec.ts`); axe is run on the mobile card screen in both themes.

## Deviations / open points
- Placeholder is `•••• €` (shorter than a real amount), not an exact-width mask.
- The hidden state in plain-text contexts (select options, dialog) has no peek.
- Server-provided history descriptions could quote an amount; the mock ones do not. Not verifiable here.
- Existing visible-state e2e still read amounts (default visible) and pass.
- The card icon hit area is 44px via a pseudo-element; Playwright `boundingBox` reports the 28px visual.

## Command results (in `frontend/`)
- `npm run lint`: pass (exit 0)
- `npm run typecheck`: pass (exit 0)
- `npm test`: 62 files, 508 tests passed
- `npm run check:gaps`: exit 0
- `npm run build`: exit 0
- `npx playwright test` (4 projects, incl. new `e2e/privacy.spec.ts`, axe clean): 214 passed, 14 skipped (project-specific), 0 failed
