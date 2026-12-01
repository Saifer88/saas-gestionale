# Backend gaps

What the frontend needs and the backend (`src/main/java/com/pirris`) does not provide yet.
Until each item is implemented, the in-page mocks (`src/mocks/handlers`) behave as the finished
backend would. Gap endpoints are mocked even in `npm run dev:backend` (`gapHandlers` in
`src/mocks/index.ts`, empty today: every endpoint the frontend calls exists on the backend); in the
production build nothing is mocked. With `./dev.sh --mock` every endpoint is mocked.

Keep this file in sync: every mocked path absent from `openapi/openapi.json` must be listed here.
`npm run check:gaps` (`scripts/check-gaps.mjs`, also run in CI) fails when a mocked `METHOD /api/path`
is neither in the OpenAPI snapshot nor written here. Gaps on existing endpoints (query params,
fields, validation) are not detectable by the script: add them by hand.

## Summary

What is still open, by area. The rows fixed in the push-overview phase are listed under
[Resolved](#resolved-push-overview-phase) at the end.

| Area      | Missing endpoints (mocked)                                              | Gaps on existing endpoints                                                                   |
| --------- | ----------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Clienti   | —                                                                       | server duplicate check, unpaid counters in the list, attachment storage for legacy downloads |
| Spese     | —                                                                       | optional server-side totals                                                                  |
| Servizi   | —                                                                       | — (notes only)                                                                               |
| Agenda    | —                                                                       | completion 400 with client UUID, no `allowOverlap`/swap, free slots granularity, concurrency |
| Pacchetti | —                                                                       | `PaymentMethod` without Stripe/PayPal, expiry semantics (`T23:59:59`), concurrency           |
| Corsi     | —                                                                       | one weekday per course, concurrency                                                          |
| Auth      | `GET /api/auth/me`, `POST /api/auth/refresh` (not mocked yet, not used) | —                                                                                            |

## Clienti

| Endpoint / field                                                                                                    | Needed by                                                 | Current mock                                                                                                     | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Server-side duplicate check (`409` + `?allowDuplicate=true`)                                                        | Client editor "Possibile cliente duplicato"               | Checked client-side only (`features/clients/domain/duplicates.ts` over `status=all`)                             | Port of Swift `hasDuplicate`: same first+last name key, or same phone digits, or same email key, archived clients included, the edited client excluded. The list comes from `GET /api/clients?status=all`, so archived clients are checked too; two devices can still create the same client at the same time.                                                                                                                                                                                                                                               |
| Unpaid lesson counter in the client list | List badge "Da saldare" | The badge uses `balanceCents > 0` | Client details already expose `unpaidLessonCount`, the number of completed, unpaid, non-free single lessons (no package). |
| Anamnesis attachment storage and downloads | Swift-compatible full detail | Retained files are referenced by ID on PWA writes, but read back inline. | Keeping base64 inline in storage preserves existing Swift reads and rollback compatibility. Dedicated blob downloads would avoid transferring existing files when opening a profile. |

PWA profile updates use `PUT /api/clients/{id}?revision=<n>` and omit `anamnesis`.
`PUT /api/clients/{id}/anamnesis` requires the revision of the opened draft and modifies only
the medical history. Both return `409 STALE_CLIENT` for stale drafts. Existing clients can
still use the legacy profile update without a revision; that path does not detect stale drafts
opened before the request. The PWA references already saved files by version and attachment ID
and checks the actual UTF-8 request size before saving. Only new attachments count toward the
40 MiB request limit; each new file is capped at 25 MiB. Persisted documents keep the Swift format.

## Spese

| Endpoint / field                                                                                                           | Needed by                         | Current mock                                                                                                       | Notes                                                                                                                                                                                                                                                                                                      |
| -------------------------------------------------------------------------------------------------------------------------- | --------------------------------- | ------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Server-side totals (optional) `GET /api/expenses/summary?at=YYYY-MM-DD` → `{business:{month,year}, personal:{month,year}}` | Spese totals card, future reports | Computed client-side from the full list (`src/features/expenses/domain/totals.ts`, port of Swift `ExpenseReports`) | Same rules: ONE_TIME counted when `from ≤ date < to`; RECURRING once per first-of-month from the month of its date; year window = 1 Jan → end of the current month; personal excluded from the business total. Needed once the list is paginated or ranged (today `GET /api/expenses` returns everything). |
| Undo after delete                                                                                                          | Spese delete toast «Annulla»      | The UI re-POSTs the same draft: the restored expense gets a new id                                                 | Fine for manual expenses (nothing references them). A server-side soft delete/restore is not needed unless audit history is wanted.                                                                                                                                                                        |

## Servizi

| Endpoint / field                                          | Needed by         | Current mock                         | Notes                                                                                                                                                                                                                                                                                                                                            |
| --------------------------------------------------------- | ----------------- | ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `POST /api/services/{id}/rates` without `durationMinutes` | —                 | Mock defaults to 60 like the backend | `ServiceRateModel.durationMinutes` defaults to 60, not to the service duration. The UI always sends the duration, so this only matters to other clients.                                                                                                                                                                                         |
| Archive vs. references (`DELETE /api/services/{id}`)      | Archivia servizio | Mock archives unconditionally        | Swift deletes a service only when no appointment uses it and otherwise asks to deactivate it; on the web archive replaces both, so nothing is lost. Client preferences, sessions and packages keep pointing to the archived service/rate (the client editor shows it as "disattivato"). No change needed unless a physical delete is ever added. |

## Agenda

| Endpoint / field                           | Needed by                                                   | Current mock                                                                                                                                                                                  | Notes                                                                                                                                                                                                                                                |
| ------------------------------------------ | ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Completion 400 messages                    | Agenda "Completa"                                           | Mock answers like `SessionService`: "Il pacchetto del partecipante <clientUUID> è scaduto." / "… non ha crediti residui."                                                                     | The message carries the client UUID; the UI replaces UUIDs with client names and pre-checks packages before calling `POST /complete`. A message with the client name (or an error code + `clientId` field) would be cleaner.                         |
| Overlap override (`allowOverlap`) and swap | Session editor "Salva comunque", drag-and-drop swap (Swift) | Mock answers 409 "Sovrapposizione con un'altra sessione pianificata." / "Il trainer non è disponibile in questo orario." for PLANNED sessions (half-open intervals); PROVISIONAL never blocks | The backend forbids PLANNED overlaps, so the UI offers "Salva come provvisorio" instead of Swift "Salva comunque", and drag-and-drop never swaps two sessions. An `allowOverlap` flag and an atomic swap endpoint would restore the Swift behaviour. |
| `GET /api/agenda/free-slots` granularity   | Session editor / reschedule quick hours                     | Mock: 30-minute steps, blocked by PLANNED sessions and unavailability only                                                                                                                    | Swift quick hours are `7,8,9,10,13,14,15,16,17,18,19,20` at :00 and also avoid COMPLETED sessions: the UI computes them client-side from the calendar.                                                                                               |
| Optimistic concurrency on sessions         | Session editor, quick actions                               | None: last write wins                                                                                                                                                                         | Same as Clienti (`updatedAt` or `ETag` → 409).                                                                                                                                                                                                       |

## Pacchetti

| Endpoint / field                   | Needed by                                                      | Current mock                                              | Notes                                                                                                                                                                                                               |
| ---------------------------------- | -------------------------------------------------------------- | --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Expiry semantics                   | Package editor "Ultimo giorno utilizzabile" (inclusive, Swift) | Mock compares `expiresOn < sessionStart` like the backend | The UI always sends `expiresOn = <last day>T23:59:59`, so the last day stays usable. A `LocalDate` "last usable day" column would be clearer. TIME expiry = purchase day + 1/3/6 months (Swift), sent the same way. |
| `PaymentMethod` STRIPE / PAYPAL    | Package and session payment method                             | Mock enum `CASH`, `CARD`, `TRANSFER`, `OTHER`             | Swift also has Stripe and PayPal (PayPal not "in nero" by default). The UI offers the backend enum only.                                                                                                            |
| Optimistic concurrency on packages | Package editor                                                 | None: last write wins                                     | Same as Clienti.                                                                                                                                                                                                    |

## Corsi

| Endpoint / field                  | Needed by     | Current mock                                    | Notes                                                                                             |
| --------------------------------- | ------------- | ----------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| One weekday per course            | Course editor | Mock and backend: `weekday` 1–7, one start time | Swift courses can repeat on several weekdays: the web creates one course per weekday (deviation). |
| Optimistic concurrency on courses | Course editor | None: last write wins                           | Same as Clienti.                                                                                  |

## Auth

| Endpoint / field                                                                   | Needed by                           | Current mock                                                                      | Notes                                                                                                        |
| ---------------------------------------------------------------------------------- | ----------------------------------- | --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `GET /api/auth/me` → `{accountId, email, displayName, role, studioId, studioName}` | Settings → Account, session restore | Not mocked: the UI uses the `TokenResponse` saved at login                        | Needed to refresh the display name/role without logging in again and to validate a stored token at start-up. |
| `POST /api/auth/refresh` (refresh token)                                           | Long sessions in the installed PWA  | Not mocked: on expiry (8h JWT) or any 401 the UI logs out with "Sessione scaduta" | A refresh token (httpOnly cookie or rotating opaque token) would keep the PWA signed in across days.         |

## Resolved (push-overview phase)

Implemented by the backend and removed from the tables above; the frontend calls the real
endpoints and the mocks follow the same contract (`./dev.sh --mock`, tests, e2e).

- Clienti: `GET /api/clients?status=active|archived|all` (400 otherwise); `ClientDetailDto.createdAt/updatedAt`;
  `PUT /api/clients/{id}` applies `preferredServiceId/RateId`, `joinedOn` and `birthDate: null`; restore
  accepts a body-less POST; body limit 40M.
- Spese: automatic fees (`expense:fee:`) are read-only (PUT/DELETE → 409) and their `sourceKey` cannot be set.
- Servizi: atomic save `POST/PUT /api/services` with `rates[]` (rates not listed are archived, a listed
  archived id is restored, at least one rate); `sortOrder` on rates; distinct rate names; the last active
  rate cannot be archived (409); durations ≤ 1440. The editor sends one request per save.
- Agenda: `GET /api/agenda/sessions` with filters; client preference snapshot after create; "today" in the
  studio time zone (`studio.time_zone`, Europe/Rome).
- Pacchetti: `PUT /api/packages/{id}`, `DELETE /api/packages/{id}` (409 rules); a TIME package needs `expiresOn`.
- Corsi: enrollment propagation to future PLANNED occurrences; generation skips expired packages;
  `CourseSummaryDto.enrolledCount` (the list no longer loads every course detail).
- Auth: 401/400 answers carry an `ApiError` body.
- Notifiche e Web Push: `GET/PUT /api/notifications/preferences` (with `dailySummary.includeAmount`),
  `GET /api/push/vapid-public-key` (`testEnabled`), `POST/DELETE /api/push/subscriptions` (upsert, rebind,
  own-only delete), `POST /api/push/test` (404 unless `PUSH_TEST_ENDPOINT=true`), Web Push sender and
  scheduler (lesson start, daily summary).
- Panoramica: `GET /api/overview` with `tomorrowAppointments` and `unpaidByClient`.
- Panoramica: tax parameters are global (`gestionale.overview.tax.*`), not per studio; card/Stripe fee expenses are never created automatically, so Spese and Utile netto omit those fees (Swift creates them).
