import type { SessionStatus } from '@/api/types'
import { conflictIds, overlapsOf } from '../conflicts'

const s = (id: string, start: string, end: string, status: SessionStatus = 'PLANNED') => ({
  id,
  start: `2025-03-12T${start}:00`,
  end: `2025-03-12T${end}:00`,
  status,
})

describe('conflictIds (Swift AgendaSnapshot.conflicts)', () => {
  it('flags PLANNED/COMPLETED sessions overlapping each other', () => {
    const ids = conflictIds([
      s('a', '10:00', '10:45', 'COMPLETED'),
      s('b', '10:30', '11:30'),
      s('c', '12:00', '13:00'),
    ])
    expect([...ids].sort()).toEqual(['a', 'b'])
  })

  it('ignores provisional, cancelled and no-show sessions', () => {
    const ids = conflictIds([
      s('a', '10:00', '11:00'),
      s('p', '10:00', '11:00', 'PROVISIONAL'),
      s('n', '10:30', '11:00', 'NO_SHOW'),
      s('x', '10:30', '11:00', 'CANCELLED'),
    ])
    expect(ids.size).toBe(0)
  })

  it('back-to-back sessions do not conflict; a long one conflicts with all it covers', () => {
    expect(conflictIds([s('a', '09:00', '10:00'), s('b', '10:00', '11:00')]).size).toBe(0)
    const ids = conflictIds([
      s('long', '09:00', '12:00'),
      s('b', '09:30', '10:00'),
      s('c', '11:00', '11:30'),
    ])
    expect([...ids].sort()).toEqual(['b', 'c', 'long'])
  })
})

describe('overlapsOf (session detail)', () => {
  it('lists other counted sessions and blocks overlapping the session', () => {
    const target = s('a', '10:00', '11:00')
    const result = overlapsOf(
      target,
      [target, s('b', '10:30', '11:30', 'COMPLETED'), s('p', '10:00', '11:00', 'PROVISIONAL')],
      [{ start: '2025-03-12T10:45:00', end: '2025-03-12T12:00:00', reason: 'Visita' }],
    )
    expect(result.sessions.map((x) => x.id)).toEqual(['b'])
    expect(result.blocks).toHaveLength(1)
  })

  it('nothing for a session that is not planned or completed', () => {
    const result = overlapsOf(
      s('p', '10:00', '11:00', 'PROVISIONAL'),
      [s('b', '10:00', '11:00')],
      [],
    )
    expect(result.sessions).toEqual([])
  })
})
