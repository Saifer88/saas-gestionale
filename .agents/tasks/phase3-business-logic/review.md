# Derived business logic for packages, scheduling, session lifecycle, balances and course occurrences

Phase 3 fills the stub services with logic derived entirely from existing rows, with no schema change. Package credits come from participants of completed sessions. Overlap checks only apply to PLANNED sessions. A new `SessionService` owns the status transition table and the completion check. `AccountService` computes client balance, history and the E1 "potential income". Course occurrences are generated on request as ordinary `training_session` rows. The implementation follows plan.md item by item and the D1–D3/E1–E5 decisions. `./mvnw test` gives 77 tests, 0 failures (56 baseline + 21 new). `/api/payments` and `/api/overview` still answer 501, and no ledger or consumption table was added.

Watch for: moving a session's start (PUT without `participants`, or `reschedule`) does not re-run the booking-time expiry check on its existing participants (confirmed, non-blocking, caught at completion). The overlap check takes no lock, so two concurrent PLANNED writes can both pass (likely, low risk for a single trainer). Completed course lessons without a package add 0-cent "Lezione" rows to the client history (confirmed, cosmetic).

**Verdict**: APPROVED

## High-level view

Package credits are derived in `PackageService` from `listCompletedByPackages`, which filters on the studio in both the outer query and the `TrainingSessionModel` subquery. Remaining credits are `capacity − used` without clamping, so an overdraft shows as a negative number. Expiry is enforced at booking time on the four HTTP write paths named in D3.

`SchedulingService` implements E2 with half-open intervals. It loads the day's PLANNED sessions and unavailability blocks once, and `freeSlots` tests every candidate slot in memory. The check runs on session create, PUT and reschedule when the resulting status is PLANNED. Nothing serializes two concurrent writes into the same slot.

`SessionService` centralizes the D1 transition table, and the PUT path uses the same rules as `complete`. The completion check locks each LESSONS/TIME package row in id order. It then counts credits excluding the session being validated, which makes `complete` idempotent and lets a re-saved COMPLETED session pass. Reopening a session removes its effects with no extra code, because the effects are derived.

`AccountService` follows the user's E1 definitions: balance = unpaid single lessons of completed sessions; income = all single lessons of completed sessions in the range plus packages purchased in the range. The client list fills `balanceCents` from one query (E4). Income is exposed only as a service method, and Overview/Payments remain 501.

Course occurrence generation is explicit and idempotent. It runs under the course row lock, checks the range, skips existing or conflicting dates and lists the skipped dates, and copies active enrollments as price-0 participants. Deactivation cancels only future PLANNED occurrences.

<details>
<summary>Issues (3)</summary>

1. **Expiry not re-checked when a session moves** — PUT `/agenda/sessions/{id}` without `participants` and `POST .../reschedule` change `startDate` without re-validating existing participants' packages against the new start. Either re-run `checkBookable` on the current participants when the start changes, or document that completion is the only backstop (non-blocking).
2. **Overlap check is not serialized** — `checkPlannedSlot` reads, then writes, with no lock, so concurrent PLANNED writes to the same slot can both succeed. Acceptable for one trainer; note it, or lock a per-studio row if multi-operator use arrives (non-blocking).
3. **Zero-amount course lessons in history** — completed course occurrences whose enrollment has no package produce `lesson` entries of 0 cents in `history`. Filter out `priceCents == 0` in `AccountService.history` if the app should not show them (non-blocking).

</details>

<details>
<summary>Details</summary>

### Booking-time expiry after a start change

D3 requires rejecting an expired package "at booking time (POST/PUT session, POST/PUT participant)". `AgendaService.checkReferences` validates participants only when the draft carries them:

```java
if (draft.participants() != null) {
    draft.participants().forEach(participant -> checkParticipantRefs(participant, draft.startDate()));
}
```

A PUT that moves a session past a participant's `expiresOn` without resending `participants` therefore saves without a 400 (confirmed). `SessionService.reschedule` skips the expiry check entirely (confirmed), but D3 does not list reschedule. `enforceCompletion` still rejects the expired package when the session is completed, so no credit is wrongly consumed. The only effect is that the error appears later than the user would expect. Tests do not exercise this path.

### Concurrency of the slot and credit checks

The credit check locks each package (`PESSIMISTIC_WRITE`, id order) before counting. The overlap check has no equivalent lock. `findConflict` reads PLANNED sessions and the write follows in the same transaction, so two requests can both see a free slot and both commit (likely). Neither concurrency path can be tested on H2 in-memory.

### Account history noise from course occurrences

`generateOccurrences` creates participants with `packageId` copied from the enrollment and `priceCents = 0`. An enrollment without a package therefore yields a "single lesson" at 0 cents. Once completed, `history` emits a `lesson` entry with `amountCents = 0` for it (confirmed in `AccountService.history`). Balance and income are unaffected.

### Test coverage

All six requested areas are covered over HTTP: residual credits and expiry (`PackageCreditsTest`, `SessionLifecycleTest`), overlap/unavailability (`SchedulingTest`), completion effects and idempotency (`SessionLifecycleTest`), balance and income (`AccountBalanceTest`), occurrence generation (`CourseOccurrenceTest`). Each class also has a foreign-studio case. `NotImplementedStubTest` still asserts 501 on `/api/payments/*` and `/api/overview`.

Not tested: expiry after a start change (above), concurrent completion or overlapping writes, and history entries for completed course occurrences.

### Convention checks

No Liquibase changelog change and no ledger or consumption table. Money is `long` cents throughout (`priceCents`, `balance`, `potentialIncomeCents`), and credits are `int` counts. Every new query goes through `TenantRepository.queryForTenant`, which adds `studioId = :sid` and wraps the extra clause in parentheses. The completed-session subquery adds its own `s.studioId = :sid`. No new service calls `Model.find/listAll` on tenant-scoped entities. PLAN.md ticks the five Phase 3 items and the related Phase 2 sub-items, leaves the two "rimandato" items and Payments/Overview/Report unchecked, and documents D1–D3/E1–E5 with the E1 definitions.

</details>

<details>
<summary>File map</summary>

New services: `PackageService` (derived credits, expiry), `SchedulingService` (conflicts, free slots), `SessionService` (transitions, completion, reschedule), `AccountService` (balance, history, potential income).
New DTOs: `FreeSlotDto`, `RescheduleDraftDto`, `OccurrenceGenerationDraftDto`, `CourseOccurrencesDto`, `OccurrenceSkipReason`.
Repositories: `SessionParticipantRepository` (completed-by-package, completed single lessons), `TrainingSessionRepository` (by status/course in range, by ids), `LessonPackageRepository` (purchased in range, locked find).
Mappers: `LessonPackageMapper` and `ClientMapper` take the derived values as parameters.
Services touched: `AgendaService` (expiry, slot, transition, completion hooks), `CourseService` (generation, deactivation cascade), `ClientService` (balance/history), `LessonPackageService` (reads via `PackageService`).
Resources: `AgendaResource`/`Impl` (free-slots, complete, reschedule), `CourseResource`/`Impl` (occurrences).
Config: `gestionale.agenda.*` in `application.properties`. Docs: `PLAN.md`, Javadoc.
Tests: `PackageCreditsTest`, `SchedulingTest`, `SessionLifecycleTest`, `AccountBalanceTest`, `CourseOccurrenceTest`.

Full diff: `git -C /Users/pirrima001/coding/personal/saas-gestionale diff` plus the untracked files; Phase 3 only, relative to `baseline.patch`.

</details>
