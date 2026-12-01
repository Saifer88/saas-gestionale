import type { CourseDetail } from '@/api/types'
import {
  courseToValues,
  defaultGenerationRange,
  initialCourseValues,
  sameValues,
  toCourseDraftDto,
  validateCourse,
  validateGeneration,
  type CourseFormValues,
} from '../draft'
import { courseSchedule, skipReasonLabel, weekdayLabel } from '../format'

const SERVICE = '5e700000-0000-4000-8000-000000000002'

function values(overrides: Partial<CourseFormValues> = {}): CourseFormValues {
  return { ...initialCourseValues(), name: 'Pilates di gruppo', serviceId: SERVICE, ...overrides }
}

const stored: CourseDetail = {
  id: 'c0c00000-0000-4000-8000-000000000001',
  name: 'Pilates di gruppo',
  weekday: 2,
  startTime: '19:00:00',
  durationMinutes: 60,
  maxCapacity: 8,
  location: 'Sala grande',
  serviceId: SERVICE,
  active: true,
  notes: 'Portare il tappetino.',
  participants: [],
}

describe('course form', () => {
  it('starts on Monday 09:00 for 60 minutes with 10 places and no service (Swift defaults)', () => {
    expect(initialCourseValues()).toEqual({
      name: '',
      weekday: 1,
      startTime: '09:00',
      durationMinutes: 60,
      maxCapacity: 10,
      serviceId: null,
      location: '',
      notes: '',
    })
  })

  it('requires a name and a service with the plan messages', () => {
    expect(validateCourse(values({ name: '  ', serviceId: null }))).toEqual({
      name: 'Inserisci il nome del corso.',
      serviceId: 'Seleziona un servizio.',
    })
    expect(validateCourse(values())).toEqual({})
  })

  it('rejects a capacity below the active enrollments (backend message) and out of 1–100', () => {
    expect(validateCourse(values({ maxCapacity: 2 }), { enrolled: 3 }).maxCapacity).toBe(
      'La capienza è inferiore agli iscritti attivi.',
    )
    expect(validateCourse(values({ maxCapacity: 3 }), { enrolled: 3 })).toEqual({})
    expect(validateCourse(values({ maxCapacity: 101 })).maxCapacity).toBe(
      'I posti devono essere compresi tra 1 e 100.',
    )
  })

  it('rejects a malformed start time', () => {
    expect(validateCourse(values({ startTime: '' })).startTime).toBe('Inserisci un orario valido.')
  })

  it('sends every field with startTime HH:mm:00 and trimmed texts', () => {
    expect(
      toCourseDraftDto(
        values({
          name: '  Pilates serale ',
          weekday: 5,
          startTime: '07:05',
          durationMinutes: 45,
          maxCapacity: 6,
          location: ' Sala piccola ',
          notes: ' ',
        }),
      ),
    ).toEqual({
      name: 'Pilates serale',
      weekday: 5,
      startTime: '07:05:00',
      durationMinutes: 45,
      maxCapacity: 6,
      location: 'Sala piccola',
      serviceId: SERVICE,
      notes: '',
    })
  })

  it('reads a stored course back (HH:mm) and detects changes', () => {
    const read = courseToValues(stored)
    expect(read.startTime).toBe('19:00')
    expect(read.weekday).toBe(2)
    expect(sameValues(read, courseToValues(stored))).toBe(true)
    expect(sameValues(read, { ...read, location: 'Altrove' })).toBe(false)
  })
})

describe('course labels', () => {
  it('formats the schedule line and the weekdays (1 = Monday … 7 = Sunday)', () => {
    expect(courseSchedule(stored)).toBe('Martedì · 19:00 · 60 min')
    expect(weekdayLabel(1)).toBe('Lunedì')
    expect(weekdayLabel(7)).toBe('Domenica')
    expect(weekdayLabel(0)).toBe('—')
  })

  it('names the skipped occurrence reasons', () => {
    expect(skipReasonLabel('ALREADY_EXISTS')).toBe('Già presente')
    expect(skipReasonLabel('OVERLAP')).toBe('Sovrapposizione')
    expect(skipReasonLabel('UNAVAILABLE')).toBe('Non disponibile')
  })
})

describe('occurrence generation range', () => {
  it('defaults to today → 4 weeks later', () => {
    expect(defaultGenerationRange(new Date(2025, 2, 12, 18, 0))).toEqual({
      from: '2025-03-12',
      to: '2025-04-09',
    })
  })

  it('allows up to 26 weeks and rejects longer, reversed or malformed ranges', () => {
    expect(validateGeneration({ from: '2025-03-12', to: '2025-09-10' })).toEqual({})
    expect(validateGeneration({ from: '2025-03-12', to: '2025-09-11' }).to).toBe(
      'Intervallo massimo 26 settimane.',
    )
    expect(validateGeneration({ from: '2025-03-12', to: '2025-03-11' }).to).toBe(
      "La fine deve essere successiva all'inizio.",
    )
    expect(validateGeneration({ from: '', to: '2025-03-11' }).from).toBe(
      'Inserisci una data valida.',
    )
  })
})
