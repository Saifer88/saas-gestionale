import type { SessionStatus } from '@/api/types'
import {
  AGENDA_FILTER_STATUSES,
  allowedTransitions,
  canReschedule,
  canTransition,
  isSessionStatus,
  sessionStatusLabel,
  SESSION_STATUSES,
  transitionError,
} from '../status'

describe('session status labels', () => {
  it('uses the Swift labels', () => {
    expect(SESSION_STATUSES.map(sessionStatusLabel)).toEqual([
      'Provvisorio',
      'Programmata',
      'Completata',
      'Annullata',
      'Assenza',
    ])
  })

  it('filters every status except CANCELLED', () => {
    expect(AGENDA_FILTER_STATUSES).toEqual(['PROVISIONAL', 'PLANNED', 'COMPLETED', 'NO_SHOW'])
  })

  it('recognises the backend enum values only', () => {
    expect(isSessionStatus('PLANNED')).toBe(true)
    expect(isSessionStatus('planned')).toBe(false)
    expect(isSessionStatus(null)).toBe(false)
  })
})

describe('transitions (SessionService.checkTransition)', () => {
  it.each<[SessionStatus, SessionStatus[]]>([
    ['PROVISIONAL', ['PLANNED', 'COMPLETED', 'CANCELLED', 'NO_SHOW']],
    ['PLANNED', ['PROVISIONAL', 'COMPLETED', 'CANCELLED', 'NO_SHOW']],
    ['COMPLETED', ['PLANNED']],
    ['CANCELLED', ['PLANNED']],
    ['NO_SHOW', ['PLANNED']],
  ])('%s → %j', (from, expected) => {
    expect(allowedTransitions(from)).toEqual(expected)
    expect(canTransition(from, from)).toBe(true)
  })

  it('rejects the closed transitions with the backend message', () => {
    expect(canTransition('COMPLETED', 'CANCELLED')).toBe(false)
    expect(canTransition('NO_SHOW', 'COMPLETED')).toBe(false)
    expect(transitionError('COMPLETED', 'CANCELLED')).toBe(
      'Transizione di stato non consentita: COMPLETED → CANCELLED.',
    )
  })

  it('moves only PLANNED or PROVISIONAL sessions', () => {
    expect(SESSION_STATUSES.filter(canReschedule)).toEqual(['PROVISIONAL', 'PLANNED'])
  })
})
