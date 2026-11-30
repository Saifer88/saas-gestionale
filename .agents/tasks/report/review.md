# Review — Report area (pass 1)

Scope: ReportService, ReportResource/Impl, dto/report/*, ReportTest, smoke test additions, application.properties forfettario block, PLAN.md Report/Phase 4 entries. Other uncommitted files belong to earlier phases and were not part of this change.

Evidence checked against plan.md Decisions 1–7:
- Range and defaults: `ReportService.report` rejects `from > to` with the `PaymentService` message (400). It uses `[from 00:00, (to+1) 00:00)`. `ReportResourceImpl` defaults to the current calendar year, MONTH and the current year for forfettario. The impl repeats `@Path("/report")`.
- Income: the total comes from `AccountService.potentialIncomeCents`. `byMethod` is an EnumMap pre-filled with zeros (enum order). Paid singles go to the participant's method, packages to the package's method, unpaid singles to `unpaidCents`, and `blackCents` covers singles and packages. This matches Decision 2, and the invariant holds because both sums use the same sets.
- Hours and slots: COMPLETED sessions only, each counted once. Slots use a TreeMap by start hour. The average rate uses BigDecimal HALF_UP and returns 0 with no minutes.
- Buckets: `with(MONDAY).plusWeeks(1)` and `withDayOfMonth(1).plusMonths(1)` are clipped to `to`. Expenses are loaded once and filtered half-open per bucket. Net is income minus business expenses.
- Forfettario: the basis is paid singles of COMPLETED sessions plus packages, with black items kept apart. The `pct` chain matches 6b. The parameters are `@ConfigProperty` values with defaults equal to application.properties.
- Tenant isolation: all reads go through TenantRepository subclasses (`queryForTenant`). The ReportTest foreign fixtures (2039-03-15, inside both the report and forfettario ranges) would change every asserted figure if they leaked.
- Expected test figures recomputed by hand (25500, 4000/13000/6000/0, 2500, 9000, 180 min, 8500, monthly and weekly rows, 21800 → 17004 / 4433 / 1886). All match.
- PLAN.md: Report and the two Phase 4 items are ticked, the decisions are recorded, the forfettario defaults are flagged "da confermare per Paola", and Export CSV/PDF is left unticked.
- Verification: verification.md records a full `./mvnw -q test` run with 90 tests and 0 failures. The surefire XML confirms ReportTest 5/0 and ResourceRegistrationSmokeTest 7/0.

Blockers: none.
