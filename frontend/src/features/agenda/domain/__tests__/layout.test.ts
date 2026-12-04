import { hourBounds, hourRows, layoutColumn, slotStarts } from '../layout'

const day = new Date(2025, 2, 12)
const item = (id: string, start: string, end: string) => ({
  id,
  start: `2025-03-12T${start}:00`,
  end: `2025-03-12T${end}:00`,
})

describe('hourBounds', () => {
  it('defaults to 07–21 and extends to the items', () => {
    expect(hourBounds([day], [])).toEqual({ first: 7, last: 21 })
    expect(hourBounds([day], [item('a', '06:30', '07:30'), item('b', '21:30', '22:15')])).toEqual({
      first: 6,
      last: 22,
    })
    // An item ending exactly at 22:00 still fits the 21:00 row.
    expect(hourBounds([day], [item('a', '21:00', '22:00')])).toEqual({ first: 7, last: 21 })
  })
})

describe('hourRows (Swift hour rows)', () => {
  it('puts sessions in the hour they start and marks hours covered by a block', () => {
    const sessions = [item('s1', '09:00', '10:00'), item('s2', '09:30', '10:30')]
    const blocks = [item('b1', '14:00', '16:00')]
    const rows = hourRows(day, sessions, blocks)
    expect(rows.map((r) => r.hour)).toEqual(Array.from({ length: 15 }, (_, i) => i + 7))
    const nine = rows.find((r) => r.hour === 9)
    expect(nine?.sessions.map((s) => s.id)).toEqual(['s1', 's2'])
    expect(rows.find((r) => r.hour === 14)?.blocks.map((b) => b.id)).toEqual(['b1'])
    expect(rows.find((r) => r.hour === 15)?.covered).toBe(true)
    expect(rows.find((r) => r.hour === 16)?.covered).toBe(false)
    expect(rows.find((r) => r.hour === 10)?.sessions).toEqual([])
  })

  it('ignores sessions of other days', () => {
    const other = { id: 'x', start: '2025-03-13T09:00:00', end: '2025-03-13T10:00:00' }
    expect(hourRows(day, [other], []).every((r) => r.sessions.length === 0)).toBe(true)
  })
})

describe('layoutColumn', () => {
  const bounds = { first: 7, last: 21 }

  it('positions by minutes from the first hour', () => {
    const [placed] = layoutColumn(day, [item('a', '09:30', '10:15')], bounds)
    expect(placed).toMatchObject({ top: 150, height: 45, lane: 0, lanes: 1 })
  })

  it('splits overlapping items in lanes and keeps separate clusters full width', () => {
    const placed = layoutColumn(
      day,
      [
        item('a', '09:00', '10:00'),
        item('b', '09:30', '10:30'),
        item('c', '10:00', '11:00'),
        item('d', '12:00', '13:00'),
      ],
      bounds,
    )
    const byId = Object.fromEntries(placed.map((p) => [p.item.id, p]))
    expect(byId.a).toMatchObject({ lane: 0, lanes: 2 })
    expect(byId.b).toMatchObject({ lane: 1, lanes: 2 })
    // c starts when a ends: reuses lane 0 in the same cluster (b still running).
    expect(byId.c).toMatchObject({ lane: 0, lanes: 2 })
    expect(byId.d).toMatchObject({ lane: 0, lanes: 1 })
  })

  it('back-to-back items do not overlap', () => {
    const placed = layoutColumn(
      day,
      [item('a', '09:00', '10:00'), item('b', '10:00', '11:00')],
      bounds,
    )
    expect(placed.every((p) => p.lanes === 1)).toBe(true)
  })

  it('keeps short hit targets apart without inflating the actual session duration', () => {
    const placed = layoutColumn(
      day,
      [item('a', '09:00', '09:05'), item('b', '09:05', '09:10'), item('c', '09:30', '10:00')],
      bounds,
      13,
    )
    expect(placed[0]).toMatchObject({ height: 5, lane: 0, lanes: 2 })
    expect(placed[1]).toMatchObject({ height: 5, lane: 1, lanes: 2 })
    expect(placed[2]).toMatchObject({ height: 30, lane: 0, lanes: 1 })
  })

  it('clamps an all-day block to the visible hours', () => {
    const block = { id: 'z', start: '2025-03-12T00:00:00', end: '2025-03-13T00:00:00' }
    expect(layoutColumn(day, [block], bounds)[0]).toMatchObject({ top: 0, height: 15 * 60 })
  })
})

describe('slotStarts', () => {
  it('30-minute cells from the first to the end of the last hour', () => {
    const starts = slotStarts({ first: 7, last: 21 })
    expect(starts).toHaveLength(30)
    expect(starts[0]).toBe(420)
    expect(starts.at(-1)).toBe(21 * 60 + 30)
  })
})
