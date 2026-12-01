/**
 * Course editor and occurrence generation: form values, validation and DTOs. Port of Swift
 * `CourseEditor` (paola_gestionale/Sources/PaolaApp/BusinessViews/CourseEditor.swift) adapted
 * to the backend `CourseDraftDto`: one weekday per course, a required service, capacity and
 * location; enrollments are managed in the detail, not in the editor.
 */
import i18n from 'i18next'
import type { CourseDetail, CourseDraft, OccurrenceGenerationDraft, Uuid } from '@/api/types'
import { addDays, parseLocalDate, parseTime, toLocalDate, todayLocalDate } from '@/lib/dates'
import { courseTime, isWeekday, type Weekday } from './format'

export const MIN_DURATION = 15
export const MAX_DURATION = 480
export const DURATION_STEP = 15
export const MIN_CAPACITY = 1
export const MAX_CAPACITY = 100
/** Backend `CourseMapper` default. */
export const DEFAULT_CAPACITY = 10
/** "Genera lezioni" default range: today → 4 weeks later. */
export const DEFAULT_GENERATION_WEEKS = 4
/** Backend limit of one generation request. */
export const MAX_GENERATION_WEEKS = 26

export interface CourseFormValues {
  name: string
  weekday: Weekday
  /** `HH:mm`. */
  startTime: string
  durationMinutes: number
  maxCapacity: number
  serviceId: Uuid | null
  location: string
  notes: string
}

export type CourseField = 'name' | 'startTime' | 'maxCapacity' | 'serviceId'
export type CourseErrors = Partial<Record<CourseField, string>>

/** New course (Swift `CourseEditor()`): Monday 09:00, 60 minutes. */
export function initialCourseValues(): CourseFormValues {
  return {
    name: '',
    weekday: 1,
    startTime: '09:00',
    durationMinutes: 60,
    maxCapacity: DEFAULT_CAPACITY,
    serviceId: null,
    location: '',
    notes: '',
  }
}

export function courseToValues(course: CourseDetail): CourseFormValues {
  return {
    name: course.name,
    weekday: isWeekday(course.weekday) ? course.weekday : 1,
    startTime: courseTime(course.startTime),
    durationMinutes: course.durationMinutes,
    maxCapacity: course.maxCapacity,
    serviceId: course.serviceId,
    location: course.location,
    notes: course.notes,
  }
}

export function sameValues(a: CourseFormValues, b: CourseFormValues): boolean {
  return (Object.keys(a) as (keyof CourseFormValues)[]).every((key) => a[key] === b[key])
}

/**
 * Client-side checks before the request. `enrolled` = active enrollments: the capacity cannot go
 * below them (backend "La capienza è inferiore agli iscritti attivi.").
 */
export function validateCourse(values: CourseFormValues, { enrolled = 0 } = {}): CourseErrors {
  const errors: CourseErrors = {}
  if (!values.name.trim()) errors.name = i18n.t('courses:editor.errors.name')
  if (parseTime(values.startTime) === null) {
    errors.startTime = i18n.t('courses:editor.errors.startTime')
  }
  if (!values.serviceId) errors.serviceId = i18n.t('courses:editor.errors.service')
  if (values.maxCapacity < enrolled) {
    errors.maxCapacity = i18n.t('courses:editor.errors.capacityBelowEnrolled')
  } else if (values.maxCapacity < MIN_CAPACITY || values.maxCapacity > MAX_CAPACITY) {
    errors.maxCapacity = i18n.t('courses:editor.errors.capacityRange', {
      min: MIN_CAPACITY,
      max: MAX_CAPACITY,
    })
  }
  return errors
}

export function hasErrors(errors: CourseErrors | GenerationErrors): boolean {
  return Object.values(errors).some(Boolean)
}

/** Every field sent (`serviceId: null` would clear it; the editor always requires one). */
export function toCourseDraftDto(values: CourseFormValues): CourseDraft {
  const minutes = parseTime(values.startTime) ?? 0
  const pad = (n: number) => String(n).padStart(2, '0')
  return {
    name: values.name.trim(),
    weekday: values.weekday,
    startTime: `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}:00`,
    durationMinutes: values.durationMinutes,
    maxCapacity: values.maxCapacity,
    location: values.location.trim(),
    serviceId: values.serviceId,
    notes: values.notes.trim(),
  }
}

// ---- Occurrence generation ----

export interface GenerationValues {
  /** `YYYY-MM-DD`, inclusive. */
  from: string
  /** `YYYY-MM-DD`, inclusive. */
  to: string
}

export type GenerationField = keyof GenerationValues
export type GenerationErrors = Partial<Record<GenerationField, string>>

/** From today to 4 weeks later. */
export function defaultGenerationRange(now: Date = new Date()): GenerationValues {
  const today = parseLocalDate(todayLocalDate(now)) ?? now
  return { from: toLocalDate(today), to: toLocalDate(addDays(today, DEFAULT_GENERATION_WEEKS * 7)) }
}

/** Same checks as `CourseService.generateOccurrences`, before the request. */
export function validateGeneration(values: GenerationValues): GenerationErrors {
  const from = parseLocalDate(values.from)
  const to = parseLocalDate(values.to)
  const errors: GenerationErrors = {}
  if (!from) errors.from = i18n.t('courses:generate.errors.date')
  if (!to) errors.to = i18n.t('courses:generate.errors.date')
  if (!from || !to) return errors
  if (to.getTime() < from.getTime()) {
    errors.to = i18n.t('courses:generate.errors.order')
  } else if (to.getTime() > addDays(from, MAX_GENERATION_WEEKS * 7).getTime()) {
    errors.to = i18n.t('courses:generate.errors.tooLong')
  }
  return errors
}

export function toGenerationDto(values: GenerationValues): OccurrenceGenerationDraft {
  return { from: values.from, to: values.to }
}
