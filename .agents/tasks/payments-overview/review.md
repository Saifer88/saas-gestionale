# Review: payments-overview (iteration 1)

Verdict: APPROVED, no blockers.

Evidence checked:
- Course rule (D-P7): `CourseEnrollmentDraftDto.packageId` is `@NotNull`; `CourseService.enroll` (≈line 158) now checks package ownership unconditionally. `CourseWriteTest.enrollWithoutPackageIs400` asserts 400 "Validation Failed" and 0 participants; remaining `null` arguments in the course tests are course drafts, not enrollments.
- Payments: `PaymentService.requireClient` resolves through `ClientRepository.findByIdForTenant`, so an unknown or foreign client gets 404 on balance, unpaid and statement (`PaymentsTest.foreignAndUnknownClientsAre404`). `toBalance` matches D-P5. `balances()` filters per D-P6 and sorts by lastName/firstName. Unpaid lessons skip price 0 and are sorted oldest first. The statement reverses `AccountService.history` (stable ascending sort then reverse), which restores chronological order with each charge before its payment. Opening, entries and closing follow D-P4, and `from > to` gives 400. Every data access goes through tenant repositories.
- Overview: week, month and year use `potentialIncomeCents` over half-open ranges (D-P3). The forecast counts PLANNED sessions from `reference` 00:00, participants without a package (D-P1). The counters count non-cancelled sessions of the week and distinct clients (D-P2). Today's appointments list the non-cancelled sessions of the day. `OverviewDto` is unchanged, and `OverviewResourceImpl` defaults the reference to today. `OverviewTest` checks every figure on a known dataset, with foreign-studio rows in the same week.
- `NotImplementedStubTest` now unit-tests the 501 mapper, which is kept for Report. No endpoint remains a stub.
- PLAN.md: the Payments, Overview, course enrollment, E1 and Phase 4 statement entries are updated. Report is left unchecked.
- Verification (coder-notes): `./mvnw -q test` ran 84 tests with 0 failures and 0 errors (79 − 2 + 1 + 1 + 3 + 2). The only later edit was PLAN.md, which is docs only.
