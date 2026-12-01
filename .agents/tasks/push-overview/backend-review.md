# Backend review (push-overview)
Verdict: APPROVED. No blockers.

Evidence
- Recorded gate: `./mvnw test` final run (run5.log) shows 155 tests, 0 failures, 0 errors. Suites were not re-run.
- Tenant isolation: `NotificationScheduler.runOnce` lists active studios and runs `NotificationService.dispatch` per studio in `TenantRunner`. Accounts are read with `studioId = ?1`. The binding is restored on exit. A failure in one studio does not stop the others.
- Subscriptions: `PushSubscriptionService.subscribe` upserts by endpoint and rebinds through the single cross-tenant `deleteByEndpoint`, which returns only a count. DELETE is restricted to studio, account and endpoint. JWT `sub` is the account id (`AuthService:106`).
- SSRF: endpoints must be https on an allowlisted push-service host, checked on subscribe and again in `JdkPushGateway`. `HttpClient` does not follow redirects by default.
- Expired subscriptions: 404/410 returns GONE and the row is deleted. FAILED keeps the row.
- Crypto: JDK-only (EC, AES/GCM, HmacSHA256, SHA256withECDSAinP1363Format). The RFC 8291 vector test, a startup self-check and the extended native-smoke script are in place. A real native build is not verifiable locally, which the coder states.
- Payloads: title, body, url and tag carry no client data. A test with a unique client name asserts this. Euro amounts are formatted without locale data.
- Scheduler: the lesson-start window is `[start-lead, start+5min)`. The summary is sent once per studio-local day. Claims are insert-then-send, backed by a unique constraint. Time-zone, DST and New York day-boundary tests are recorded.
- Liquibase: the user's v0 decision is followed. New createTable changeSets 016-018 are added, and `time_zone` and `sort_order` sit inside the existing createTable changeSets.
- Deploy and docs: `stack.yml` (VAPID_* required, PUSH_TEST_ENDPOINT defaults to false), `stack.env.example`, README and `dev.sh` are updated.
- Section 3: `GET /agenda/sessions` with filters, `PUT/DELETE /packages/{id}` (409 on use, TIME requires expiry), clients `status` and restore `@Consumes(WILDCARD)`, and the other rows (rates, courses, fee expenses, ApiError mappers). Each has a new test.
- PLAN.md: Contabilità, fatture and Report are marked postponed at the user's request and removed from the active roadmap.

Non-blocking notes
- The shipped, schema-changing `000` and `002` changeSets need `./dev.sh --reset-db`. The coder reports this.
- The running dev server (pid 5044) uses the old schema. This is an operational note only.
