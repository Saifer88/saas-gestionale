/**
 * Aliases over the generated OpenAPI types (src/api/schema.d.ts, `npm run gen:api`).
 *
 * The snapshot marks every response field optional (Java records carry no `required`), but
 * Jackson always serialises every record component. Responses therefore use {@link Wire}:
 * all keys present, with the fields that can really be `null` widened explicitly.
 *
 * Types marked GAP are hand-written for endpoints/fields the backend does not provide yet
 * (see BACKEND_GAPS.md); none is left for the endpoints below.
 */
import type { components } from './schema'

type Schemas = components['schemas']

/** Every key present and non-undefined; `Nullable` keys may be `null`. */
export type Wire<T, Nullable extends keyof T = never> = {
  [K in keyof T]-?: K extends Nullable ? Exclude<T[K], undefined> | null : Exclude<T[K], undefined>
}

export type Uuid = Schemas['UUID']
/** `YYYY-MM-DD` */
export type LocalDate = Schemas['LocalDate']
/** `YYYY-MM-DDTHH:mm:ss` (local, no zone) */
export type LocalDateTime = Schemas['LocalDateTime']
/** `HH:mm:ss` */
export type LocalTime = Schemas['LocalTime']
export type AgendaPreferences = Wire<Schemas['AgendaPreferencesDto']>

// ---- Clients ----

export type ClientSummary = Wire<Schemas['ClientSummaryDto']>

export type HistoryEntry = Wire<Schemas['HistoryEntry']>

export type ClientDetail = Omit<
  Wire<
    Schemas['ClientDetailDto'],
    | 'birthDate'
    | 'preferredServiceId'
    | 'preferredRateId'
    | 'lastAppointmentServiceId'
    | 'preferredPackageId'
    | 'preferredTime'
    | 'preferredDurationMinutes'
    | 'preferredPriceCents'
  >,
  'history'
> & {
  history: HistoryEntry[]
}

/** Request body: always send `""` for cleared strings (backend ignores `null`). */
export type ClientDraft = Schemas['ClientDraftDto']
/**
 * What the client editor sends: every string present (`""` when cleared) and `birthDate` /
 * preferences explicitly `null` when unset (the backend clears them).
 */
export type ClientDraftBody = Required<
  Omit<ClientDraft, 'birthDate' | 'preferredServiceId' | 'preferredRateId'>
> & {
  birthDate: LocalDate | null
  preferredServiceId: Uuid | null
  preferredRateId: Uuid | null
}

/** `status` query parameter of `GET /api/clients` (default `active`, anything else → 400). */
export type ClientStatusFilter = 'active' | 'archived' | 'all'

// ---- Expenses ----

export type ExpenseKind = Schemas['ExpenseKind']

/** `endDate`: last day a recurring expense counts; `null` = "mai" (always up to today). */
export type Expense = Wire<Schemas['ExpenseDto'], 'endDate'>

export type ExpenseDraft = Omit<
  Schemas['ExpenseDraftDto'],
  'amountCents' | 'personal' | 'taxPayment' | 'endDate'
> & {
  amountCents: number
  personal: boolean
  taxPayment: boolean
  endDate: LocalDate | null
}

// ---- Service catalogue ----

/** `sortOrder`: position in the service's rate list (the first rate is the default). */
export type ServiceRate = Wire<Schemas['ServiceRateDto']>

export type TrainingService = Omit<Wire<Schemas['TrainingServiceDto']>, 'rates'> & {
  rates: ServiceRate[]
}

/** One rate of the atomic save: `id` absent = new rate, an archived id is restored. */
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
export type ServiceRateDraft = Required<Schemas['ServiceRateDraftDto']>

// ---- Agenda ----

export type SessionStatus = Schemas['SessionStatus']

export type PaymentMethod = Schemas['PaymentMethod']

export type CalendarView = Schemas['CalendarView']

export type CalendarSlotType = Schemas['CalendarSlotType']

/** `POST/PUT /api/agenda/sessions[/{id}]` participant (`SessionParticipantDraftDto`). */
export type SessionParticipantDraft = Omit<
  Schemas['SessionParticipantDraftDto'],
  'priceCents' | 'packageId' | 'paymentMethod' | 'paid' | 'black'
> & {
  priceCents: number
  /** `null` clears the package. */
  packageId: Uuid | null
  /** `null` keeps the current method (backend default CASH). */
  paymentMethod: PaymentMethod | null
  paid: boolean
  black: boolean
}

export type SessionParticipant = Wire<Schemas['SessionParticipantDto'], 'packageId'>

export type SessionDetail = Omit<
  Wire<Schemas['SessionDetailDto'], 'serviceId' | 'courseId' | 'invoiceDate'>,
  'participants'
> & {
  participants: SessionParticipant[]
}

/**
 * `POST/PUT /api/agenda/sessions[/{id}]`. Null fields keep the stored value except
 * `serviceId`, `courseId` and `invoiceDate` (null clears): always send every field, `notes: ""`
 * to clear. `participants` omitted keeps them; a list replaces them (participant ids change).
 */
export type SessionDraft = Omit<
  Schemas['SessionDraftDto'],
  'durationMinutes' | 'serviceId' | 'courseId' | 'notes' | 'status' | 'invoiceDate' | 'participants'
> & {
  durationMinutes: number
  serviceId: Uuid | null
  courseId: Uuid | null
  notes: string
  status: SessionStatus
  invoiceDate: LocalDateTime | null
  participants?: SessionParticipantDraft[]
}

/** `POST /api/agenda/sessions/{id}/reschedule`. */
export type RescheduleDraft = Schemas['RescheduleDraftDto']

export type FreeSlot = Wire<Schemas['FreeSlotDto']>

export type Unavailability = Wire<Schemas['UnavailabilityDto'], 'reason' | 'notes'>

export type UnavailabilityDraft = Required<Schemas['UnavailabilityDraftDto']>

/**
 * One block of `GET /api/agenda`: a session (status/service/course, client ids) or an
 * unavailability (reason, no session fields).
 */
export type CalendarSlot = Omit<
  Wire<Schemas['CalendarSlotDto'], 'status' | 'serviceId' | 'courseId' | 'reason' | 'notes'>,
  'clientIds' | 'participants'
> & {
  clientIds: Uuid[]
  /**
   * Participants of a session slot (price, package, paid, black); empty for an unavailability.
   * Optional so the UI still degrades to `clientIds` (names only) if a response omits it.
   */
  participants?: SessionParticipant[]
}

/** Filters of `GET /api/agenda/sessions` (ANDed, newest first). */
export interface SessionListFilter {
  clientId?: Uuid
  packageId?: Uuid
  courseId?: Uuid
  /** Inclusive start day `YYYY-MM-DD`. */
  from?: LocalDate
  /** Inclusive end day `YYYY-MM-DD`. */
  to?: LocalDate
  status?: SessionStatus
}

// ---- Packages ----

export type PackageKind = Schemas['PackageKind']

export type LessonPackage = Wire<Schemas['LessonPackageDto'], 'expiresOn' | 'invoiceDate'>

/**
 * `POST /api/packages`. `expiresOn` is always `<last usable day>T23:59:59` (the backend
 * compares `expiresOn < sessionStart`); `capacity` is omitted for TIME packages.
 */
export type PackagePurchaseDraft = Omit<
  Schemas['PackagePurchaseDraftDto'],
  'purchasedOn' | 'priceCents' | 'expiresOn' | 'notes' | 'invoiceDate' | 'black'
> & {
  purchasedOn: LocalDateTime
  priceCents: number
  expiresOn: LocalDateTime | null
  notes: string
  invoiceDate: LocalDateTime | null
  black: boolean
}

/**
 * `PUT /api/packages/{id}` (Swift package edit). Client, kind and service are immutable;
 * `capacity` must stay ≥ the used credits; `expiresOn: null` clears the expiry (TIME needs it).
 */
export type PackageUpdateDraft = Omit<Required<Schemas['PackageUpdateDraftDto']>, 'expiresOn'> & {
  expiresOn: LocalDateTime | null
}

// ---- Courses ----

export type CourseSummary = Wire<Schemas['CourseSummaryDto'], 'serviceId'>

export type CourseParticipant = Wire<Schemas['CourseParticipantDto'], 'packageId'>

export type CourseDetail = Omit<Wire<Schemas['CourseDetailDto'], 'serviceId'>, 'participants'> & {
  /** Active enrollments only. */
  participants: CourseParticipant[]
}

/** `POST/PUT /api/courses[/{id}]`; `serviceId: null` clears the service. */
export type CourseDraft = Omit<
  Schemas['CourseDraftDto'],
  'durationMinutes' | 'maxCapacity' | 'location' | 'serviceId' | 'notes'
> & {
  durationMinutes: number
  maxCapacity: number
  location: string
  serviceId: Uuid | null
  notes: string
}

/** `POST /api/courses/{id}/participants`. */
export type CourseEnrollmentDraft = Schemas['CourseEnrollmentDraftDto']

/** `POST /api/courses/{id}/occurrences` body. */
export type OccurrenceGenerationDraft = Schemas['OccurrenceGenerationDraftDto']

export type OccurrenceSkipReason = Schemas['OccurrenceSkipReason']

export type CourseOccurrences = Omit<
  Wire<Schemas['CourseOccurrencesDto']>,
  'created' | 'skipped'
> & {
  created: Wire<Schemas['Created']>[]
  skipped: Wire<Schemas['Skipped']>[]
}

// ---- Auth ----

export type LoginRequest = Schemas['LoginRequest']

export type TokenResponse = Wire<Schemas['TokenResponse'], 'refreshToken'>

export type ChangePasswordRequest = Schemas['ChangePasswordRequest']
export type RefreshTokenRequest = Schemas['RefreshTokenRequest']

export type AccountRole = 'admin' | 'user'

// ---- Admin: users and studios (`/api/admin/*`) ----
export type AdminAccount = Omit<
  Wire<Schemas['AdminAccountDto'], 'temporaryPasswordExpiresAt'>,
  'role'
> & { role: AccountRole }
export type AdminStudio = Wire<Schemas['AdminStudioDto']>
export type AdminStudioDraft = Schemas['AdminStudioDraftDto']
export type AdminAccountUpdate = Omit<Schemas['AdminAccountUpdateDto'], 'role'> & {
  role: AccountRole
}
/** `studioId` XOR `studioName` (the backend answers 400 otherwise). */
export type AdminAccountCreate = Omit<Schemas['AdminAccountCreateDto'], 'role'> & {
  role?: AccountRole
}
export type AdminAccountCreated = Omit<Wire<Schemas['AdminAccountCreatedDto']>, 'account'> & {
  account: AdminAccount
}
/** `POST /api/admin/accounts/{id}/reset-password` → 200. Shown once, never stored. */
export type TemporaryPassword = Wire<Schemas['TemporaryPasswordDto']>
export type AdminStatusFilter = 'active' | 'inactive' | 'all'

// ---- Errors ----

/** Uniform error payload (`com.pirris.resource.error.ApiError`). */
export interface ApiError {
  status: number
  error: string
  message: string
  details: string[]
  timestamp: LocalDateTime
  /** Machine-readable business error (e.g. `EMAIL_TAKEN`); absent for plain errors. */
  code?: string
}

// ---- Notifications & web push ----
/** `GET/PUT /api/notifications/preferences`. */
export interface NotificationPreferences {
  lessonStart: { enabled: boolean; minutesBefore: number }
  /** `includeAmount`: the summary body carries the expected income (decided server-side). */
  dailySummary: { enabled: boolean; minutesBefore: number; time?: string; includeAmount: boolean }
}
/** `GET /api/push/vapid-public-key`; `testEnabled`: `POST /api/push/test` answers (not 404). */
export type VapidPublicKey = Wire<Schemas['VapidKeyDto']>
/** `POST /api/push/subscriptions`. */
export interface PushSubscriptionDraft {
  endpoint: string
  keys: { p256dh: string; auth: string }
  userAgent: string
}
/** Notification payload contract (lesson-start titles include client surnames). */
export interface PushPayload {
  type: string
  title: string
  body: string
  url: string
  tag: string
}
// ---- Overview ----
export type UnpaidByClient = Wire<Schemas['UnpaidByClient'], 'clientName'>
export type TaxBreakdown = Wire<Schemas['TaxBreakdown']>
export type PersonalPeriod = Wire<Schemas['PersonalPeriod']>
export type ClientRanking = Wire<Schemas['ClientRanking']>
export type ConversionParams = Wire<Schemas['ConversionParams']>
export type ConversionRow = Wire<Schemas['ConversionRow']>
/**
 * `GET /api/overview?reference=<today>&anchor=<day of the selected month>`; `anchor` defaults to
 * `reference`. Income, expenses, net profit, personal balance and best clients refer to the
 * week/month/year containing `period.anchor`, except annual net and its monthly average, which
 * use the selected year through `reference`; forecast starts on `reference`, unpaid covers all time.
 */
export interface Overview {
  period: Wire<Schemas['Period']>
  income: Wire<Schemas['IncomeCounters']>
  expenses: Wire<Schemas['ExpenseCounters']>
  /** `monthBreakEven`: first day the month's net covers its expenses (`null`: not reached / no expenses). */
  netProfit: { month: TaxBreakdown; year: TaxBreakdown; monthBreakEven: LocalDate | null }
  personal: { month: PersonalPeriod; year: PersonalPeriod }
  bestClients: { month: ClientRanking[]; year: ClientRanking[] }
  unpaidByClient: UnpaidByClient[]
  netMonthlyAverageCents: number | null
  conversions: { params: ConversionParams; rows: ConversionRow[] }
}
// ---- Payments ----
/** `GET /api/payments/clients/{id}/unpaid`. */
export type UnpaidLesson = Wire<Schemas['UnpaidLessonDto']>
/** `POST /api/payments/clients/{id}/settle` answer. */
export type ClientBalance = Wire<Schemas['ClientBalanceDto']>
