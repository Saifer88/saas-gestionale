import { routes } from '@/app/router'
import type { MockCourse } from '@/mocks/db'
import { mutateDb } from '@/mocks/db'
import { seedIds } from '@/mocks/seed'
import { renderRoutes, signIn } from '@/test/utils'

/** Signs in and renders the app at `path` (desktop = ≥ 1024px: split + dialogs). */
export function renderCourses(path = '/corsi', { desktop = true }: { desktop?: boolean } = {}) {
  globalThis.__mediaMatches = (query) => desktop && query.includes('min-width: 1024px')
  // ScrollRestoration calls it; jsdom only logs "not implemented".
  window.scrollTo = () => undefined
  signIn()
  return renderRoutes(routes, path)
}

export const NEW_COURSE_ID = 'c0c00000-0000-4000-8000-0000000000ff'

/** An active Pilates course with no enrollment and no occurrence. */
export function addEmptyCourse(overrides: Partial<MockCourse> = {}): string {
  mutateDb((db) => {
    db.courses.push({
      id: NEW_COURSE_ID,
      name: 'Pilates mattina',
      weekday: 3,
      startTime: '07:00:00',
      durationMinutes: 60,
      maxCapacity: 6,
      location: '',
      serviceId: seedIds.services.pilates,
      active: true,
      notes: '',
      ...overrides,
    })
  })
  return NEW_COURSE_ID
}
