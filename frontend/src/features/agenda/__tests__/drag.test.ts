import { snapStart, targetStart } from '../useDragReschedule'

const bounds = { first: 7, last: 21 }
const HOUR = 56

describe('snapStart (desktop drag)', () => {
  it('snaps the block start to 30 minutes, keeping the grab offset', () => {
    // Pointer at 10:20 on a block grabbed 5 minutes below its start → 10:15 → 10:30.
    const offsetY = ((10 * 60 + 20 - 7 * 60) / 60) * HOUR
    expect(snapStart(offsetY, HOUR, bounds, 5, 60)).toBe(10 * 60 + 30)
    // Pointer at 10:12, grabbed at the top → 10:12 → 10:00.
    expect(snapStart(((10 * 60 + 12 - 7 * 60) / 60) * HOUR, HOUR, bounds, 0, 60)).toBe(600)
  })

  it('keeps the block inside the grid', () => {
    expect(snapStart(-200, HOUR, bounds, 0, 60)).toBe(7 * 60)
    expect(snapStart(10_000, HOUR, bounds, 0, 90)).toBe(22 * 60 - 90)
  })

  it('builds the LocalDateTime of the target', () => {
    expect(targetStart({ day: '2025-03-12', minutes: 8 * 60 + 30 })).toBe('2025-03-12T08:30:00')
  })
})
