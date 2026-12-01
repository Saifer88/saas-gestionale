# Backend results (overview-full)

Implemented (no git commits, no schema change: `./dev.sh --reset-db` NOT needed):
- `OverviewDto` reshaped (period, income, expenses, netProfit, personal, bestClients, unpaidByClient, netHourlyCents, conversions); `week`/`todayAppointments`/`tomorrowAppointments` and `OverviewMapper` removed.
- New: `OverviewFinanceService`, `OverviewTaxCalculator` (`gestionale.overview.tax.*` in application.properties), `ExpenseTotals`.
- `GET /api/overview?reference=&anchor=`; `POST /api/payments/clients/{id}/settle` (`SettleRequest`).
- Repos: `TrainingSessionRepository.listByStatus`, `SessionParticipantRepository.listByIds`.
- Tests: `OverviewFinanceTest` (golden figures, period/anchor/week/year boundaries, best clients, net hourly, unpaid order, tenant isolation, studio time zone), `OverviewTaxCalculatorTest`, `ExpenseTotalsTest`, `OverviewTest` updated, settle tests in `PaymentsTest`.
- OpenAPI: `frontend/openapi/openapi.json` regenerated from the backend, `src/api/schema.d.ts` via `npm run gen:api`.
- Docs: PLAN.md (Overview block), frontend/BACKEND_GAPS.md (one line).

Runs:
- `./mvnw test` -> 234 tests, 0 failures (`mvn-full.log`). An earlier full run had one failure in the other workflow's `AuthFlowTest` (IllegalAccessError on `AccountModel.passwordHash`) that disappeared on rerun.
- openapi generation: `openapi-gen.log`, `gen-api.log` (exit 0).
