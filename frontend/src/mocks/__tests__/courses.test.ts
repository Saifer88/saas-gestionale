import { createSession, listSessions } from '@/api/agenda'
import {
  createCourse,
  deactivateCourse,
  enrollClient,
  generateOccurrences,
  getCourse,
  listCourses,
  restoreCourse,
  unenrollClient,
  updateCourse,
} from '@/api/courses'
import { ApiRequestError } from '@/api/http'
import { purchasePackage } from '@/api/packages'
import type { CourseDetail, CourseDraft } from '@/api/types'
import { addDays, formatLocalDateTime, startOfWeekMonday, toLocalDate } from '@/lib/dates'
import { getDb } from '@/mocks/db'
import { seedIds } from '@/mocks/seed'
import { signIn } from '@/test/utils'

const { clients, courseParticipants, courses, packages, services } = seedIds

function courseDraft(overrides: Partial<CourseDraft> = {}): CourseDraft {
  return {
    name: 'Pilates del venerdì',
    weekday: 5,
    startTime: '10:00:00',
    durationMinutes: 60,
    maxCapacity: 2,
    location: '',
    serviceId: services.pilates,
    notes: '',
    ...overrides,
  }
}

function draftOf(course: CourseDetail, overrides: Partial<CourseDraft> = {}): CourseDraft {
  return {
    name: course.name,
    weekday: course.weekday,
    startTime: course.startTime,
    durationMinutes: course.durationMinutes,
    maxCapacity: course.maxCapacity,
    location: course.location,
    serviceId: course.serviceId,
    notes: course.notes,
    ...overrides,
  }
}

async function failure(promise: Promise<unknown>): Promise<ApiRequestError> {
  const error = await promise.catch((e: unknown) => e)
  expect(error).toBeInstanceOf(ApiRequestError)
  return error as ApiRequestError
}

const today = () => toLocalDate(new Date())
const thisMonday = () => startOfWeekMonday(new Date())

/** Future PLANNED occurrences of a course (start after now). */
function futureOccurrences(courseId: string) {
  const now = formatLocalDateTime(new Date())
  return getDb().sessions.filter(
    (s) => s.courseId === courseId && s.status === 'PLANNED' && s.startDate > now,
  )
}

const participantsOf = (sessionId: string) =>
  getDb()
    .participants.filter((p) => p.sessionId === sessionId)
    .map((p) => p.clientId)

beforeEach(() => {
  signIn()
})

describe('course handlers', () => {
  it('lists active courses by weekday, inactive ones on request', async () => {
    expect((await listCourses()).map((c) => c.id)).toEqual([courses.pilates])
    expect((await listCourses(true)).map((c) => [c.name, c.weekday, c.active])).toEqual([
      ['Pilates di gruppo', 2, true],
      ['Postura in gruppo', 4, false],
    ])
  })

  it('returns the template with its active enrollments only', async () => {
    const pilates = await getCourse(courses.pilates)
    expect(pilates).toMatchObject({ startTime: '19:00:00', maxCapacity: 8 })
    expect(pilates.participants.map((p) => p.clientId)).toEqual([clients.giulia, clients.matteo])
    expect((await getCourse(courses.postura)).participants).toEqual([])
  })

  it('creates and updates a course with the capacity and service rules', async () => {
    const created = await createCourse(courseDraft({ startTime: '10:00' }))
    expect(created).toMatchObject({ active: true, startTime: '10:00:00', participants: [] })
    const invalid = await failure(createCourse(courseDraft({ name: ' ', weekday: 8 })))
    expect(invalid.details).toEqual([
      'create.draft.name: must not be blank',
      'create.draft.weekday: must be less than or equal to 7',
    ])

    const pilates = await getCourse(courses.pilates)
    const capacity = await failure(updateCourse(pilates.id, draftOf(pilates, { maxCapacity: 1 })))
    expect(capacity.status).toBe(400)
    expect(capacity.message).toBe('La capienza è inferiore agli iscritti attivi.')
    const service = await failure(
      updateCourse(pilates.id, draftOf(pilates, { serviceId: services.personal })),
    )
    expect(service.message).toBe('Il pacchetto non è valido per il servizio della sessione.')
    const renamed = await updateCourse(pilates.id, draftOf(pilates, { name: 'Pilates serale' }))
    expect(renamed.name).toBe('Pilates serale')
  })

  it('applies the enrollment rules', async () => {
    const pilates = courses.pilates
    const foreign = await failure(
      enrollClient(pilates, { clientId: clients.sofia, packageId: packages.giulia }),
    )
    expect(foreign.message).toBe('Il pacchetto non appartiene al cliente.')
    const otherService = await failure(
      enrollClient(pilates, { clientId: clients.martina, packageId: packages.martina }),
    )
    expect(otherService.message).toBe('Il pacchetto non è valido per il servizio della sessione.')
    const twice = await failure(
      enrollClient(pilates, { clientId: clients.giulia, packageId: packages.giulia }),
    )
    expect(twice.status).toBe(409)
    expect(twice.message).toBe('Il cliente è già iscritto al corso.')

    const small = await createCourse(courseDraft({ maxCapacity: 1 }))
    await enrollClient(small.id, { clientId: clients.sofia, packageId: packages.sofia })
    const full = await failure(
      enrollClient(small.id, { clientId: clients.giulia, packageId: packages.giulia }),
    )
    expect(full.message).toBe('Corso al completo.')

    const noService = await createCourse(courseDraft({ serviceId: null }))
    const rejected = await failure(
      enrollClient(noService.id, { clientId: clients.sofia, packageId: packages.sofia }),
    )
    expect(rejected.message).toBe('Il pacchetto non è valido per il servizio della sessione.')
  })

  it('propagates an enrollment to the future PLANNED occurrences and removes it on unenroll (GAP)', async () => {
    const future = futureOccurrences(courses.pilates)
    expect(future.length).toBeGreaterThan(0)
    const enrollment = await enrollClient(courses.pilates, {
      clientId: clients.sofia,
      packageId: packages.sofia,
    })
    for (const session of future) expect(participantsOf(session.id)).toContain(clients.sofia)
    const past = getDb().sessions.filter(
      (s) => s.courseId === courses.pilates && s.status === 'COMPLETED',
    )
    for (const session of past) expect(participantsOf(session.id)).not.toContain(clients.sofia)

    await unenrollClient(courses.pilates, enrollment.id)
    for (const session of future) expect(participantsOf(session.id)).not.toContain(clients.sofia)
    expect((await getCourse(courses.pilates)).participants.map((p) => p.clientId)).not.toContain(
      clients.sofia,
    )
  })

  it('reactivates a previous enrollment instead of creating a new one', async () => {
    await unenrollClient(courses.pilates, courseParticipants.matteo)
    const again = await enrollClient(courses.pilates, {
      clientId: clients.matteo,
      packageId: packages.matteo,
    })
    expect(again.id).toBe(courseParticipants.matteo)
    expect(again.active).toBe(true)
  })

  it('generates occurrences with the skip reasons', async () => {
    const friday = await createCourse(courseDraft())
    const from = toLocalDate(addDays(thisMonday(), 14))
    const to = toLocalDate(addDays(thisMonday(), 27))
    // Friday of next week is "Ferie"; block the one after with a PLANNED session.
    await createSession({
      startDate: `${toLocalDate(addDays(thisMonday(), 18))}T10:30:00`,
      durationMinutes: 30,
      serviceId: null,
      courseId: null,
      notes: '',
      status: 'PLANNED',
      invoiceDate: null,
      participants: [],
    })
    const first = await generateOccurrences(friday.id, {
      from: toLocalDate(addDays(thisMonday(), 7)),
      to,
    })
    expect(first.skipped).toEqual([
      { startDate: `${toLocalDate(addDays(thisMonday(), 11))}T10:00:00`, reason: 'UNAVAILABLE' },
      { startDate: `${toLocalDate(addDays(thisMonday(), 18))}T10:00:00`, reason: 'OVERLAP' },
    ])
    expect(first.created.map((c) => c.startDate)).toEqual([
      `${toLocalDate(addDays(thisMonday(), 25))}T10:00:00`,
    ])
    const again = await generateOccurrences(friday.id, { from, to })
    expect(again.created).toEqual([])
    expect(again.skipped.map((s) => s.reason)).toEqual(['OVERLAP', 'ALREADY_EXISTS'])
  })

  it('skips enrollments whose package is expired at the occurrence (GAP)', async () => {
    // Matteo's 1-month pass ends in about 10 days, Giulia's 3-month one in about 7 weeks.
    const result = await generateOccurrences(courses.pilates, {
      from: toLocalDate(addDays(thisMonday(), 35)),
      to: toLocalDate(addDays(thisMonday(), 41)),
    })
    expect(result.created).toHaveLength(1)
    const created = result.created[0]?.sessionId ?? ''
    expect(participantsOf(created)).toEqual([clients.giulia])
  })

  it('checks the generation range and the course state', async () => {
    const tooLong = await failure(
      generateOccurrences(courses.pilates, {
        from: today(),
        to: toLocalDate(addDays(new Date(), 26 * 7 + 1)),
      }),
    )
    expect(tooLong.message).toBe('Intervallo massimo 26 settimane.')
    const backwards = await failure(
      generateOccurrences(courses.pilates, {
        from: today(),
        to: toLocalDate(addDays(new Date(), -1)),
      }),
    )
    expect(backwards.message).toBe("La fine deve essere successiva all'inizio.")
    const inactive = await failure(
      generateOccurrences(courses.postura, { from: today(), to: today() }),
    )
    expect(inactive.message).toBe('Il corso non è attivo.')
  })

  it('deactivation cancels the future PLANNED occurrences; restore reactivates', async () => {
    expect(futureOccurrences(courses.pilates).length).toBeGreaterThan(0)
    await deactivateCourse(courses.pilates)
    expect(futureOccurrences(courses.pilates)).toEqual([])
    const cancelled = await listSessions({ courseId: courses.pilates, status: 'CANCELLED' })
    expect(cancelled.length).toBeGreaterThan(0)
    expect((await getCourse(courses.pilates)).active).toBe(false)
    await restoreCourse(courses.pilates)
    expect((await getCourse(courses.pilates)).active).toBe(true)
  })

  it('enrolls with a newly bought package of the course service', async () => {
    const pass = await purchasePackage({
      clientId: clients.beatrice,
      serviceId: services.pilates,
      purchasedOn: formatLocalDateTime(new Date()),
      priceCents: 9000,
      expiresOn: formatLocalDateTime(new Date(Date.now() + 90 * 24 * 3600 * 1000)),
      notes: '',
      paymentMethod: 'CASH',
      invoiceDate: null,
      black: true,
      kind: 'TIME',
    })
    const enrollment = await enrollClient(courses.pilates, {
      clientId: clients.beatrice,
      packageId: pass.id,
    })
    expect(enrollment).toMatchObject({ active: true, packageId: pass.id, notes: '' })
  })
})
