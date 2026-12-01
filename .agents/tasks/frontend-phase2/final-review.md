# Pacchetti, Agenda and Corsi screens for the web frontend (phase 2)

Phase 2 adds three areas to the React frontend: Pacchetti (list, detail, purchase/edit/delete), Agenda (day/week/month views, session cards, detail sheet, session editor, reschedule by sheet and by drag, unavailability) and Corsi (list, detail, editor, enrollment, lesson generation). It also adds cross-links from the client detail and a "Storico appuntamenti" page. All of it runs on MSW mocks that copy the Quarkus rules and messages verbatim, on a v2 mock DB where credits and balances are derived the way `PackageService`/`AccountService` derive them. Navigation moves to 5 mobile tabs with an "Altro" page. Every endpoint or field the backend lacks is recorded in `BACKEND_GAPS.md` and checked by `check:gaps`. No Java was touched in this phase: every modified file under `src/` predates the phase-2 plan and belongs to the phase-1 package-service change.

Watch for: the session editor allows editing CANCELLED/NO_SHOW sessions, where "Provvisorio" fails with a backend transition error and "Programma" silently reopens the session (confirmed). On the real backend the Agenda totals would show only package purchases as if they were the whole period (likely). Neither blocks shipping on mocks.

**Verdict**: APPROVED

## High-level view

Every agenda, package or course write calls one `invalidateBusinessData`, so the derived credits and balances refresh on every screen. The mock handlers match `SessionService` closely (`applySessionDraft` null semantics, `checkTransition`, `enforceCompletion`, half-open PLANNED overlaps). This makes the tests a good proxy for the real contract. It also means a UI path that the backend rejects fails in the mock too, without surfacing in review.

The UI pre-checks the backend rules through one shared `compatiblePackages` helper (session participants, completion, enrollment). It sends expiry as `<day>T23:59:59` so the inclusive Swift "last usable day" survives the backend's `expiresOn < start`.

The session editor sends the full `SessionDraftDto` every time, including `notes: ""` and the complete participant list. That avoids the partial-update traps of the backend mapper. It still sends whatever status the footer button chose, and it does not check that status against the transition table for sessions that are CANCELLED or NO_SHOW.

Several Agenda features depend on `CalendarSlotDto.participants`, which only the mock provides: per-participant prices, the paid toggle, the Bianco/Nero dot and the totals. The gap is documented. The totals panel, however, does not degrade when the field is missing.

The recorded results meet the done criteria. Lint, typecheck, 476 unit tests, `check:gaps` and build all exit 0. The e2e run has 172 passing tests and 12 project-gated skips, with axe clean on all 4 projects. A 40-screenshot browser pass at mobile and desktop, light and dark, found 0 overflow and 0 console errors. These results come from `converge-log.md` and FEAT-006 and were not re-run for this review.

<details>
<summary>Issues (3)</summary>

1. **Edit of CANCELLED/NO_SHOW sessions** — hide "Modifica" for CANCELLED/NO_SHOW in `SessionDetailSheet` (the "Riporta a programmata" action already exists), or have the editor keep the stored status and hide "Provvisorio" for those states.
2. **Totals without `participants`** — when any visible session slot lacks `participants`, `PeriodTotals` should hide the amounts or say they are unavailable, instead of showing a total made only of package purchases.
3. **Non-atomic Bianco/Nero toggle** — the card dot sends one `PUT` per direct-paying participant in sequence. A failure midway leaves a mixed state. Report the partial failure in the toast, or note it next to the concurrency gap in `BACKEND_GAPS.md`.

</details>

<details>
<summary>Details</summary>

### Session editor status on cancelled and absent sessions

`SessionDetailSheet` shows "Modifica" for every status except COMPLETED, and `SessionEditor` marks only COMPLETED as read-only (`readOnly = stored?.status === 'COMPLETED'`). The footer then sends the status of the button that was pressed: `toSessionDraftDto(values, status, stored)`. The backend's `checkTransition` allows COMPLETED/CANCELLED/NO_SHOW to move only to PLANNED. As a result, two things happen on a CANCELLED or NO_SHOW session (**confirmed**):

```
CANCELLED --"Provvisorio"--> PUT status=PROVISIONAL -> 400 "Transizione di stato non consentita: CANCELLED → PROVISIONAL."
CANCELLED --"Programma"----> PUT status=PLANNED     -> session reappears in the calendar (and may 409 on overlap)
```

A user who only wants to fix the notes of a cancelled appointment either gets a technical error or reopens the appointment without being asked. The plan's stated goal was to "prevent mismatches up front". This case slipped through because the mock enforces the same table, so the tests pass. Swift's editor behaves the same way, but SwiftData has no transition table to reject it.

### Agenda totals and card actions on the real backend

The documented fallback for the missing `CalendarSlotDto.participants` is that names come from `clientIds`. The cards handle this: the dot is hidden when `slot.participants` is absent, and the completion pre-check receives `[]` and leaves the decision to the server. `accountingTotals`, however, iterates `session.participants ?? []` and then adds packages purchased in the period. Against the real API the panel would therefore show "Totale" and the Bianco/Nero split built from package purchases alone, with the ratio bar to match. Nothing on screen indicates that single lessons are missing (**likely**: `PeriodTotals` has no check on the field). The BACKEND_GAPS row says "no totals", which is the right outcome but not what the code does.

The Bianco/Nero toggle on a card loops `updateParticipant` over every participant without a package, one request at a time (`useAgenda.ts` `case 'black'`). If one request fails partway, the earlier participants are already flipped. The refetch shows the mixed state, and the toast reports a single error (**confirmed**). Group sessions are the only case, so the impact is small.

### Test coverage

Unit tests cover every Verify case of the plan: inclusive expiry, TIME expiry months, compatible-package filtering, transitions, completion out of credits, PLANNED vs PROVISIONAL overlap, enrollment propagation, generation skip reasons and derived client history. The e2e suites cover purchase, completion with credit consumption, the 409 → provisional path, drag on desktop, the deep link and the client quick actions, with axe on each new screen.

Not tested: editing a CANCELLED/NO_SHOW session; the Agenda with slots that lack `participants` (every test runs on the mock that adds them); partial failure of the multi-participant Bianco/Nero toggle; deleting an unused package end to end in e2e (unit-tested only).

</details>

<details>
<summary>File map</summary>

All phase-2 code is under the untracked `frontend/` tree. The full diff is in `git -C <root> status` / the untracked files under `frontend/`.

- `src/api/{types,agenda,packages,courses,invalidate}.ts`: types, query keys, API wrappers, cross-area invalidation.
- `src/lib/dates.ts`: week, time and expiry helpers.
- `src/app/{sections,BottomTabBar,Sidebar,router,MorePage}.tsx?`: 5-tab navigation, Altro page, new routes.
- `src/components/app/{ClientCombobox,ChoiceChips}.tsx`: ARIA client picker, chip grid.
- `src/features/packages/*`: list, row, detail, editor, domain status/draft.
- `src/features/agenda/*`: page, toolbar, week strip, day/week/month views, card, totals, detail, editors, reschedule, drag, domain (period, layout, conflicts, totals, completion, filter, suggestions, proposal, draft, unavailability, payment, status).
- `src/features/courses/*`: list, detail, editor, enroll, generate, domain draft/format/enrollment.
- `src/features/clients/{ClientDetailPage,ClientSections,ClientSessionsPage}.tsx`: quick actions, account links, session history.
- `src/mocks/{db,derive,seed,index}.ts`, `src/mocks/handlers/{agenda,packages,courses,clients,push}.ts`: mock DB v2, derived accounting, backend-faithful handlers, push deep links.
- `src/i18n/locales/it/{agenda,packages,courses,common,clients}.json`: strings.
- `e2e/{agenda,packages,courses,clients,shell,services,notifications}.spec.ts`: e2e coverage.
- `BACKEND_GAPS.md`, `README.md`: Agenda/Pacchetti/Corsi gaps, mock key v2, routes.

</details>
