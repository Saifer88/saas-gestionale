# Agenda: per-participant accounting (Bianco/Nero)

Frontend only. No git operations were performed; all changes are uncommitted file edits.

## Decisions by point

1. **Editor** (`ParticipantFields.tsx`): every participant who pays directly gets a "Contabilità" control with two options, Bianco and Nero, built on the existing `SegmentedControl` (the same one the package editor uses, with radio semantics and 44px targets).
   - The value shown is `participant.black ?? defaultsToBlack(paymentMethod)`.
   - `black` stays `null` until the user picks an option. After that the explicit value wins, so changing the payment method no longer overrides it.
   - On edit, the stored value is loaded from `sessionToValues` and shown.
   - Participants with a package see no accounting control and send `black: false`.
2. **Mobile card** (`SessionCard.tsx`): the session-level `AccountingDot` button is removed. In its place, `AccountingLabel` is a read-only 20px rounded square placed between the name and the price: dark with "N" for Nero, white with a border and "B" for Bianco.
   - It has `role="img"`, the name "Contabilità: nero/bianco", and keeps `data-testid="accounting-dot"` and `data-black`.
   - It uses fixed #111/#fff colours (21:1 contrast for the letter) with a contrasting border in both themes.
   - The paid and package icons stay in the 28px column; the e2e alignment check still passes.
   - Package participants get no label.
3. **Paid toggle**: when unpaid it is now `border-warning text-warning`, with a euro icon. That is #9e5516 on the light card (5.3:1) and #e3a35a on the dark card (8.7:1), per `globals.css`. When paid it stays solid success with a check. The same applies to the desktop week-grid read-only disc. The detail sheet reuses `PaidToggle`.
4. **Detail sheet and week grid**: each direct payer's row has the label with its word ("N Nero · Prezzo concordato").
   - The session-level Bianco/Nero row is removed from the sheet. The paid toggle is unchanged.
   - The week grid block shows one small label (16px) per direct payer after the paid disc.
   - The 'Imposta Nero/Bianco' context-menu items are removed. Accounting is changed via "Modifica".
5. **Cleanup**: removed the `black` session action and its partial-failure logic in `useAgenda.ts`, `directBlack` (`slot.ts`), the `actions.blackPartial`, `accountingHelp*`, `menu.setBlack/setWhite` and `detail.rows.accounting` strings, the partial-failure unit test, and the BACKEND_GAPS row 'Bulk accounting flag per session'. `PeriodTotals` and the totals code needed no change, because they already split by each participant's `black`.
6. **Tests**:
   - Unit tests updated: AgendaPage, SessionDetailSheet, SessionEditor and draft. New tests cover an explicit choice winning over the payment method, the default `null`, and per-participant radios in the editor.
   - e2e: `payment chips` now checks that the label is not a button; the desktop context menu has no 'Imposta'; the sheet shows the label (with a screenshot and axe).
   - New e2e: 'group appointment: one Nero and one Bianco direct payer, shown as labels' (editor radios, then one label of each on the card or block, then axe).

### Extra requests from the parent session
- **No "Completata" pill on the mobile card.** The pill is not rendered for COMPLETED; the green CheckCircle2 ("Completato") remains. The PROVISIONAL and NO_SHOW pills stay. The week grid and month view had no textual "Completata" badge (icon only), so they are unchanged. The detail sheet still shows the status. Existing tests already assert via `data-status` or the icon name.
- **No "Prezzo concordato" with a package.** With a package selected, the Tariffa, Prezzo concordato and Contabilità fields are hidden. The price is neither validated nor sent: the DTO sends `priceCents: 0` and `black: false`. Choosing "No" again brings the fields back; if the price is 0, it is set back to the participant's rate (or the first rate). The detail sheet already showed no agreed-price row for package participants. `SessionEditor.test.tsx` asserts the field is absent with a package and enabled with "No". The draft test was updated: the package participant now sends 0 instead of the old Swift-style retained price.

## Files changed (frontend/)
- `src/features/agenda/ParticipantFields.tsx`, `SessionEditor.tsx`, `SessionCard.tsx`, `SessionDetailSheet.tsx`, `WeekGrid.tsx`, `useAgenda.ts`, `slot.ts`, `domain/draft.ts`
- `src/i18n/locales/it/agenda.json`, `BACKEND_GAPS.md`
- Tests: `src/features/agenda/__tests__/{AgendaPage,SessionDetailSheet,SessionEditor}.test.tsx`, `src/features/agenda/domain/__tests__/draft.test.ts`, `e2e/agenda.spec.ts`

## Command results
- `npm run lint` ok · `npm run typecheck` ok · `npm test` 62 files, 509 tests passed · `npm run check:gaps` ok · `npm run build` ok
- `npx playwright test e2e/agenda.spec.ts e2e/shell.spec.ts` on 4 projects: 84 passed, 4 skipped (project-specific skips that already existed), axe clean. After the final screenshot tweak, the new test was rerun: 4 passed.

## Screenshots (`screens/`)
- Mobile card: `mobile-{light,dark}-session-card-icons.png` (full page: `-agenda-card-icons.png`)
- Editor participant rows: `mobile-{light,dark}-agenda-editor-participants.png`
- Detail sheet: `desktop-{light,dark}-agenda-detail-accounting.png`
- Desktop week block: `desktop-{light,dark}-week-block.png`
