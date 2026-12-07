import {
  completeSession,
  createSession,
  createUnavailability,
  deleteSession,
  getCalendar,
  getFreeSlots,
  getSession,
  listSessions,
  rescheduleSession,
  updateSession,
} from '@/api/agenda'
import { getClient } from '@/api/clients'
import { ApiRequestError } from '@/api/http'
import { getPackage } from '@/api/packages'
import type { SessionDetail, SessionDraft, SessionParticipantDraft } from '@/api/types'
import { addDays, combineDateTime, toLocalDate } from '@/lib/dates'
import { getDb } from '@/mocks/db'
import { findConflict, wall } from '@/mocks/derive'
import { createSeed, seedIds } from '@/mocks/seed'
import { signIn } from '@/test/utils'

const { clients, packages, services, sessions, unavailabilities } = seedIds

/** `HH:mm` on today + `days`. */
function at(days: number, time: string): string {
  return combineDateTime(addDays(new Date(), days), time) ?? ''
}

function participant(overrides: Partial<SessionParticipantDraft> = {}): SessionParticipantDraft {
  return {
    clientId: clients.lorenzo,
    priceCents: 5000,
    packageId: null,
    paymentMethod: 'CASH',
    paid: false,
    black: true,
    ...overrides,
  }
}

function draft(overrides: Partial<SessionDraft> = {}): SessionDraft {
  return {
    startDate: at(20, '08:00'),
    durationMinutes: 60,
    serviceId: services.personal,
    courseId: null,
    notes: '',
    status: 'PLANNED',
    invoiceDate: null,
    participants: [participant()],
    ...overrides,
  }
}

/** The full draft of an existing session (the UI always sends every field). */
function draftOf(session: SessionDetail, overrides: Partial<SessionDraft> = {}): SessionDraft {
  return {
    startDate: session.startDate,
    durationMinutes: session.durationMinutes,
    serviceId: session.serviceId,
    courseId: session.courseId,
    notes: session.notes,
    status: session.status,
    invoiceDate: session.invoiceDate,
    participants: session.participants.map((p) => ({
      clientId: p.clientId,
      priceCents: p.priceCents,
      packageId: p.packageId,
      paymentMethod: p.paymentMethod,
      paid: p.paid,
      black: p.black,
    })),
    ...overrides,
  }
}

async function failure(promise: Promise<unknown>): Promise<ApiRequestError> {
  const error = await promise.catch((e: unknown) => e)
  expect(error).toBeInstanceOf(ApiRequestError)
  return error as ApiRequestError
}

beforeEach(() => {
  signIn()
})

describe('seed', () => {
  it.each([0, 1, 2, 3, 4, 5, 6])(
    'has no PLANNED session on an occupied slot (now + %i days)',
    (offset) => {
      const now = addDays(new Date(2025, 2, 10, 13, 15), offset)
      const db = createSeed(now)
      const clashes = db.sessions
        .filter((s) => s.status === 'PLANNED')
        .filter((s) => findConflict(db, s.startDate, s.durationMinutes, s.id) !== null)
        .map((s) => s.id)
      expect(clashes).toEqual([])
    },
  )
})

describe('calendar', () => {
  it('returns the day sessions by start, without cancelled ones, with GAP participants', async () => {
    const slots = await getCalendar('DAY', toLocalDate(new Date()))
    // Course occurrences (Tuesday/Thursday) aside.
    const sessionSlots = slots.filter((slot) => slot.type === 'SESSION' && slot.courseId === null)
    expect(sessionSlots.map((slot) => slot.id)).toEqual([
      sessions.martinaToday,
      sessions.lorenzoProvisional,
      sessions.andreaExhausted,
      sessions.groupToday,
    ])
    const group = sessionSlots[3]
    expect(group?.clientIds).toHaveLength(3)
    expect(group?.participants?.map((p) => p.packageId)).toEqual([
      packages.giulia,
      packages.matteo,
      null,
    ])
    expect(group?.end).toBe(group?.start.replace(/T17:00/, 'T17:50'))
    const tomorrow = await getCalendar('DAY', toLocalDate(addDays(new Date(), 1)))
    expect(tomorrow.some((slot) => slot.id === sessions.beatriceCancelled)).toBe(false)
  })

  it('includes the unavailability overlapping the week (Mon–Sun) and sorts by start', async () => {
    const week = await getCalendar('WEEK', toLocalDate(new Date()))
    const medical = week.find((slot) => slot.id === unavailabilities.medical)
    expect(medical).toMatchObject({
      type: 'UNAVAILABILITY',
      reason: 'Visita medica',
      allDay: false,
      status: null,
      clientIds: [],
    })
    const starts = week.map((slot) => wall(slot.start))
    expect(starts).toEqual([...starts].sort((a, b) => a - b))
    const nextWeek = await getCalendar('WEEK', toLocalDate(addDays(new Date(), 7)))
    expect(nextWeek.find((slot) => slot.id === unavailabilities.holidays)).toMatchObject({
      allDay: true,
      reason: 'Ferie',
    })
  })

  it('lists free slots in 30-minute steps around PLANNED sessions only', async () => {
    const slots = await getFreeSlots(toLocalDate(new Date()), 60)
    const starts = slots.map((slot) => slot.start.slice(11, 16))
    expect(starts).not.toContain('09:00')
    expect(starts).not.toContain('08:30')
    expect(starts).toContain('08:00')
    // The provisional 11:00 lesson does not block.
    expect(starts).toContain('11:00')
    expect(starts.at(-1)).toBe('20:00')
  })
})

describe('sessions', () => {
  it.each(['STRIPE', 'PAYPAL'] as const)('round-trips a %s payment', async (paymentMethod) => {
    const session = await createSession(draft({ participants: [participant({ paymentMethod })] }))
    expect((await getSession(session.id)).participants[0]?.paymentMethod).toBe(paymentMethod)
  })

  it('creates a session (201) and answers 404 for unknown ids', async () => {
    const created = await createSession(draft())
    expect(created).toMatchObject({ status: 'PLANNED', serviceId: services.personal })
    expect(created.participants[0]).toMatchObject({ clientId: clients.lorenzo, priceCents: 5000 })
    expect(await getSession(created.id)).toEqual(created)
    const error = await failure(getSession('00000000-0000-4000-8000-000000000000'))
    expect(error.status).toBe(404)
    expect(error.message).toBe('TrainingSession not found: 00000000-0000-4000-8000-000000000000')
  })

  it('validates the draft like Bean Validation', async () => {
    const error = await failure(
      createSession({
        ...draft({ durationMinutes: 0 }),
        participants: [participant({ priceCents: -1 })],
      }),
    )
    expect(error.status).toBe(400)
    expect(error.details).toEqual([
      'createSession.draft.durationMinutes: must be greater than 0',
      'createSession.draft.participants[0].priceCents: must be greater than or equal to 0',
    ])
  })

  it('consumes package credits only on completion, not on booking', async () => {
    expect(await getPackage(packages.martina)).toMatchObject({
      usedCredits: 4,
      remainingCredits: 6,
    })
    await createSession(
      draft({
        participants: [
          participant({ clientId: clients.martina, packageId: packages.martina, priceCents: 0 }),
        ],
      }),
    )
    expect((await getPackage(packages.martina)).usedCredits).toBe(4)
    const completed = await completeSession(sessions.martinaToday)
    expect(completed.status).toBe('COMPLETED')
    expect(await getPackage(packages.martina)).toMatchObject({
      usedCredits: 5,
      remainingCredits: 5,
    })
    // Completing with a package generates no charge.
    expect((await getClient(clients.martina)).balanceCents).toBe(10000)
  })

  it('rejects a package of another service, or any package on a session without service', async () => {
    const withPackage = [
      participant({ clientId: clients.martina, packageId: packages.martina, priceCents: 0 }),
    ]
    const mismatch = await failure(
      createSession(draft({ serviceId: services.pilates, participants: withPackage })),
    )
    expect(mismatch.status).toBe(400)
    expect(mismatch.message).toBe('Il pacchetto non è valido per il servizio della sessione.')
    const noService = await failure(
      createSession(draft({ serviceId: null, participants: withPackage })),
    )
    expect(noService.message).toBe('Il pacchetto non è valido per il servizio della sessione.')
    // Nothing was persisted (transactional).
    const day = toLocalDate(addDays(new Date(), 20))
    const stored = await listSessions({ from: day, to: day })
    expect(stored.filter((s) => s.courseId === null)).toEqual([])
  })

  it('rejects expired packages and packages of another client', async () => {
    const expired = await failure(
      createSession(
        draft({
          serviceId: services.postural,
          participants: [participant({ clientId: clients.niccolo, packageId: packages.niccolo })],
        }),
      ),
    )
    expect(expired.status).toBe(400)
    expect(expired.message).toBe('Il pacchetto è scaduto.')
    const foreign = await failure(
      createSession(draft({ participants: [participant({ packageId: packages.martina })] })),
    )
    expect(foreign.message).toBe('Il pacchetto non appartiene al cliente.')
  })

  it('keeps packages of archived services usable', async () => {
    const created = await createSession(
      draft({
        serviceId: services.postural,
        participants: [participant({ clientId: clients.federica, packageId: packages.federica })],
      }),
    )
    expect(created.participants[0]?.packageId).toBe(packages.federica)
  })

  it('answers 409 for a PLANNED overlap, while PROVISIONAL always saves', async () => {
    const overlap = await failure(createSession(draft({ startDate: at(0, '09:30') })))
    expect(overlap.status).toBe(409)
    expect(overlap.message).toBe("Sovrapposizione con un'altra sessione pianificata.")
    const provisional = await createSession(
      draft({ startDate: at(0, '09:30'), status: 'PROVISIONAL' }),
    )
    expect(provisional.status).toBe('PROVISIONAL')
    // Back-to-back is fine (half-open intervals).
    await expect(createSession(draft({ startDate: at(0, '10:00') }))).resolves.toMatchObject({
      status: 'PLANNED',
    })
    const medical = getDb().unavailabilities.find((u) => u.id === unavailabilities.medical)
    const unavailable = await failure(
      createSession(draft({ startDate: medical?.startDate ?? '', durationMinutes: 30 })),
    )
    expect(unavailable.status).toBe(409)
    expect(unavailable.message).toBe('Il trainer non è disponibile in questo orario.')
  })

  it('enforces the status transition table', async () => {
    const past = (await listSessions({ packageId: packages.martina, status: 'COMPLETED' }))[0]
    expect(past).toBeDefined()
    const session = past!
    const forbidden = await failure(
      updateSession(session.id, draftOf(session, { status: 'CANCELLED' })),
    )
    expect(forbidden.status).toBe(400)
    expect(forbidden.message).toBe('Transizione di stato non consentita: COMPLETED → CANCELLED.')
    const reopened = await updateSession(session.id, draftOf(session, { status: 'PLANNED' }))
    expect(reopened.status).toBe('PLANNED')
    expect((await getPackage(packages.martina)).usedCredits).toBe(3)
    const cancelled = await getSession(sessions.beatriceCancelled)
    const complete = await failure(completeSession(cancelled.id))
    expect(complete.message).toBe('Transizione di stato non consentita: CANCELLED → COMPLETED.')
  })

  it('blocks the completion of an exhausted package, naming the client', async () => {
    const error = await failure(completeSession(sessions.andreaExhausted))
    expect(error.status).toBe(400)
    expect(error.message).toBe(
      `Il pacchetto del partecipante ${clients.andrea} non ha crediti residui.`,
    )
    expect((await getSession(sessions.andreaExhausted)).status).toBe('PLANNED')
  })

  it('sets only direct payments and preserves them when paid is omitted', async () => {
    const session = await createSession(
      draft({
        participants: [
          participant(),
          participant({ clientId: clients.martina, packageId: packages.martina, priceCents: 0 }),
        ],
      }),
    )
    const paid = await completeSession(session.id, true)
    expect(paid.participants).toEqual(
      session.participants.map((p) => (p.packageId === null ? { ...p, paid: true } : p)),
    )
    expect(await completeSession(session.id)).toEqual(paid)
    expect((await completeSession(session.id, false)).participants).toEqual(session.participants)
  })

  it('completing a single lesson adds a "lesson" entry and raises the balance', async () => {
    const before = await getClient(clients.lorenzo)
    expect(before.balanceCents).toBe(-2000)
    await completeSession(sessions.lorenzoProvisional)
    const after = await getClient(clients.lorenzo)
    expect(after.balanceCents).toBe(3000)
    expect(after.history[0]).toMatchObject({
      type: 'lesson',
      description: 'Lezione',
      amountCents: 5000,
    })
    expect(after.history).toHaveLength(before.history.length + 1)
  })

  it('reschedules PLANNED/PROVISIONAL sessions only, and checks the new slot', async () => {
    const moved = await rescheduleSession(sessions.lorenzoProvisional, {
      startDate: at(0, '09:00'),
      durationMinutes: 45,
    })
    expect(moved).toMatchObject({ startDate: at(0, '09:00'), durationMinutes: 45 })
    const busy = await failure(
      rescheduleSession(sessions.chiaraPlanned, { startDate: at(0, '09:15') }),
    )
    expect(busy.status).toBe(409)
    const done = await failure(
      rescheduleSession(sessions.sofiaCompleted, { startDate: at(20, '09:00') }),
    )
    expect(done.message).toBe('Solo una sessione pianificata o provvisoria può essere spostata.')
  })

  it('stores the preference snapshot of the first participant after a create', async () => {
    await createSession(
      draft({
        startDate: at(20, '07:30'),
        durationMinutes: 45,
        participants: [participant({ clientId: clients.sofia, priceCents: 4000 })],
      }),
    )
    expect(await getClient(clients.sofia)).toMatchObject({
      lastAppointmentServiceId: services.personal,
      preferredPackageId: null,
      preferredTime: '07:30:00',
      preferredDurationMinutes: 45,
      preferredPriceCents: 4000,
    })
  })

  it('deletes a session with its participants', async () => {
    await deleteSession(sessions.chiaraPlanned)
    expect((await failure(getSession(sessions.chiaraPlanned))).status).toBe(404)
    expect(getDb().participants.some((p) => p.sessionId === sessions.chiaraPlanned)).toBe(false)
  })
})

describe('session list (GAP)', () => {
  it('filters by client, package, status and inclusive days, newest first', async () => {
    const martina = await listSessions({ clientId: clients.martina })
    const starts = martina.map((s) => wall(s.startDate))
    expect(starts).toEqual([...starts].sort((a, b) => b - a))
    expect(martina.length).toBe(8)
    const uses = await listSessions({ packageId: packages.martina, status: 'COMPLETED' })
    expect(uses).toHaveLength(4)
    const today = toLocalDate(new Date())
    const ofToday = await listSessions({ from: today, to: today })
    expect(ofToday.map((s) => s.id)).toContain(sessions.groupToday)
    expect(ofToday.every((s) => s.startDate.startsWith(today))).toBe(true)
  })
})

describe('unavailability', () => {
  it('rejects an end before the start and shows all-day blocks in the calendar', async () => {
    const day = toLocalDate(addDays(new Date(), 21))
    const wrong = await failure(
      createUnavailability({
        startDate: `${day}T12:00:00`,
        endDate: `${day}T11:00:00`,
        reason: '',
        allDay: false,
        notes: '',
      }),
    )
    expect(wrong.status).toBe(400)
    expect(wrong.message).toBe("La fine deve essere successiva all'inizio.")
    const block = await createUnavailability({
      startDate: `${day}T00:00:00`,
      endDate: `${toLocalDate(addDays(new Date(), 22))}T00:00:00`,
      reason: 'Corso di formazione',
      allDay: true,
      notes: '',
    })
    const calendar = await getCalendar('DAY', day)
    expect(calendar.find((slot) => slot.id === block.id)).toMatchObject({ allDay: true })
    const blocked = await failure(createSession(draft({ startDate: `${day}T08:00:00` })))
    expect(blocked.status).toBe(409)
  })
})
