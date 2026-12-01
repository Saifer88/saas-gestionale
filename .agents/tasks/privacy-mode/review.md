# Review: privacy mode (frontend)
Verdict: APPROVED. No blockers.

Evidence:
- Single decision point: `MoneyText.tsx` uses `useAmountsHidden` from `PrivacyProvider`. While hidden it renders a fixed mask (`•••• €`, `aria-label` "Importo nascosto", text aria-hidden). Sign and auto tint are neutralised. `formatCents` appears only in MoneyText and `privacy/usePrivacy.ts` (useAmountFormatter for strings).
- Toggle: fixed name "Nascondi importi", `aria-pressed`, 44px (icon button size / h-11 row), focus ring. Placed in PageHeader (`lg:hidden`, rendered on every page including back-button pages), in the Sidebar footer, and in Settings.
- Storage: `gestionale.hideAmounts`, default visible, `storage` event sync, logout untouched.
- Peek: 5s button, keyboard accessible. `peek={false}` inside links/buttons keeps rows clickable.
- Inputs keep typed values. The archived rate price goes through MoneyText.
- Remaining `Intl.NumberFormat` is `features/clients/format.ts`, a file-size formatter (not money), whitelisted by the guard.
- Guard: `src/privacy/__tests__/guard.test.ts` runs in `npm test` and is documented in the README.
- Ratio bar and percentages are replaced while hidden.
- Recorded results in report.md: lint, typecheck, test (508), check:gaps, build, Playwright (214 passed, 0 failed). Screenshots exist (hidden/visible, 4 projects). Nothing is staged.

Notes (not blockers): the mask is a fixed-width string rather than the exact width of each amount. The report documents this, and it leaks no magnitude.
