# Implementation Plan — Report area

Read-only reporting endpoints on top of the existing derived accounting. No schema
change, no new repository query: every figure comes from repository methods that
already exist (`TrainingSessionRepository.listByStatusStartingBetween`,
`SessionParticipantRepository.listBySessions`, `LessonPackageRepository.listPurchasedBetween`,
`ExpenseRepository.listInRange`) plus `AccountService.potentialIncomeCents`.

Constraints for the implementer: work directly in `/Users/pirrima001/coding/personal/saas-gestionale`
(no worktree). NEVER run `git commit`, `git push`, `git add` or any staging operation.
No ledger table, money in `long` cents, enums serialized as Java names, all data
access through `TenantRepository` subclasses.

## Decisions

User answer (verbatim, relayed by the parent session):

> User answers: all recommended (1A, 2A, 3A, 4A, 5A, 6a A, 6b ★ with INPS gestione separata, 6c A, 6d A, 7A). For Paola's values the user gave no specific numbers: keep the proposed defaults (coefficiente 78%, aliquota 15%, INPS 26.07%, soglia 8,500,000 cents), configurable in application.properties, and note in PLAN.md that they must be confirmed for Paola.

Options as asked and chosen (★ = chosen):

1. **Endpoints and period (1A ★)**
   - `GET /api/report?from=&to=&granularity=WEEK|MONTH` returns one payload: income by method, hours worked, time slots, average hourly rate and the income-vs-expenses series.
   - `from`/`to` are inclusive ISO days. Internally the range is half-open `[from 00:00, (to+1) 00:00)`.
   - A missing `from` defaults to 1 January of the current year, and a missing `to` defaults to 31 December of the current year. `granularity` defaults to `MONTH`. If `from` is after `to`, the request fails with 400 (`BusinessRuleException`, the same message as `PaymentService.statement`).
   - `GET /api/report/forfettario?year=` returns the forfettario estimate for one calendar year (default: the current year), i.e. `[year-01-01, (year+1)-01-01)`.
2. **Income by payment method (2A ★)**: the total is `AccountService.potentialIncomeCents(start, end)`.
   - Paid single lessons go to the participant's `paymentMethod`. A paid single lesson is a participant with `packageId == null` and `paid == true` whose session is COMPLETED and starts in the range.
   - Packages purchased in the range go to the package's `paymentMethod`.
   - Unpaid single lessons (completed, `packageId == null`, `paid == false`) go to `unpaidCents` with no method.
   - `byMethod` lists all four `PaymentMethod` values in enum order, zero included. Invariant: `Σ byMethod + unpaidCents == totalCents`.
   - `blackCents` = Σ of the same income items (paid and unpaid single lessons, plus packages) with `black == true`. It is a detail figure, already included in the total.
3. **Hours worked (3A ★)**: only COMPLETED sessions starting in the range. `sessions` is their count and `minutes` = Σ `durationMinutes`. A group or course session counts once, whatever its participants. Minutes are exposed as `long`, with no fractional hours.
4. **Time slots (4A ★)**: one bucket per start hour (`startDate.getHour()`), computed on the same session set as the hours. Each bucket has `hour`, `sessions` and `minutes`, where `minutes` is the session's full duration attributed to its start hour. Only hours with at least one session appear, in ascending order.
5. **Average hourly rate (5A ★)**: `averageHourlyRateCents = round_half_up(totalIncomeCents × 60 / workedMinutes)`, and 0 when `workedMinutes == 0`. The rounding uses `BigDecimal`/`RoundingMode.HALF_UP`.
6. **Forfettario (calendar year, estimate)**
   - **6a A ★ revenue basis (cash principle)**: `revenueCents` = Σ `priceCents` of paid single lessons (COMPLETED, `packageId == null`, `paid == true`, session starting in the year, `black == false`) + Σ `priceCents` of packages purchased in the year with `black == false`. The lesson date is the session start, because no payment date is stored.
   - **6b ★ computation, INPS gestione separata included** (each step uses `pct(amount, bps) = round_half_up(amount × bps / 10000)`):
     - `taxableCents = pct(revenueCents, coefficientBps)`
     - `inpsCents = pct(taxableCents, inpsRateBps)`
     - `taxCents = pct(max(0, taxableCents − inpsCents), taxRateBps)`
     - `thresholdRemainingCents = revenueThresholdCents − revenueCents` (can be negative)
     - `thresholdExceeded = revenueCents > revenueThresholdCents`
     - The response echoes the parameters it used.
   - **6c A ★ parameters**: configured in `application.properties`, with no DB table and no float. Percentages are in basis points:
     - `gestionale.forfettario.coefficient-bps=7800`
     - `gestionale.forfettario.tax-rate-bps=1500`
     - `gestionale.forfettario.inps-rate-bps=2607`
     - `gestionale.forfettario.revenue-threshold-cents=8500000`
     - These are the defaults. **They must be confirmed for Paola** (78% vs 67%, 5% vs 15%), and PLAN.md must note this.
   - **6d A ★ is_black**: excluded from `revenueCents` and from everything derived from it. Shown apart as `blackCents` = the same basis (paid single lessons + packages in the year) with `black == true`.
7. **Income vs expenses (7A ★)**: one row per bucket of the chosen granularity. Buckets are calendar weeks (Monday–Sunday) or calendar months that intersect the range, each clipped to `[from, to]`. Each row has:
   - `periodStart` (first day) and `periodEnd` (last day, inclusive);
   - `incomeCents = potentialIncomeCents(bucket)`;
   - `businessExpensesCents` = Σ `amountCents` of expenses with `personal == false` dated in the bucket;
   - `personalExpensesCents` = the same for `personal == true`;
   - `netCents = incomeCents − businessExpensesCents`.

   A `totals` row covers the whole range with the same fields. Each expense row counts once, at its `date`: RECURRING expenses are not expanded.

Design choice not asked (implementation-only): there is **no MapStruct mapper** for this area. Mappers in `mapper/` convert entities to DTOs, and the report DTOs are computed figures built directly by the service, as `OverviewService` builds `IncomeCounters`/`WeeklyCounters`. An empty mapper would add nothing.

## Plan

- [ ] 1. Add the report DTOs and the granularity enum.
      Files (create):
      - `src/main/java/com/pirris/dto/report/ReportGranularity.java` is an enum `WEEK, MONTH`, the same shape as `dto/agenda/CalendarView`.
      - `src/main/java/com/pirris/dto/report/ReportDto.java` is a record `ReportDto(LocalDate from, LocalDate to, ReportGranularity granularity, IncomeByMethod income, WorkedHours hours, List<TimeSlot> timeSlots, long averageHourlyRateCents, IncomeVsExpenses incomeVsExpenses)` with these nested records:
        - `IncomeByMethod(long totalCents, List<MethodAmount> byMethod, long unpaidCents, long blackCents)`
        - `MethodAmount(PaymentMethod method, long amountCents)`
        - `WorkedHours(int sessions, long minutes)`
        - `TimeSlot(int hour, int sessions, long minutes)`
        - `IncomeVsExpenses(List<PeriodRow> periods, PeriodRow totals)`
        - `PeriodRow(LocalDate periodStart, LocalDate periodEnd, long incomeCents, long businessExpensesCents, long personalExpensesCents, long netCents)`
      - `src/main/java/com/pirris/dto/report/ForfettarioDto.java` is a record `ForfettarioDto(int year, long revenueCents, long blackCents, int coefficientBps, long taxableCents, int inpsRateBps, long inpsCents, int taxRateBps, long taxCents, long revenueThresholdCents, long thresholdRemainingCents, boolean thresholdExceeded)`.

      Give each record a Javadoc that states the formulas from Decisions, in the style of `OverviewDto`.
      Verify: `./mvnw clean compile` succeeds.

- [ ] 2. Add the forfettario config keys to `src/main/resources/application.properties`, right after the `gestionale.agenda.*` block, with a comment saying the values are defaults to be confirmed for Paola:
      - `gestionale.forfettario.coefficient-bps=7800`
      - `gestionale.forfettario.tax-rate-bps=1500`
      - `gestionale.forfettario.inps-rate-bps=2607`
      - `gestionale.forfettario.revenue-threshold-cents=8500000`

      Files: `src/main/resources/application.properties`
      Verify: done together with item 3 (the keys are injected there).

- [ ] 3. Create `ReportService` (`@ApplicationScoped`, concrete class, no interface) in `src/main/java/com/pirris/service/ReportService.java`. Depends on items 1–2.
      - Injections: `AccountService account`, `TrainingSessionRepository sessions`, `SessionParticipantRepository participants`, `LessonPackageRepository packages`, `ExpenseRepository expenses`, plus the four `@ConfigProperty` fields (`int` bps, `long` threshold), each with a `defaultValue` equal to the property, following `SchedulingService`.
      - `public ReportDto report(LocalDate from, LocalDate to, ReportGranularity granularity)`:
        1. If `from.isAfter(to)`, throw `new BusinessRuleException("La data iniziale è successiva a quella finale.")`.
        2. Set `start = from.atStartOfDay()` and `end = to.plusDays(1).atStartOfDay()`.
        3. Load `completed = sessions.listByStatusStartingBetween(COMPLETED, start, end)`, `rows = participants.listBySessions(ids of completed)` and `bought = packages.listPurchasedBetween(start, end)`.
        4. Build income: `total = account.potentialIncomeCents(start, end)`. Fill an `EnumMap<PaymentMethod, Long>` with every method at 0. Add single paid rows (`packageId == null && paid`) to `p.paymentMethod`, and add `bought` to each package's `paymentMethod`. `unpaid` = single rows with `!paid`. `black` = single rows with `black` + `bought` with `black`.
        5. Hours: `completed.size()` and Σ `durationMinutes`.
        6. Time slots: a `TreeMap<Integer, …>` keyed by start hour.
        7. Average hourly rate per Decision 5.
        8. Buckets: a private `List<LocalDate[]> buckets(from, to, granularity)` helper. The first bucket starts at `from`. The next boundary is `from.with(DayOfWeek.MONDAY).plusWeeks(1)` for WEEK, or `from.withDayOfMonth(1).plusMonths(1)` for MONTH. Each bucket end is `min(nextBoundary − 1 day, to)`.
        9. For each bucket, `incomeCents = account.potentialIncomeCents(...)`, and expenses are summed from one `expenses.listInRange(start, end)` filtered in memory by `date` and `personal`.
        10. Totals: income = `total`, and expenses are summed over the whole list.
      - `public ForfettarioDto forfettario(int year)`: the range is `[year-01-01, (year+1)-01-01)`. Build revenue and black from the completed single paid rows and the purchased packages per Decision 6, then apply the `pct` steps with a private `static long pct(long amount, int bps)` that uses `BigDecimal` with `HALF_UP`.
      - The class Javadoc lists every definition from Decisions, in the style of `AccountService`/`OverviewService`.

      Files: `src/main/java/com/pirris/service/ReportService.java`
      Verify: `./mvnw clean compile` succeeds.

- [ ] 4. Add the resource interface and its implementation. Depends on item 3.
      - `src/main/java/com/pirris/resource/ReportResource.java`:
        - `@Path("/report")`, `@Produces(MediaType.APPLICATION_JSON)`, `@RolesAllowed({ "admin", "user" })`;
        - `@GET ReportDto report(@RestQuery("from") LocalDate from, @RestQuery("to") LocalDate to, @RestQuery("granularity") ReportGranularity granularity)`;
        - `@GET @Path("/forfettario") ForfettarioDto forfettario(@RestQuery("year") Integer year)`;
        - Javadoc in the style of `PaymentResource`.
      - `src/main/java/com/pirris/resource/impl/ReportResourceImpl.java`:
        - `@Path("/report") @ApplicationScoped`; the class-level `@Path` must be repeated;
        - it applies the defaults: `today = LocalDate.now()`, `from` defaults to `today.withDayOfYear(1)`, `to` defaults to `today.withMonth(12).withDayOfMonth(31)`, `granularity` defaults to `MONTH`, `year` defaults to `today.getYear()`;
        - it delegates to `ReportService`, following `OverviewResourceImpl`/`AgendaResourceImpl`.

      Files: the two files above.
      Verify: `./mvnw clean compile` succeeds.

- [ ] 5. Add `src/test/java/com/pirris/resource/ReportTest.java`, a `@QuarkusTest` modelled on `OverviewTest`. Depends on item 4.
      - Setup: `@TestSecurity(user = "report@test", roles = "user")` and `@JwtSecurity` studio `"8d8d8d8d-8d8d-8d8d-8d8d-8d8d8d8d8d8d"`; foreign studio `"8d8d0000-8d8d-8d8d-8d8d-8d8d8d8d8d8d"`.
      - Helpers copied from OverviewTest: `createClient`, `createPackage`, `row`, `createSession`. Extend `createPackage` with the `paymentMethod` and `black` arguments, `row` with the `paymentMethod` and `black` arguments, and `createSession` with a `durationMinutes` argument. Add `createExpense(date, amountCents, personal)` via `POST /api/expenses` with body `{"name":"x","date":…,"amountCents":…,"kind":"ONE_TIME","personal":…}` and expect 201, as in `ExpenseWriteTest`.
      - Foreign fixtures (`QuarkusTransaction.requiringNew()`, as in `OverviewTest.foreignFixtures`), all on 2039-03-15 with `studioId` set to the foreign studio:
        - a client;
        - a COMPLETED 60-minute session at 10:00 with one participant priced 77_777, `paid = true`, `black = false`;
        - a package priced 55_555;
        - `ExpenseModel` rows: business 44_444 and personal 33_333.
      - Own dataset (clients A, B, C):
        - Packages:
          - P1: C, 10000, CARD, `black = false`, purchased `2039-03-05T09:00:00`;
          - P2: C, 6000, TRANSFER, `black = true`, purchased `2039-04-10T09:00:00`.
        - Sessions, given as start, status, minutes, then participants:
          - S1: `2039-03-02T08:15` COMPLETED 60, A 4000 paid CASH;
          - S2: `2039-03-09T08:45` COMPLETED 30, B 2500 unpaid CASH;
          - S3: `2039-04-06T18:00` COMPLETED 90, A 3000 paid CARD black, plus C 0 with P1;
          - S4: `2039-04-07T10:00` NO_SHOW 60, B 5000 unpaid;
          - S5: `2039-04-08T11:00` CANCELLED 60, A 1000 paid;
          - S6: `2039-04-20T10:00` PLANNED 60, A 2000;
          - S7: `2039-05-01T10:00` COMPLETED 60, A 7000 paid CASH;
          - S8: `2039-02-28T10:00` COMPLETED 60, A 800 paid CASH.
        - Expenses: `2039-03-10T10:00` business 1200; `2039-04-15T10:00` personal 3000; `2039-04-30T23:00` business 500; `2039-05-01T00:00` business 9999.
      - Test `reportFiguresOnAKnownDataset`: `from=2039-03-01&to=2039-04-30&granularity=MONTH`. Expected:
        - `income.totalCents` = 25500;
        - `income.byMethod` = CASH 4000, CARD 13000, TRANSFER 6000, OTHER 0, in this order;
        - `income.unpaidCents` = 2500 and `income.blackCents` = 9000;
        - `hours.sessions` = 3 and `hours.minutes` = 180;
        - `timeSlots` = `[{hour 8, sessions 2, minutes 90}, {hour 18, sessions 1, minutes 90}]`;
        - `averageHourlyRateCents` = 8500;
        - `incomeVsExpenses.periods`:
          - [0]: 2039-03-01..2039-03-31, income 16500, business 1200, personal 0, net 15300;
          - [1]: 2039-04-01..2039-04-30, income 9000, business 500, personal 3000, net 8500;
        - `totals`: income 25500, business 1700, personal 3000, net 23800.
      - Test `weeklyBucketsAreMondayToSundayClipped`: run the same dataset with `from=2039-03-01&to=2039-03-12&granularity=WEEK`. Expect 2 periods:
        - 2039-03-01..2039-03-06: income 14000, business 0;
        - 2039-03-07..2039-03-12: income 2500, business 1200, net 1300.

        Put this test in the same method or share the fixtures through `@TestInstance(PER_CLASS)` with `@BeforeAll`. If you use two methods, create the data once in a `@BeforeAll` set up with a static flag, so that the dataset is not duplicated.
      - Test `forfettarioOnAKnownDataset`: `year=2039`. Expected:
        - `revenueCents` = 21800 (4000 + 7000 + 800 + 10000) and `blackCents` = 9000;
        - `coefficientBps` = 7800 and `taxableCents` = 17004;
        - `inpsRateBps` = 2607 and `inpsCents` = 4433;
        - `taxRateBps` = 1500 and `taxCents` = 1886;
        - `revenueThresholdCents` = 8500000, `thresholdRemainingCents` = 8478200, `thresholdExceeded` = false.
      - Test `fromAfterToIsRejected`: `from=2039-05-01&to=2039-04-01` returns 400.
      - Test `defaultsAreApplied`: `GET /api/report` and `GET /api/report/forfettario` with no params both return 200, and `granularity` is `"MONTH"`.

      The foreign rows on 2039-03-15 must not change any figure above. They are included in the expected values by not counting them.
      Files: `src/test/java/com/pirris/resource/ReportTest.java`
      Verify: `./mvnw test -Dtest=ReportTest`. All tests pass. If a figure differs, recheck the dataset against the Decisions formulas before changing the service.

- [ ] 6. Extend the existing smoke and auth coverage. In `src/test/java/com/pirris/resource/ResourceRegistrationSmokeTest.java`:
      - add `reportIsServed()` with the same annotations as the other methods, calling `GET /api/report` and `GET /api/report/forfettario` and expecting 200;
      - add an anonymous `GET /api/report` → 401 inside `anonymousIsRejected`.

      Files: `src/test/java/com/pirris/resource/ResourceRegistrationSmokeTest.java`
      Verify: `./mvnw test -Dtest=ResourceRegistrationSmokeTest` passes.

- [ ] 7. Update `PLAN.md`:
      - Tick Phase 2 `**Report**` and add sub-bullets for the 2 endpoints and a `decisioni:` line, in the style of the Overview/Pagamenti entries, summarising Decisions 1–7 in Italian.
      - Tick Phase 4 "Dashboard incassi vs spese per periodo" and "Statistiche ore lavorate, fasce orarie, media oraria" with "servito da `GET /report`".
      - Add a note that the forfettario parameters (`gestionale.forfettario.*`: coefficiente 78%, aliquota 15%, INPS 26,07%, soglia 85.000 €) are provisional defaults **da confermare per Paola**.
      - Leave Export CSV/PDF unticked.

      Files: `PLAN.md`
      Verify: `./mvnw test`. The full suite passes: 84 existing tests + 5 from ReportTest + 1 smoke test, about 90 in total, with 0 failures.

## Digest

- **Build/test**: `./mvnw clean compile`; `./mvnw test`, which runs Quarkus with Liquibase on in-memory H2. The baseline was verified in this step: `./mvnw -q test` exits 0, and the surefire reports total **84 tests**, all green.
- `service/AccountService.java`: `public long potentialIncomeCents(LocalDateTime from, LocalDateTime to)` = single lessons (`packageId == null`) of COMPLETED sessions starting in `[from, to)` + packages purchased in `[from, to)`. Reuse it as is. It is covered by `AccountBalanceTest`/`OverviewTest`.
- `repository/TrainingSessionRepository.java`: `listByStatusStartingBetween(SessionStatus, LocalDateTime from, LocalDateTime to)` returns a half-open range ordered by `startDate`.
- `repository/SessionParticipantRepository.java`: `listBySessions(Collection<UUID>)` returns `List.of()` when the collection is empty. Participant fields: `priceCents`, `packageId`, `paymentMethod` (default CASH), `paid`, `black`, `clientId`, `sessionId`.
- `repository/LessonPackageRepository.java`: `listPurchasedBetween(from, to)` is half-open. Package fields: `priceCents`, `paymentMethod`, `black`, `purchasedOn`.
- `repository/ExpenseRepository.java`: `listInRange(LocalDateTime fromInclusive, LocalDateTime toExclusive)` takes nullable bounds and returns newest first. Expense fields: `amountCents`, `date`, `personal`, `kind` (ONE_TIME/RECURRING).
- `TrainingSessionModel`: `startDate` (LocalDateTime), `durationMinutes` (int), `status`, `courseId`.
- `PaymentMethod` enum order: CASH, CARD, TRANSFER, OTHER.
- `resource/error/BusinessRuleException(String)` maps to 400 `ApiError`. The message `"La data iniziale è successiva a quella finale."` is already used in `PaymentService.statement`.
- `service/SchedulingService.java`: the config injection pattern is `@ConfigProperty(name = "gestionale.agenda.slot-step-minutes", defaultValue = "30") int slotStepMinutes;`.
- `resource/OverviewResource.java` + `impl/OverviewResourceImpl.java`: the interface carries `@Path`, `@Produces` and `@RolesAllowed({ "admin", "user" })`. The impl carries `@Path("/overview") @ApplicationScoped`, `@Inject`s the service and applies the `LocalDate.now()` default. `AgendaResource` takes an enum query param with `@RestQuery("view") CalendarView view`, and the impl defaults a null value.
- `src/main/resources/application.properties`: lines 104–106 hold the `gestionale.agenda.*` keys. Insert the forfettario block after them.
- Test patterns:
  - `test/.../resource/OverviewTest.java` covers class-level `@TestSecurity`/`@JwtSecurity(studio_id)`, REST helpers (`POST /api/clients`, `/api/packages`, `/api/agenda/sessions` with `participants`), and foreign fixtures via `QuarkusTransaction.requiringNew()` persisting models with `studioId` set directly.
  - `ResourceRegistrationSmokeTest` has one method per resource plus `anonymousIsRejected()`.
- Session POST semantics relied on by the dataset:
  - COMPLETED, CANCELLED, NO_SHOW and PROVISIONAL are accepted at creation (`OverviewTest` creates COMPLETED, CANCELLED and PROVISIONAL directly).
  - Only PLANNED sessions are overlap-checked.
  - Completing a session with a LESSONS package checks credits (capacity 5 is enough for one use) and expiry (no `expiresOn` → fine).
