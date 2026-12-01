# Report: Web Push, Overview, backend completion

No git state was changed by any step (no commit/stage/stash/reset/checkout); the user commits. `data/` was not touched.

## Command results (final run, same code)

| Command | Result | Log |
|---|---|---|
| `./mvnw test` | pass: 155 tests, 0 failures, 0 errors | `final-mvn-test.log` |
| `npm run lint` | pass (exit 0) | `final-fe-lint.log` |
| `npm run typecheck` | pass (exit 0) | `final-fe-typecheck.log` |
| `npm test` | pass: 64 files, 521 tests | `final-fe-test.log` |
| `npm run check:gaps` | pass: 60 mocked endpoints, 0 not in `openapi.json` | `final-fe-check-gaps.log` |
| `npm run build` | pass (exit 0, PWA `sw.js` generated) | `final-fe-build.log` |
| Playwright (4 projects), from the frontend step | 244 passed, 20 skipped, 0 failed; axe clean | `e2e.log` |

## Manual end-to-end check: NOT done

What was verified: everything above, plus backend integration tests that drive the scheduler with a fixed clock and a mocked `PushGateway` (windows, lead times, idempotency, studio isolation, DST, payload privacy), the RFC 8291 encryption vector, the `/api/push/test` endpoint, and Playwright runs against mocks with screenshots (Overview, Settings → Notifiche, notification deep link: `screenshots/*-overview*.png`, `*-settings-notifications*.png`, `*-notification-deep-link.png`).

What was not verified, and why:
- No real browser subscribed to the real backend, no push delivered, no click on a real notification. Delivery needs a real browser profile with a push service (FCM/Mozilla/Apple) reachable over the internet; this environment cannot provide that, and the subscription endpoint must be on an allowlisted push host.
- `./dev.sh` was not started. A `./dev.sh` / `quarkus:dev` session (pid 5044, ports 8080 and 5173) was already running before this step and is not mine. It is currently in "Error restarting Quarkus" and returns 500 on every API call because the local H2 file still has the old schema. I did not stop it. Restart it with `./dev.sh --reset-db`, then: log in as admin@example.com / admin, Settings → Notifiche, enable notifications, press «Prova: inizio lezione» and «Prova: riepilogo» (shown because `testEnabled` is true in dev), and click the notification. It must open `/agenda?vista=giorno&data=<day>&sessione=<id>` and `/agenda?vista=giorno&data=<day>`.
- Real push delivery: unverified anywhere. The deep-link click path is covered only by the mocked e2e.

## Open decisions (all implemented as below; please confirm)

| Decision | Choice | Rationale |
|---|---|---|
| Lead time of "inizio lezione" and configurability | Per-account `minutesBefore` ∈ {0, 5, 15, 30, 60}, default 15. Sent when `now ∈ [start − lead, start + 5 min)`. | Existing UI contract. A fixed window avoids a backlog of stale pushes after downtime. Enabling lead 60 at 09:30 for a 10:00 lesson sends at once. |
| Daily summary time and configurability | Per-account `time` `HH:mm`, default 07:30, in the studio time zone. Sent within 3 h after that time, once per local day. | Same contract as the UI. The 3 h cap stops a "morning" summary arriving in the evening after an outage. |
| Definition of "guadagno previsto" | Sum of `priceCents` of participants without a package, in PLANNED or COMPLETED sessions of the studio-local day. PROVISIONAL and CANCELLED excluded; paid/black ignored; package users excluded (income booked at purchase). | Same rule as `OverviewService.forecast` and the derived-accounting rules. COMPLETED is included so the figure does not drop when a lesson is completed before a late summary. |
| Lesson count | PLANNED, PROVISIONAL, COMPLETED sessions; a group lesson counts once. | Matches the Agenda. Count and amount differ on PROVISIONAL on purpose. |
| Studio time zone | New `studio.time_zone` (default `Europe/Rome`), fallback `gestionale.studio.default-time-zone`. No UI to edit it. Also used for "today" in Overview and Agenda when `reference` is absent. | Columns are studio-local wall time; the scheduler needs an explicit zone. |
| Zero-lesson days | Summary not sent; a log row is written so a lesson added later does not trigger a stale summary. | A "0 lessons" push is noise. |
| Amount vs privacy mode, no-amounts rule | The summary shows the amount because you asked for it. Privacy mode is device-local and invisible to the server and service worker, so it cannot hide it. New option `dailySummary.includeAmount` (default true) with a switch in Settings → Notifiche and a hint that the OS controls lock-screen visibility. The earlier "no amounts in payloads" rule is lifted for the daily summary only. No client names or personal data in any payload; `lessonStart` has no amount. | Explicit requirement with an opt-out. This is a deviation from the privacy rule; confirm. |
| Overview placement in mobile navigation | Panoramica is the first tab. Bar: Panoramica, Agenda, Clienti, Pacchetti, Spese, Servizi (your five tabs keep their order, with Panoramica added in front). Corsi and Impostazioni stay under «Menu» (`/altro`). | Your decision. **The tab order is for you to confirm.** |
| Compact-bar threshold | The plan said `371.98px`. At 375 px the «Panoramica» label was truncated, so it is `(max-width: 399.98px)`: phones narrower than 400 px get Panoramica, Agenda, Clienti, Pacchetti + «Altro»; 400 px and wider keep six tabs. | Measured by e2e. **Confirm**, or use a shorter label (e.g. «Home») to keep six tabs at 375 px. |
| Landing page `DEFAULT_PATH` | `/panoramica` (was `/clienti`). Also used for `/`, login without `next`, PWA `start_url`, service-worker fallback. | It is the first tab; the Swift app opens on the overview. **Confirm.** |
| Other | Push crypto is pure JDK (RFC 8291/8292), no library. `POST /api/push/test` exists in every build but answers 404 unless the flag is on. At-most-once delivery (log row inserted before sending). Subscription endpoints must be https on an allowlisted push host (SSRF guard, added beyond the plan). Schema changes go into the consolidated v0 changelog (your decision). | See `backend-results.md`. |

## Environment variables and config

- `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` (raw P-256, base64url), `VAPID_SUBJECT` (`mailto:`). Optional in the app (missing → push disabled: key endpoint 503, scheduler no-op); required in `deploy/portainer/stack.yml`.
- `PUSH_TEST_ENDPOINT` (default false; true in dev via `dev.sh`; optional in the Portainer stack).
- Properties: `gestionale.push.allowed-host-suffixes`, `gestionale.push.scheduler.every` (60s), `gestionale.studio.default-time-zone`, `quarkus.http.limits.max-body-size=40M`.
- `dev.sh` generates `config/vapid/vapid.env` (git-ignored) with `openssl` and exports the variables. Generation command for production is in the README and `stack.env.example`.

## Local database: must be recreated

The Liquibase checksums of changeSets 000 and 002 changed (new columns folded into the v0 schema; new tables 016-018). Run `./dev.sh --reset-db` once. The currently running dev server fails until then.

## Native image notes and risks

The native build was not run locally (arm64 Mac); it is verified only in CI (amd64).
- Crypto uses JDK EC, ECDH, `AES/GCM/NoPadding`, `HmacSHA256` and `SHA256withECDSAinP1363Format`. The risk is a provider or algorithm missing from the native image. Mitigations: the boot self-check log `Web Push self-check OK`, and the extended `.github/scripts/native-smoke.sh` (VAPID env, key 200, subscribe 201, `/api/push/test` 200, no crypto errors in the log).
- The smoke test cannot prove delivery to a real push service.
- `java.net.http.HttpClient` over TLS, `@ConfigMapping`, `@Scheduled` and `ZoneId` lookups are standard native paths. Euro amounts are formatted by hand, so no locale data is needed.

## BACKEND_GAPS.md

Fixed (rows removed, 22 plus the whole «Notifiche e Web Push» section): Clienti status/createdAt/preferences/birthDate/restore/body size; Spese fee rows read-only; Servizi atomic save, sortOrder, rate rules, duration ≤ 1440; Agenda sessions list, preference snapshot, studio time zone; Pacchetti PUT/DELETE and TIME expiry; Corsi enrollment propagation, expired packages, `enrolledCount`; Auth 401/400 bodies.

Still open, each needing a product decision or a Swift-parity feature the UI currently works around: optimistic concurrency, server-side duplicate check, unpaid counters, completion 400 with client id, `allowOverlap`/swap, free-slot granularity, STRIPE/PAYPAL, expiry semantics, one weekday per course, attachments in blob storage, expense summary, undo, `auth/me`, `auth/refresh`.

## Deviations from the Swift app

- Overview omits Spese attività, Conversioni, Utile netto/INPS/imposte, Bilancio personale, Migliori clienti, Note generali and «Salda» (all tied to Contabilità e report, postponed by you). Shown: shortcuts, Oggi/Domani, Incassi (settimana, mese, anno, previsti), counters, Da incassare.
- Course occurrences are real generated sessions, so there is no virtual expansion.
- The daily summary carries the expected amount in the push text (opt-out switch), unlike the "no amounts" rule used elsewhere.
- Web push, not local notifications; the lead time is limited to 0/5/15/30/60 minutes.

## Other things to know

- API contract changes the frontend already follows are listed in `backend-results.md`; `frontend/openapi/openapi.json` was regenerated.
- `PLAN.md`, README, `deploy/portainer/*`, `dev.sh` and the native smoke script were updated. Details: `backend-results.md`, `frontend-results.md`.
