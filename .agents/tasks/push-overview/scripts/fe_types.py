p = 'src/api/types.ts'
s = open(p).read()


import re


def rep(a, b):
    global s
    pat = re.escape(a).replace('\\\n', '\n\n?')
    m = re.search(pat, s)
    assert m, a[:60]
    s = s[:m.start()] + b + s[m.end():]


rep(""" * Types marked GAP are hand-written for endpoints/fields the backend does not provide yet
 * (see BACKEND_GAPS.md).
 */""", """ * Types marked GAP are hand-written for endpoints/fields the backend does not provide yet
 * (see BACKEND_GAPS.md); none is left for the endpoints below.
 */""")
rep("""  history: HistoryEntry[]
  /** GAP: not in ClientDetailDto yet; present only when the backend (or mock) sends it. */
  createdAt?: LocalDateTime
  /** GAP: not in ClientDetailDto yet. */
  updatedAt?: LocalDateTime
}""", """  history: HistoryEntry[]
}""")
rep("""/**
 * What the client editor sends: every string present (`""` when cleared) and `birthDate` /
 * preferences explicitly `null` when unset (the real backend ignores the nulls: GAP).
 */""", """/**
 * What the client editor sends: every string present (`""` when cleared) and `birthDate` /
 * preferences explicitly `null` when unset (the backend clears them).
 */""")
rep("""/** GAP: `status` query parameter of `GET /api/clients` (real backend returns active only). */""",
    """/** `status` query parameter of `GET /api/clients` (default `active`, anything else → 400). */""")
rep("""export type ServiceRate = Wire<Schemas['ServiceRateDto']> & {
  /**
   * GAP: position in the service's rate list (Swift `ServiceRate.sortOrder`; the first rate is
   * the default). Absent from the real backend, which orders rates by `priceCents`.
   */
  sortOrder?: number
}""", """/** `sortOrder`: position in the service's rate list (the first rate is the default). */
export type ServiceRate = Wire<Schemas['ServiceRateDto']>""")
rep("""/** `POST/PUT /api/services[/{id}]`: rates are edited through their own endpoints. */
export type TrainingServiceDraft = Required<Schemas['TrainingServiceDraftDto']>
/** `POST/PUT /api/services/{id}/rates[/{rateId}]`. */
export type ServiceRateDraft = Required<Schemas['ServiceRateDraftDto']> & {
  /** GAP: see {@link ServiceRate.sortOrder} (mock honours it, real backend ignores it). */
  sortOrder: number
}""", """/** One rate of the atomic save: `id` absent = new rate, an archived id is restored. */
export type ServiceRateItem = Omit<Required<Schemas['ServiceRateItemDto']>, 'id'> & {
  id?: Uuid
}
/**
 * `POST/PUT /api/services[/{id}]`. With `rates` the service and its rates are saved in one
 * transaction (rates not listed are archived, at least one is required); without it only
 * the service fields change.
 */
export type TrainingServiceDraft = Omit<Required<Schemas['TrainingServiceDraftDto']>, 'rates'> & {
  rates?: ServiceRateItem[]
}
/** `POST/PUT /api/services/{id}/rates[/{rateId}]`. */
export type ServiceRateDraft = Required<Schemas['ServiceRateDraftDto']>""")
rep("""/** GAP: filters of `GET /api/agenda/sessions` (newest first). */""",
    """/** Filters of `GET /api/agenda/sessions` (ANDed, newest first). */""")
rep("""/**
 * GAP: `PUT /api/packages/{id}` (Swift package edit). Client, kind and service are immutable;
 * `capacity` must stay ≥ the used credits.
 */
export interface PackageUpdateDraft {
  purchasedOn: LocalDateTime
  priceCents: number
  capacity: number
  expiresOn: LocalDateTime | null
  notes: string
  paymentMethod: PaymentMethod
  black: boolean
}""", """/**
 * `PUT /api/packages/{id}` (Swift package edit). Client, kind and service are immutable;
 * `capacity` must stay ≥ the used credits; `expiresOn: null` clears the expiry (TIME needs it).
 */
export type PackageUpdateDraft = Omit<Required<Schemas['PackageUpdateDraftDto']>, 'expiresOn'> & {
  expiresOn: LocalDateTime | null
}""")
i = s.index("// ---- GAP: notifications & web push ----")
s = s[:i] + """// ---- Notifications & web push ----
/** `GET/PUT /api/notifications/preferences`. */
export interface NotificationPreferences {
  lessonStart: { enabled: boolean; minutesBefore: number }
  /** `includeAmount`: the summary body carries the expected income (decided server-side). */
  dailySummary: { enabled: boolean; time: string; includeAmount: boolean }
}
/** `GET /api/push/vapid-public-key`; `testEnabled`: `POST /api/push/test` answers (not 404). */
export type VapidPublicKey = Wire<Schemas['VapidKeyDto']>
/** `POST /api/push/subscriptions`. */
export interface PushSubscriptionDraft {
  endpoint: string
  keys: { p256dh: string; auth: string }
  userAgent: string
}
/** Notification payload contract (no client names or personal data). */
export interface PushPayload {
  type: string
  title: string
  body: string
  url: string
  tag: string
}
// ---- Overview ----
export type TodayAppointment = Omit<
  Wire<Schemas['TodayAppointment'], 'serviceId' | 'courseId'>,
  'clientIds'
> & {
  clientIds: Uuid[]
}
export type UnpaidByClient = Wire<Schemas['UnpaidByClient']>
/** `GET /api/overview?reference=<day>`; `reference` defaults to the studio's today. */
export type Overview = {
  income: Wire<Schemas['IncomeCounters']>
  week: Wire<Schemas['WeeklyCounters']>
  todayAppointments: TodayAppointment[]
  tomorrowAppointments: TodayAppointment[]
  unpaidByClient: UnpaidByClient[]
}
"""
open(p, 'w').write(s)
