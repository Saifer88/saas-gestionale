import re

p = 'BACKEND_GAPS.md'
lines = open(p).read().split('\n')

# Rows fixed by the backend (push-overview phase): removed by their leading text.
FIXED = [
    '| `GET /api/clients?status=active',
    '| `ClientDetailDto.createdAt`, `updatedAt`',
    '| `PUT /api/clients/{id}` `preferredServiceId`',
    '| `PUT /api/clients/{id}` `birthDate: null`',
    '| `POST /api/clients/{id}/restore` without',
    '| `DELETE /api/expenses/{id}` on automatic fees',
    '| `PUT /api/expenses/{id}` on automatic fees',
    '| Atomic save of a service with its rates',
    '| `ServiceRateDto.sortOrder`',
    '| Server-side rate rules',
    '| Duration range on `TrainingServiceDraftDto`',
    '| `GET /api/agenda/sessions?clientId=',
    '| Client preference snapshot after',
    '| Studio time zone',
    '| `PUT /api/packages/{id}`',
    '| `DELETE /api/packages/{id}` → 204',
    '| TIME packages without `expiresOn`',
    '| Enrollment propagation',
    '| Occurrence generation and expired packages',
    '| `CourseSummaryDto` enrolled count',
    '| `POST /api/auth/login` 401 body',
    '| `POST /api/auth/change-password` wrong current password',
]
removed = []
out = []
for line in lines:
    hit = next((f for f in FIXED if line.startswith(f)), None)
    if hit:
        removed.append(hit)
        continue
    out.append(line)
missing = [f for f in FIXED if f not in removed]
assert not missing, missing
s = '\n'.join(out)

# Whole "Notifiche e Web Push" section: implemented.
a = s.index('## Notifiche e Web Push')
s = s[:a].rstrip() + '\n'

# Attachments row: the body limit part is fixed, blob storage stays open.
old = 'or at least raise the limit (the frontend nginx is planned with `client_max_body_size 40m`).'
assert old in s
s = s.replace(old, 'The backend limit is now 40M (`quarkus.http.limits.max-body-size`) like the frontend nginx (`client_max_body_size 40m`): one 25 MB file fits, several large files in one client still do not.')
old = 'The default body limit (10M) rejects one 25 MB file (≈ 33 MB in base64) and every later save of that client. Move'
assert old in s
s = s.replace(old, 'A 25 MB file is ≈ 33 MB in base64 and every later save of that client re-sends it. Move')
# Duplicate-check row: archived clients are now listed by status=all.
old = 'With the real backend the list has active clients only (see the `status` gap), so archived duplicates are not detected.'
assert old in s
s = s.replace(old, 'The list comes from `GET /api/clients?status=all`, so archived clients are checked too; two devices can still create the same client at the same time.')

# Header and summary.
old = '''backend would. Gap endpoints are mocked even in `npm run dev:backend`; in the production build
nothing is mocked, so gap endpoints answer 404 there.'''
assert old in s
s = s.replace(old, '''backend would. Gap endpoints are mocked even in `npm run dev:backend` (`gapHandlers` in
`src/mocks/index.ts`, empty today: every endpoint the frontend calls exists on the backend); in the
production build nothing is mocked. With `./dev.sh --mock` every endpoint is mocked.''')

a = s.index('## Summary')
b = s.index('## Clienti')
summary = '''## Summary

What is still open, by area. The rows fixed in the push-overview phase are listed under
[Resolved](#resolved-push-overview-phase) at the end.

| Area      | Missing endpoints (mocked)                                              | Gaps on existing endpoints                                                                                     |
| --------- | ----------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Clienti   | —                                                                       | optimistic concurrency, server duplicate check, unpaid counters, attachments in blob storage                   |
| Spese     | —                                                                       | optional server-side totals                                                                                    |
| Servizi   | —                                                                       | — (notes only)                                                                                                 |
| Agenda    | —                                                                       | completion 400 with client UUID, no `allowOverlap`/swap, free slots granularity, concurrency                   |
| Pacchetti | —                                                                       | `PaymentMethod` without Stripe/PayPal, expiry semantics (`T23:59:59`), concurrency                             |
| Corsi     | —                                                                       | one weekday per course, concurrency                                                                            |
| Auth      | `GET /api/auth/me`, `POST /api/auth/refresh` (not mocked yet, not used) | —                                                                                                              |

'''
s = s[:a] + summary + s[b:]

s = s.rstrip() + '''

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
'''
open(p, 'w').write(s)
print('ok', len(removed), 'rows removed')
