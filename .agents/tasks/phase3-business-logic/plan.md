# Implementation Plan — Phase 3: derived business logic

Repo: `/Users/pirrima001/coding/personal/saas-gestionale` (no worktree, edit in place).
**Never run `git commit`, `git push`, `git add` or any staging command.**
Build: `./mvnw clean compile`. Tests: `./mvnw test` (Quarkus + Liquibase on H2 in-memory).
Baseline verified before planning: `./mvnw test` → `Tests run: 56, Failures: 0, Errors: 0`.

No schema change is needed: everything below is derived from existing columns.

## Decisions (user answers, verbatim)

> User answers: D1, D2, D3, E2, E3, E4, E5 → all ★ recommendations.
>
> E1 (user's definition, replaces the ★ proposal where it differs):
> - Two distinct notions.
> - Client balance ("da saldare"): completing a single lesson (no package) generates the income/charge. If the participant is not paid (paid=false), that amount remains owed by the client. So balance = completed single lessons not paid (+ any unpaid package amounts if that concept exists; otherwise packages are charged and paid at purchase, net 0). This matches your ★ formula in effect. Keep the history entries as proposed, newest first.
> - "Incasso" in the overview/summary page: the sum of everything paid OR still to be paid by clients in the time range, i.e. "the income there would be if all clients paid". That is completed single lessons (paid + unpaid) + packages purchased in the range. The Overview endpoint itself stays out of scope (501). Define this computation in the service layer (e.g. AccountService) so Overview/Report can reuse it later, and document the definition in PLAN.md.

The ★ recommendations the user accepted, as rules:

- **D1 completion/reschedule** — new endpoints `POST /api/agenda/sessions/{id}/complete` (no body) and `POST /api/agenda/sessions/{id}/reschedule` `{startDate, durationMinutes?}`. Other transitions stay on `PUT /agenda/sessions/{id}`; every status change (PUT included) goes through the same rules. Allowed transitions: PROVISIONAL↔PLANNED; PROVISIONAL/PLANNED → COMPLETED/CANCELLED/NO_SHOW; COMPLETED/CANCELLED/NO_SHOW → PLANNED (reopen; derived effects disappear by themselves). Same status → same status is always allowed (`complete` on a COMPLETED session = 200 no-op). Anything else → 400. Reschedule only from PLANNED/PROVISIONAL (400 otherwise). Creating a session with any status stays allowed. NO_SHOW: no charge, no credit consumed.
- **D2 course occurrences** — explicit, idempotent `POST /api/courses/{id}/occurrences {from, to}` (dates inclusive, max 26 weeks). Occurrences are PLANNED, duration/service from the template, participants = active enrollments (their `packageId`, price 0). Dates that already exist or that conflict (overlap/unavailability) are skipped and listed in the response. Inactive course → 400. Template change: existing occurrences untouched. Deactivate: future PLANNED occurrences → CANCELLED; restore does not recreate them.
- **D3 expired / exhausted package at completion** — 400 naming the participant, nothing saved. Expired = `expiresOn < session start`. A participant with an expired package is also rejected at booking time (POST/PUT session, POST/PUT participant), 400. Credit check only at completion and only for LESSONS packages. TIME packages: expiry only; remaining = capacity − used is shown, not enforced.
- **E2 overlap** — only a PLANNED session being saved is checked, against other PLANNED sessions and unavailability blocks → 409. Creating an unavailability over existing sessions stays allowed.
- **E3 free slots** — `GET /api/agenda/free-slots?date=&durationMinutes=`, working hours in config (default 07:00–21:00, 30-minute step).
- **E4** — `ClientSummaryDto.balanceCents` on the client list is filled too, with one aggregated query.
- **E5** — `preferredPackageId` on purchase and the preference snapshot on session save stay deferred.

## Planner's interpretations (where the decisions are silent)

- "Already exists" for occurrence generation = any session of that course with exactly that start, **any status** (a CANCELLED single occurrence is not brought back by a re-run; reopen it via PUT). Response reason `ALREADY_EXISTS`.
- Generation copies the enrollment's `packageId` as is, even if expired: the booking-time check covers the HTTP session/participant endpoints only; completion still rejects an expired package.
- Credit counting excludes the session being validated and adds that session's own participants, so the check is order-independent and a re-save of a COMPLETED session passes.
- The slot check (overlap/unavailability) runs on session create, session PUT and reschedule, when the resulting status is PLANNED. Participant writes do not re-run it. The completion check (expiry + credits) runs whenever the resulting status is COMPLETED: create, PUT, `complete`, and participant add/update on a COMPLETED session.
- Validation order on writes keeps today's 404/400s first: reference checks → apply → transition/slot/completion checks. Any `BusinessRuleException` rolls back the whole `@Transactional` write.
- Lessons covered by a package generate neither charge nor history entry. `is_black` is ignored by balance and income.

## Items

- [ ] 1. **PackageService: derived credits, expiry, booking check (FEAT-001 part 1).**
      Add repository queries, a new `PackageService`, change `LessonPackageMapper.toDto` to take the derived counters, route `LessonPackageService` reads through `PackageService`, and add the booking-time expiry check to `AgendaService.checkParticipantRefs`.
      Files: `repository/SessionParticipantRepository.java`, `repository/LessonPackageRepository.java`, `service/PackageService.java` (new), `mapper/LessonPackageMapper.java`, `service/LessonPackageService.java`, `service/AgendaService.java`.
      Verify: `./mvnw clean compile` succeeds; `./mvnw test` stays at 56 green.

- [ ] 2. **SchedulingService: overlap, unavailability, free slots (FEAT-001 part 2).** Depends on 1 (same FEAT).
      New `SchedulingService` with `findConflict` / `checkPlannedSlot` / `freeSlots`; config keys; `GET /agenda/free-slots` endpoint + `FreeSlotDto`; call `checkPlannedSlot` from `AgendaService.createSession/updateSession` when the resulting status is PLANNED.
      Files: `service/SchedulingService.java` (new), `repository/TrainingSessionRepository.java`, `dto/agenda/FreeSlotDto.java` (new), `resource/AgendaResource.java`, `resource/impl/AgendaResourceImpl.java`, `service/AgendaService.java`, `src/main/resources/application.properties`.
      Tests: `src/test/java/com/pirris/resource/PackageCreditsTest.java`, `src/test/java/com/pirris/resource/SchedulingTest.java` (new).
      Verify: `./mvnw test` — all 56 existing tests plus the new ones pass.

- [ ] 3. **SessionService: transitions, completion, reschedule (FEAT-002).** Depends on 1–2.
      New `SessionService` (`checkTransition`, `enforceCompletion`, `complete`, `reschedule`), `RescheduleDraftDto`, two endpoints; `AgendaService.updateSession` checks the transition and the completion rules; `createSession`, `addParticipant`, `updateParticipant` run the completion check when the session is COMPLETED.
      Files: `service/SessionService.java` (new), `dto/agenda/RescheduleDraftDto.java` (new), `resource/AgendaResource.java`, `resource/impl/AgendaResourceImpl.java`, `service/AgendaService.java`, `service/PackageService.java`.
      Tests: `src/test/java/com/pirris/resource/SessionLifecycleTest.java` (new).
      Verify: `./mvnw test` green.

- [ ] 4. **AccountService: balance, history, potential income (FEAT-003).** Depends on 1 (repository queries); independent of 2–4 otherwise.
      New `AccountService` (`balance`, `balances`, `history`, `potentialIncomeCents`), `ClientMapper` takes balance/history as parameters, `ClientService` fills them in list/search/detail/create/update. `PaymentService` stays a 501 stub.
      Files: `service/AccountService.java` (new), `repository/SessionParticipantRepository.java`, `repository/TrainingSessionRepository.java`, `repository/LessonPackageRepository.java`, `mapper/ClientMapper.java`, `service/ClientService.java`.
      Tests: `src/test/java/com/pirris/resource/AccountBalanceTest.java` (new).
      Verify: `./mvnw test` green (including `NotImplementedStubTest`).

- [ ] 5. **Course occurrences + deactivation cascade (FEAT-004).** Depends on 2 (SchedulingService.findConflict).
      `CourseService.generateOccurrences(courseId, draft)` + `POST /courses/{id}/occurrences`; `CourseService.deactivate` cancels future PLANNED occurrences; new DTOs.
      Files: `service/CourseService.java`, `resource/CourseResource.java`, `resource/impl/CourseResourceImpl.java`, `dto/course/OccurrenceGenerationDraftDto.java`, `dto/course/CourseOccurrencesDto.java`, `dto/course/OccurrenceSkipReason.java` (new), `repository/TrainingSessionRepository.java`.
      Tests: `src/test/java/com/pirris/resource/CourseOccurrenceTest.java` (new).
      Verify: `./mvnw test` green.

- [ ] 6. **PLAN.md + docs.** Tick the Phase 3 boxes done (AccountService, PackageService, SchedulingService, SessionService, Course occurrences) and the related Phase 2 sub-items (Pacchetti credits, Corsi occurrence generation, Agenda overlap/slots, Clienti balance/history); leave the two "rimandato" sub-items and Payments/Overview/Report unchecked. Add a "Decisioni Phase 3" block with D1–D3/E1–E5 and the E1 definitions: *saldo cliente* = Σ prezzo partecipanti senza pacchetto, sessione completata, `paid = false`; *incasso (potenziale)* in un intervallo = Σ prezzo partecipanti senza pacchetto di sessioni completate nell'intervallo (pagati + non pagati) + Σ prezzo pacchetti acquistati nell'intervallo, in `AccountService.potentialIncomeCents`. Update stale Javadoc that says "Phase 3" for the parts now done (`AgendaService`, `CourseService`, `LessonPackageService`, `ClientService`, `ClientMapper`, `LessonPackageMapper`, `ClientDetailDto`).
      Files: `PLAN.md`, Javadoc in the files listed.
      Verify: `./mvnw test` green; final count = 56 + new tests, 0 failures.

## Detailed design per item

### Item 1 — PackageService

`SessionParticipantRepository` (subquery keeps everything in `queryForTenant`; `:sid` is reused inside the subquery):
```java
private static final String COMPLETED_SESSION =
    "sessionId in (select s.id from TrainingSessionModel s where s.studioId = :sid and s.status = :completed%s)";
/** Participants using one of the packages whose session is completed, excluding one session (nullable). */
public List<SessionParticipantModel> listCompletedByPackages(Collection<UUID> packageIds, UUID excludeSessionId)
// hql: "packageId in :pids and " + COMPLETED_SESSION formatted with excludeSessionId == null ? "" : " and s.id <> :exclude"
// params: pids, completed = SessionStatus.COMPLETED, exclude (only when non-null). Empty ids → List.of().
```
`LessonPackageRepository`: add `findByIdForTenantForUpdate(UUID id)` copying `CourseRepository.findByIdForTenantForUpdate` (`withLock(LockModeType.PESSIMISTIC_WRITE)`).

`LessonPackageMapper`: replace `toDto(LessonPackageModel)` with
`LessonPackageDto toDto(LessonPackageModel lessonPackage, int usedCredits, int remainingCredits);` and delete `toDtos` (MapStruct cannot iterate a multi-source method). If MapStruct reports ambiguous/unmapped targets, add explicit `@Mapping(target = "x", source = "lessonPackage.x")` per field as `AgendaMapper.toSessionDetail` does. Remove the TODO and the two constant mappings.

`service/PackageService.java` (`@ApplicationScoped`, injects `LessonPackageRepository packages`, `SessionParticipantRepository participants`, `LessonPackageMapper mapper`):
- `Map<UUID, Integer> usedCredits(Collection<UUID> packageIds, UUID excludeSessionId)` — group `listCompletedByPackages` by `packageId`, count.
- `LessonPackageDto toDto(LessonPackageModel p)` / `List<LessonPackageDto> toDtos(List<LessonPackageModel>)` — one `usedCredits` query for the list; `remaining = capacity − used` (no clamp).
- `static boolean isExpired(LessonPackageModel p, LocalDateTime at)` = `p.expiresOn != null && p.expiresOn.isBefore(at)`.
- `void checkBookable(LessonPackageModel p, LocalDateTime sessionStart)` → `BusinessRuleException("Il pacchetto è scaduto.")` (400) when expired.

`LessonPackageService`: inject `PackageService`; `list`, `detail`, `purchase` return `packageService.toDtos/toDto(...)`.

`AgendaService.checkParticipantRefs(SessionParticipantDraftDto draft, LocalDateTime sessionStart)`: after the owner check, `packageService.checkBookable(pkg, sessionStart)`. Callers: `checkReferences(draft)` passes `draft.startDate()`; `addParticipant`/`updateParticipant` pass `session.startDate`.

### Item 2 — SchedulingService

`TrainingSessionRepository`: `listByStatusStartingBetween(SessionStatus status, LocalDateTime from, LocalDateTime to)` (`status = :status and startDate >= :from and startDate < :to`, sorted by `startDate`).

`service/SchedulingService.java` (`@ApplicationScoped`; injects `TrainingSessionRepository`, `UnavailabilityRepository`; `@ConfigProperty(name = "gestionale.agenda.day-start", defaultValue = "07:00") LocalTime dayStart`, `day-end` default `21:00`, `slot-step-minutes` default `30`):
- `enum Conflict { OVERLAP, UNAVAILABLE }`.
- `Optional<Conflict> findConflict(LocalDateTime start, int durationMinutes, UUID excludeSessionId)`: `end = start + duration`. Candidates = `listByStatusStartingBetween(PLANNED, start.minusDays(1), end)`, keep those with `id ≠ exclude` and `c.startDate.plusMinutes(c.durationMinutes).isAfter(start)` → OVERLAP. Else `unavailabilities.listOverlapping(start, end)` non-empty → UNAVAILABLE. Half-open intervals: back-to-back is not a conflict. (Lower bound of one day assumes sessions shorter than 24 h; note it in Javadoc.)
- `void checkPlannedSlot(TrainingSessionModel s)`: only when `s.status == PLANNED`; `findConflict(s.startDate, s.durationMinutes, s.id)`; OVERLAP → `BusinessRuleException.conflict("Sovrapposizione con un'altra sessione pianificata.")`, UNAVAILABLE → `conflict("Il trainer non è disponibile in questo orario.")` (409).
- `List<FreeSlotDto> freeSlots(LocalDate date, int durationMinutes)`: `durationMinutes <= 0` → 400; for `t = date.atTime(dayStart)`, step `slotStep`, while `t + duration ≤ date.atTime(dayEnd)`: add when `findConflict(t, duration, null)` is empty. Load the day's candidates once (sessions in `[dayStart−1d, dayEnd)`, unavailabilities overlapping the day) and test in memory to avoid one query per slot.

`dto/agenda/FreeSlotDto.java`: `record FreeSlotDto(LocalDateTime start, LocalDateTime end)`.
`AgendaResource`: `@GET @Path("/free-slots") List<FreeSlotDto> freeSlots(@RestQuery("date") LocalDate date, @RestQuery("durationMinutes") Integer durationMinutes);` Impl defaults: date = `LocalDate.now()`, duration = 60.
`application.properties`: add `gestionale.agenda.day-start=07:00`, `gestionale.agenda.day-end=21:00`, `gestionale.agenda.slot-step-minutes=30` next to `gestionale.jwt.duration-seconds`.

`AgendaService`: inject `SchedulingService scheduling`; in `createSession` call `scheduling.checkPlannedSlot(session)` after `mapper.applySessionDraft` and before `persistForTenant` (id is null → nothing excluded); in `updateSession` after `applySessionDraft` (before participant replacement).

Existing `AgendaWriteTest` stays green: its PLANNED sessions are on distinct times per day, and the only PUT that moves a PLANNED session (2030-03-17 10:00 → 11:00) excludes itself.

Tests (each class: own studio UUID, own far-future year, fixtures via HTTP or `QuarkusTransaction.requiringNew()` as in `AgendaWriteTest.foreignFixtures`):
- `PackageCreditsTest` (studio `77777777-…`, year 2032): LESSONS package capacity 3 → `GET /packages/{id}` used 0/remaining 3; participant with the package in a PLANNED session → still 0; a session POSTed as COMPLETED → used 1/remaining 2 (detail and `GET /packages?clientId=`); CANCELLED, NO_SHOW and PROVISIONAL sessions not counted; booking a participant with `expiresOn` before the session start → 400 on POST session, POST participant, PUT participant; `expiresOn` after the start → 201. Isolation: insert via `QuarkusTransaction` a foreign-studio COMPLETED session with a foreign-studio participant row carrying the own package id → not counted in used credits; `GET /packages/{foreignPackageId}` → 404.
- `SchedulingTest` (studio `78787878-…`, year 2032): PLANNED overlapping PLANNED → 409 on POST and PUT; back-to-back → 201; PROVISIONAL and CANCELLED do not block and are not checked; PUT keeping the same time → 200 (self excluded); PUT CANCELLED→PLANNED into an occupied slot → 409; PLANNED inside an unavailability → 409; unavailability created over a PLANNED session → 201; 409 leaves nothing persisted. `GET /agenda/free-slots?date=…&durationMinutes=60` excludes the busy slots, starts at 07:00, last slot ends ≤ 21:00. Isolation: a foreign-studio PLANNED session and unavailability at the same time do not block a session in the own studio and do not remove free slots.

### Item 3 — SessionService

`service/SessionService.java` (`@ApplicationScoped`; injects `TrainingSessionRepository sessions`, `SessionParticipantRepository participants`, `LessonPackageRepository packages`, `PackageService packageService`, `SchedulingService scheduling`, `AgendaMapper mapper`; must NOT inject `AgendaService`):
- `static void checkTransition(SessionStatus from, SessionStatus to)` with the D1 table; `from == to` allowed; violation → `BusinessRuleException("Transizione di stato non consentita: " + from + " → " + to + ".")`.
- `void enforceCompletion(TrainingSessionModel session)`: no-op unless `session.status == COMPLETED`. Load `participants.listBySession(session.id)`; group those with `packageId` by package; for each package (sorted by id, loaded with `packages.findByIdForTenantForUpdate`): expired at `session.startDate` → `BusinessRuleException("Il pacchetto del partecipante " + clientId + " è scaduto.")`; if `kind == LESSONS`: `used = packageService.usedCredits(Set.of(pkgId), session.id)` + participants of this session with the package `> capacity` → `BusinessRuleException("Il pacchetto del partecipante " + clientId + " non ha crediti residui.")`.
- `@Transactional SessionDetailDto complete(UUID id)`: 404 via `findByIdForTenant`; already COMPLETED → return detail unchanged; `checkTransition(status, COMPLETED)`; set COMPLETED; `enforceCompletion`; return `mapper.toSessionDetail(session, mapper.toParticipantDtos(participants.listBySession(id)))`.
- `@Transactional SessionDetailDto reschedule(UUID id, RescheduleDraftDto draft)`: 404; status not PLANNED/PROVISIONAL → `BusinessRuleException("Solo una sessione pianificata o provvisoria può essere spostata.")`; set `startDate`, and `durationMinutes` when non-null; `scheduling.checkPlannedSlot(session)`; return detail.

`dto/agenda/RescheduleDraftDto.java`: `record RescheduleDraftDto(@NotNull LocalDateTime startDate, @Positive Integer durationMinutes)`.
`AgendaResource`: `@POST @Path("/sessions/{id}/complete") @Consumes(MediaType.WILDCARD) SessionDetailDto completeSession(@RestPath UUID id);` and `@POST @Path("/sessions/{id}/reschedule") SessionDetailDto rescheduleSession(@RestPath UUID id, @Valid RescheduleDraftDto draft);` (`@Consumes(WILDCARD)` as on `CourseResource.activate`). Impl injects `SessionService` and delegates.

`AgendaService` (inject `SessionService sessionRules`):
- `createSession`: after `insertParticipants`, `sessionRules.enforceCompletion(session)`.
- `updateSession`: `SessionStatus before = session.status` before apply; after apply `SessionService.checkTransition(before, session.status)`, then slot check (item 2), participant replacement, `enforceCompletion(session)`.
- `addParticipant` / `updateParticipant`: after the write, `enforceCompletion(session)`.

`SessionLifecycleTest` (studio `79797979-…`, year 2033): `complete` on PLANNED with a LESSONS package participant → 200 COMPLETED, package used 1; second `complete` → 200, still used 1 (idempotent); PUT COMPLETED→PLANNED → credit returns (used 0), complete again → 1; capacity 1 package already used by another completed session → `complete` 400 with message naming the client id, session still PLANNED; expired package (insert participant with expired package via `QuarkusTransaction` to bypass the booking check) → `complete` 400, still PLANNED; TIME package with capacity 1 used twice → both complete; PUT with status COMPLETED on an exhausted package → 400; adding a participant with an exhausted package to a COMPLETED session → 400; NO_SHOW consumes nothing; disallowed transitions (COMPLETED→CANCELLED via PUT, CANCELLED→COMPLETED via `complete`, NO_SHOW→COMPLETED) → 400; reschedule PLANNED → 200 new start; reschedule into an overlap → 409; reschedule a COMPLETED session → 400; reschedule without `startDate` → 400 validation. Isolation: `complete` / `reschedule` on a foreign-studio session → 404 and the foreign row is unchanged; a foreign completed participant on the same package id is not counted.

### Item 4 — AccountService

Repository queries:
- `SessionParticipantRepository.listCompletedSingleLessons(UUID clientId /* nullable = all */, Boolean paid /* nullable = any */)`: `packageId is null and <COMPLETED_SESSION>` + optional `clientId = :clientId`, `paid = :paid`.
- `SessionParticipantRepository.listBySessions` (exists) for the income range.
- `TrainingSessionRepository.listByIds(Collection<UUID>)` (empty → `List.of()`) and `listByStatusStartingBetween` (item 2) for completed sessions in a range.
- `LessonPackageRepository.listPurchasedBetween(LocalDateTime from, LocalDateTime to)` (`purchasedOn >= :from and purchasedOn < :to`).

`service/AccountService.java` (`@ApplicationScoped`):
- `long balance(UUID clientId)` = Σ `priceCents` of `listCompletedSingleLessons(clientId, false)`.
- `Map<UUID, Long> balances()` = same query with `clientId = null`, grouped by `clientId` (one query, E4).
- `List<ClientDetailDto.HistoryEntry> history(UUID clientId)`: for each completed single lesson (session dates from `listByIds`): `("lesson", "Lezione", +price)` at `session.startDate`, plus `("lesson_payment", "Pagamento lezione", −price)` at the same date when `paid`; for each `packages.listByClient(clientId)`: `("package", "Acquisto pacchetto", +price)` and `("package_payment", "Pagamento pacchetto", −price)` at `purchasedOn`. Build chronologically (charge before its payment), then reverse → newest first. Σ amounts == `balance(clientId)`.
- `long potentialIncomeCents(LocalDateTime from, LocalDateTime to)` (half-open): Σ price of participants without package of COMPLETED sessions starting in range (paid + unpaid) + Σ price of packages purchased in range. Javadoc: the "incasso" definition for Overview/Report (E1).

`ClientMapper`: `ClientSummaryDto toSummary(ClientModel client, long balanceCents)`, `ClientDetailDto toDetail(ClientModel client, long balanceCents, List<ClientDetailDto.HistoryEntry> history)`; delete `toSummaries`; drop the constant/expression mappings; explicit `source = "client.x"` mappings if MapStruct needs them.
`ClientService`: inject `AccountService`; `listActive`/`search` → one `balances()` map, map each client with `getOrDefault(id, 0L)`; `detail`/`create`/`update` → `mapper.toDetail(client, account.balance(id), account.history(id))`. Update the class Javadoc.

`AccountBalanceTest` (studio `7a7a7a7a-…`, year 2034, `@Inject AccountService` for income): two completed single lessons 3000 unpaid + 2000 paid → balance 3000 on `GET /clients/{id}` and on the client in `GET /clients`; a PLANNED/CANCELLED/NO_SHOW lesson adds nothing; a package purchase 10000 → balance unchanged; a completed lesson covered by the package → no charge, no history entry; history newest first with types `lesson`, `lesson_payment`, `package`, `package_payment` and Σ amounts = balance; reopening the session (COMPLETED→PLANNED) removes the charge. `potentialIncomeCents` over the test range = 3000 + 2000 + 10000 (call inside the test with `@TestSecurity`/`@JwtSecurity`, as `ResourceTenantIsolationTest` does with repositories). Isolation: foreign-studio completed participant for a foreign client is not in `balances()`/income; `GET /clients/{foreignId}` → 404.

### Item 5 — Course occurrences

DTOs in `dto/course/`:
- `OccurrenceGenerationDraftDto(@NotNull LocalDate from, @NotNull LocalDate to)`
- `OccurrenceSkipReason { ALREADY_EXISTS, OVERLAP, UNAVAILABLE }`
- `CourseOccurrencesDto(UUID courseId, List<Created> created, List<Skipped> skipped)` with nested `record Created(UUID sessionId, LocalDateTime startDate)` and `record Skipped(LocalDateTime startDate, OccurrenceSkipReason reason)`.

`TrainingSessionRepository`: `listByCourseStartingBetween(UUID courseId, LocalDateTime from, LocalDateTime to)` (any status) and `listByCourseStatusStartingAfter(UUID courseId, SessionStatus status, LocalDateTime after)`. Parameter names must not be `sid`.

`CourseService` (inject `TrainingSessionRepository sessions`, `SessionParticipantRepository sessionParticipants`, `SchedulingService scheduling`):
- `@Transactional CourseOccurrencesDto generateOccurrences(UUID courseId, OccurrenceGenerationDraftDto draft)`: `findByIdForTenantForUpdate` (404); `to < from` → 400 "La fine deve essere successiva all'inizio."; `to > from.plusWeeks(26)` → 400 "Intervallo massimo 26 settimane."; `!course.active` → 400 "Il corso non è attivo.". Existing starts = `listByCourseStartingBetween(course.id, from.atStartOfDay(), to.plusDays(1).atStartOfDay())`. For each date in `[from, to]` with `getDayOfWeek().getValue() == course.weekday`, `start = date.atTime(course.startTime)`: in existing → skip ALREADY_EXISTS; `scheduling.findConflict(start, course.durationMinutes, null)` → skip OVERLAP/UNAVAILABLE; else persist `TrainingSessionModel` (status PLANNED, `durationMinutes`, `serviceId`, `courseId`, notes "") and one `SessionParticipantModel` per `participants.listActiveByCourse(course.id)` (clientId, packageId, priceCents 0, defaults for the rest) via `persistForTenant`.
- `deactivate`: also set `status = CANCELLED` on `listByCourseStatusStartingAfter(id, PLANNED, LocalDateTime.now())`.
- `update` and `activate`: unchanged.
`CourseResource`: `@POST @Path("/{id}/occurrences") CourseOccurrencesDto generateOccurrences(@RestPath UUID id, @Valid OccurrenceGenerationDraftDto draft);` (200). Impl delegates.

`CourseOccurrenceTest` (studio `7b7b7b7b-…`, year 2035): course on weekday 2 with two active enrollments (one with a package) and one inactive enrollment; generate a 4-week range → 4 created, each a PLANNED session with `courseId`, template duration/service, 2 participants (package id copied, price 0) visible in `GET /agenda/sessions/{id}` and the calendar; re-run → 0 created, 4 `ALREADY_EXISTS`; a PLANNED session and an unavailability on two occurrence dates → those skipped as OVERLAP/UNAVAILABLE; `to < from` / 27 weeks → 400; missing `from` → 400 validation; inactive course → 400; `DELETE /courses/{id}` → future PLANNED occurrences CANCELLED, a COMPLETED occurrence and a past PLANNED one (inserted with a 2020 date via `QuarkusTransaction`) unchanged; restore creates nothing. Isolation: generate on a foreign-studio course → 404; a foreign-studio PLANNED session at an occurrence time does not cause a skip.

## Digest

| File | Block to change | Covered by | Read state |
|---|---|---|---|
| `src/main/java/com/pirris/repository/SessionParticipantRepository.java` | add after `deleteBySession(UUID)`; existing `listBySessions`, `listBySession` use `queryForTenant(hql, null, Map)`, `:sid` reserved | PackageCreditsTest, AccountBalanceTest | read |
| `src/main/java/com/pirris/repository/LessonPackageRepository.java` | add `findByIdForTenantForUpdate`, `listPurchasedBetween` after `listAllSorted()` | SessionLifecycleTest, AccountBalanceTest | read |
| `src/main/java/com/pirris/repository/TrainingSessionRepository.java` | add after `listNotCancelledBetween(start,end)` | SchedulingTest, CourseOccurrenceTest | read |
| `src/main/java/com/pirris/repository/CourseRepository.java` | pattern only: `findByIdForTenantForUpdate` with `withLock(PESSIMISTIC_WRITE)` | — | read |
| `src/main/java/com/pirris/mapper/LessonPackageMapper.java` | `toDto(LessonPackageModel)` with two `constant = "0"` mappings + `toDtos` | PackageCreditsTest, LessonPackageWriteTest | read |
| `src/main/java/com/pirris/mapper/ClientMapper.java` | `toSummary`, `toSummaries`, `toDetail` with `balanceCents` constant `0L` and `history` `List.of()` | AccountBalanceTest, ResourceRegistrationSmokeTest | read |
| `src/main/java/com/pirris/service/LessonPackageService.java` | `list`, `detail`, `purchase` return `mapper.toDto(s)` | LessonPackageWriteTest, PackageCreditsTest | read |
| `src/main/java/com/pirris/service/AgendaService.java` | `createSession`, `updateSession`, `addParticipant`, `updateParticipant`, `checkReferences`, `checkParticipantRefs(SessionParticipantDraftDto)` | AgendaWriteTest, SchedulingTest, SessionLifecycleTest | read |
| `src/main/java/com/pirris/resource/AgendaResource.java` + `impl/AgendaResourceImpl.java` | add endpoints after `removeParticipant`; impl has `@Path("/agenda") @ApplicationScoped`, injects `AgendaService agendaService` | SchedulingTest, SessionLifecycleTest | read |
| `src/main/java/com/pirris/service/ClientService.java` | `listActive`, `search`, `detail`, `create`, `update` call `mapper.toSummaries/toDetail` | AccountBalanceTest | read |
| `src/main/java/com/pirris/service/CourseService.java` | `deactivate(UUID)`; add `generateOccurrences`; `enroll` untouched (accepted behaviours) | CourseOccurrenceTest, CourseWriteTest | read |
| `src/main/java/com/pirris/resource/CourseResource.java` + `impl/CourseResourceImpl.java` | add after `unenroll`; impl delegates to `courseService` | CourseOccurrenceTest | read |
| `src/main/java/com/pirris/service/PaymentService.java`, `OverviewService.java` | untouched, stay 501 | NotImplementedStubTest | read |
| `src/main/resources/application.properties` | add `gestionale.agenda.*` near `gestionale.jwt.duration-seconds=28800` | SchedulingTest | read |
| `src/main/resources/db/changelog/db.changelog-master.xml` | no change (indexes `idx_session_part_package`, `idx_training_session_calendar`, `idx_training_session_course` already exist) | SchemaMappingTest | read |
| `PLAN.md` | Phase 2 🚧 sub-items + Phase 3 section | — | read |

Verified: `./mvnw test` on the current tree → `Tests run: 56, Failures: 0, Errors: 0, Skipped: 0`, BUILD SUCCESS (~15 s). Existing test classes and studios: AgendaWriteTest `6666…`/`6767…`, CourseWriteTest `4444…`/`4545…`, LessonPackageWriteTest `5555…`/`5656…`, ResourceTenantIsolationTest `dddd…`/`eeee…`, NotImplementedStubTest `1111…`; new classes must use different studio UUIDs.
