/**
 * In-memory mock database, persisted to sessionStorage so a reload keeps the demo state
 * (a new tab/session starts from the seed again).
 */
import type {
  ClientDetail,
  CourseDetail,
  CourseParticipant,
  Expense,
  HistoryEntry,
  LessonPackage,
  NotificationPreferences,
  PushSubscriptionDraft,
  SessionDetail,
  SessionParticipant,
  TrainingService,
  Unavailability,
} from '@/api/types'
import { createSeed } from './seed'

/** v2: agenda, packages and courses; client balance/history derived (`derive.ts`). */
export const MOCK_DB_STORAGE_KEY = 'gestionale.mockdb.v2'

/**
 * A client as stored: `balanceCents` and `history` are derived by the clients handler from
 * `legacyHistory` (the phase-1 static entries) plus sessions and packages.
 */
export type MockClient = Omit<ClientDetail, 'balanceCents' | 'history'> & {
  createdAt: string
  updatedAt: string
  legacyHistory: HistoryEntry[]
}

/**
 * Internal flag of seed records already represented by a `legacyHistory` entry: they derive
 * no history (no double counting). Stripped from every response.
 */
interface LegacyFlag {
  inLegacyHistory?: boolean
}

/** A package without the derived counters. */
export type MockPackage = Omit<LessonPackage, 'usedCredits' | 'remainingCredits'> & LegacyFlag

/** A session without its participants (stored in `participants`). */
export type MockSession = Omit<SessionDetail, 'participants'> & LegacyFlag

export type MockParticipant = SessionParticipant

export type MockUnavailability = Unavailability

/** A course template without its enrollments (stored in `courseParticipants`). */
export type MockCourse = Omit<CourseDetail, 'participants'>

/** An enrollment, active or not (unenroll is soft). */
export type MockCourseParticipant = CourseParticipant

export interface MockDb {
  clients: MockClient[]
  services: TrainingService[]
  expenses: Expense[]
  packages: MockPackage[]
  sessions: MockSession[]
  participants: MockParticipant[]
  unavailabilities: MockUnavailability[]
  courses: MockCourse[]
  courseParticipants: MockCourseParticipant[]
  notificationPreferences: NotificationPreferences
  pushSubscriptions: (PushSubscriptionDraft & { createdAt: string })[]
  /** Password of the demo account (any password works at login; change-password checks this). */
  password: string | null
}

let db: MockDb | null = null

function storage(): Storage | null {
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage
  } catch {
    return null
  }
}

function load(): MockDb | null {
  const raw = storage()?.getItem(MOCK_DB_STORAGE_KEY)
  if (!raw) return null
  try {
    return JSON.parse(raw) as MockDb
  } catch {
    return null
  }
}

/** The current mock database (loaded from sessionStorage or seeded on first use). */
export function getDb(): MockDb {
  db ??= load() ?? createSeed()
  return db
}

/** Persists the current state; call after every mutation. */
export function saveDb(): void {
  if (!db) return
  try {
    storage()?.setItem(MOCK_DB_STORAGE_KEY, JSON.stringify(db))
  } catch {
    // quota exceeded (large attachments): keep the in-memory state only
  }
}

/** Mutates the database and persists it. */
export function mutateDb<T>(change: (state: MockDb) => T): T {
  const result = change(getDb())
  saveDb()
  return result
}

/**
 * Like {@link mutateDb}, but all-or-nothing like a backend `@Transactional` method: when
 * `change` throws (a business rule failed half way), the state is restored and the error
 * rethrown.
 */
export function transactDb<T>(change: (state: MockDb) => T): T {
  const state = getDb()
  const snapshot = JSON.stringify(state)
  try {
    const result = change(state)
    saveDb()
    return result
  } catch (error) {
    Object.assign(state, JSON.parse(snapshot) as MockDb)
    throw error
  }
}

/** Back to the seed (tests, "reset demo"). */
export function resetMockDb(now: Date = new Date()): MockDb {
  db = createSeed(now)
  saveDb()
  return db
}
