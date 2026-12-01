# Backend results (push-overview)

No git state was changed (no commit/stage/stash/reset/checkout). `data/` untouched. No dev server was started by this step (a pre-existing `quarkus:dev` JVM, pid 5044, was already running when I finished; I did not start or stop it).

## Commands run and results

| Command | Result |
|---|---|
| `./mvnw -q test` (baseline, before any edit) | pass (exit 0) |
| `./mvnw test -Dtest=WebPushCryptoTest,...` (first batch) | 1 fail: `gestionale.push.scheduler.every` not mapped (`@ConfigMapping` root) → fixed in `VapidConfig` |
| `./mvnw test -Dtest='TenantRunnerTest,NotificationPreferencesTest,PushSubscriptionTest,SchemaMappingTest,TenantIsolationTest'` | pass, 15 tests |
| `./mvnw test -Dtest='NotificationSchedulerTest,PushTestEndpoint*Test,NotificationPreferencesTest,PushSubscriptionTest'` | pass, 23 tests |
| `./mvnw test` after all section 1 + 3 code (run3.log) | pass, 133 tests (existing suite) |
| `./mvnw test` with new section-3 tests (run4.log) | pass, 154 tests |
| `./mvnw -q -DskipTests package -Dquarkus.smallrye-openapi.store-schema-directory=$PWD/frontend/openapi` (then `openapi.yaml` removed) | exit 0, `frontend/openapi/openapi.json` regenerated |
| `bash -n dev.sh`, `bash -n .github/scripts/native-smoke.sh` | ok |
| `./mvnw test` final, after the SSRF allowlist (run5.log) | **pass, 155 tests, 0 failures, 0 errors** |

Logs: `baseline-test.log`, `run1.log`..`run5.log`, `openapi.log` in this directory.

## What was implemented

Schema (user decision: consolidated v0 changelog, no alter changeSets):
- `studio.time_zone` inside `000-create-table-studio`, `service_rate.sort_order` inside `002-create-table-service-rate`.
- New createTable changeSets `016-create-table-push-subscription` (endpoint unique), `017-create-table-notification-preference` (account unique), `018-create-table-notification-log` (unique `account_id,type_raw,ref_key`), FK `account_id → account` (cascade) and indexes. **The local H2 DB must be recreated with `./dev.sh --reset-db`** (checksums of 000/002 changed).

Web Push (section 1):
- `quarkus-scheduler`, `quarkus-junit-mockito` (test) in `pom.xml`; config in `application.properties` (VAPID from env, `%test` throw-away pair, `PUSH_TEST_ENDPOINT`, `gestionale.studio.default-time-zone`, `quarkus.http.limits.max-body-size=40M`); `config/vapid/` git-ignored.
- Entities `PushSubscriptionModel`, `NotificationPreferenceModel`, `NotificationLogModel`, enum `NotificationType` (+ converter, JSON as `lessonStart`/`dailySummary`), tenant repositories, MapStruct `NotificationMapper`.
- `TenantContext` (bound studio, `accountId()` from JWT `sub`), `TenantRunner` (request context + studio binding, restored on exit), `StudioTime`.
- `push/WebPushCrypto` (pure JDK RFC 8291 + RFC 8292; verified against the RFC 8291 appendix vector), `PushGateway`/`JdkPushGateway` (404/410 → GONE), `VapidConfig`, `PushStartupCheck` (logs `Web Push self-check OK`), `NotificationScheduler` (`@Scheduled`, `runOnce(Instant)` for tests), `NotificationService` (selection + payloads + delivery), `PushTestService`.
- Resources `NotificationResource`/`PushResource` + `*ResourceImpl` with class-level `@Path`: `GET/PUT /api/notifications/preferences`, `GET /api/push/vapid-public-key` (`{publicKey,testEnabled}`, 503 when unconfigured), `POST/DELETE /api/push/subscriptions` (upsert, rebind, own-only delete, always 204), `POST /api/push/test` (404 unless flag).
- Decisions D1-D13 followed (lead 0/5/15/30/60 default 15, window `[start-lead, start+5min)`; summary default 07:30 within 3 h once per local day; guadagno previsto = Σ price of participants without package in PLANNED/COMPLETED sessions of the studio-local day; count = PLANNED/PROVISIONAL/COMPLETED; zero-lesson day logged but not sent; `includeAmount`; insert-then-send idempotency; studio time zone).
- Added beyond the plan (security): subscription endpoints must be https on an allowlisted push-service host (`gestionale.push.allowed-host-suffixes`, default FCM/Mozilla/Apple/Windows) because the server POSTs to the endpoint (SSRF). Rejected with 400 "Servizio di notifica non supportato.". The frontend needs no change for real browsers.
- Euro amounts are formatted by hand (`€ 1.240,50`) so no locale data is needed in the native image.

Section 3 and other rows judged needed:
- Overview: `tomorrowAppointments`, `durationMinutes/serviceId/courseId` on appointments, `unpaidByClient`; "today" defaults to the studio time zone (also Agenda calendar/free-slots).
- Clients: `GET /api/clients?status=active|archived|all` (400 on others), restore `@Consumes(WILDCARD)`, `createdAt/updatedAt`, PUT applies `preferredServiceId/RateId` (validated, null clears) and `birthDate:null`.
- Agenda: `GET /api/agenda/sessions` (clientId, packageId, courseId, from, to inclusive days, status; newest first; 400 on bad status); client preference snapshot after create (package, time, duration, price; not service/rate; not for course occurrences).
- Packages: `PUT /api/packages/{id}`, `DELETE /api/packages/{id}` (409 when used/referenced; inactive enrollments and client snapshot lose the reference); TIME needs `expiresOn` (400) on purchase and update. Existing tests that bought TIME packages without expiry were updated.
- Services: `sortOrder` on rates (ordering `sortOrder, price`), atomic create/update with `rates[]` (upsert, archive unlisted, restore listed, one transaction, at least one rate), distinct names (case/accent-insensitive), last active rate cannot be archived (409), duration ≤ 1440.
- Courses: `enrolledCount`; enroll adds to future PLANNED occurrences (package not expired at the start, price 0); unenroll removes from them; generation skips enrollments with an expired package.
- Expenses: `expense:fee:` rows PUT/DELETE → 409, cannot be set via POST/PUT (400).
- Auth: `ApiError` bodies for 401 (`NotAuthorizedException`) and 400 (`BadRequestException`).
- Docs/deploy: `deploy/portainer/stack.yml` (+ `VAPID_*`, `PUSH_TEST_ENDPOINT`), `stack.env.example`, README (push section, VAPID generation, env table, schema count, reset-db), `dev.sh` (generates `config/vapid/vapid.env`, exports `VAPID_*` + `PUSH_TEST_ENDPOINT=true`), `.github/scripts/native-smoke.sh` (VAPID env, checks self-check log, key 200, subscribe 201, test 200), `PLAN.md` (new phase 3b done; Contabilità/fatture/report/export marked postponed by the user), `frontend/openapi/openapi.json` regenerated.

New tests: `WebPushCryptoTest` (RFC vector, off-curve rejection, JWT, openssl key recipe), `TenantRunnerTest`, `NotificationPreferencesTest`, `PushSubscriptionTest` (upsert, rebind across account/studio, own-only delete, validation, SSRF), `NotificationSchedulerTest` (12: windows, lead times, grace, disabled types, no subscription, studio isolation, idempotency, DST day, New York day boundary, zero-lesson day, window end, amount rules, payload privacy with a unique client name, GONE removed / FAILED kept, euro format), `PushTestEndpointTest`/`PushTestEndpointDisabledTest`, `ClientWriteTest`, `AgendaSessionsListTest`, `PackageEditDeleteTest`, `ServiceAtomicSaveTest`, `CourseEnrollmentPropagationTest`, fee tests in `ExpenseWriteTest`, `ApiError` tests in `AuthFlowTest`, extended `ResourceRegistrationSmokeTest` and `OverviewTest`.

## Not done here (left to the frontend loop)
- `frontend/BACKEND_GAPS.md` rows and frontend plan docs were NOT edited (frontend scope, plan B2/B8). Rows now fixed by the backend: Clienti status/createdAt/preferences/birthDate/restore/body size; Spese fees; Servizi atomic save/sortOrder/rules/duration; Agenda sessions list, snapshot, studio time zone; Pacchetti PUT/DELETE, TIME expiry; Corsi propagation/expired packages/enrolledCount; Auth bodies; all Notifiche e Web Push rows. Still open: optimistic concurrency, server duplicate check, unpaid counters, completion 400 with client id, `allowOverlap`/swap, free-slot granularity, STRIPE/PAYPAL, expiry semantics, one weekday per course, attachments blob storage, expense summary, `auth/me`, `auth/refresh`.
- API contract changes the frontend must follow: `ClientDetailDto.createdAt/updatedAt`; `ServiceRateDto.sortOrder`, `ServiceRateDraftDto.sortOrder`, `TrainingServiceDraftDto.rates[]`; `CourseSummaryDto.enrolledCount`; `OverviewDto.tomorrowAppointments/unpaidByClient` and new appointment fields; `VapidKeyDto.testEnabled`; preferences `dailySummary.includeAmount`; `PUT/DELETE /api/packages/{id}`; `GET /api/agenda/sessions`; TIME package requires `expiresOn`; push endpoints must be on a push-service host.

## Native image risks (arm64 Mac, not buildable locally; amd64 built in CI)
- Crypto is JDK-only: `EC` KeyPairGenerator/KeyFactory/AlgorithmParameters/KeyAgreement ("ECDH"), `AES/GCM/NoPadding`, `HmacSHA256`, `SHA256withECDSAinP1363Format`. Risk: a provider/algorithm missing from the native image (SunEC is present in GraalVM for JDK 21; Quarkus enables SSL support by default). Unverified locally. Mitigations: boot self-check log, extended `native-smoke.sh` (runs encrypt+sign through `POST /api/push/test` with `PUSH_TEST_ENDPOINT=true` and greps for crypto errors), dev Portainer stack with `PUSH_TEST_ENDPOINT=true`.
- `java.net.http.HttpClient` over TLS is supported. `@ConfigMapping` with `List<String>`/`Optional<String>` and `@Scheduled` with a config expression are standard Quarkus native paths. Jackson serializes the payload record and a `Map` for the JWT (the record `PushPayloadDto` is not returned by a resource only in `/push/test`, which does return it, so it is registered).
- No locale data is used for amounts (manual formatting). `ZoneId` lookups (`Europe/Rome`, `America/New_York`) use the JDK tz database, which native-image includes.
- The smoke test cannot prove delivery to a real push service; the first real delivery is a manual check in the final step.

## Caveats
- `./mvnw test` leaves the H2 in-memory DB only; `data/` was not touched. The pre-existing dev server on :8080 (pid 5044) uses the old schema; restart with `./dev.sh --reset-db`.
- `PLAN.md`, README and OpenAPI snapshot were updated; `frontend/` sources were not.
