import { reminderMessage, remindable, sessionsByClient } from '../reminder'

describe('reminderMessage', () => {
  it('one appointment', () => {
    expect(
      reminderMessage('new', 'Martina', [
        { start: '2026-12-10T18:00:00', title: 'Personal training' },
      ]),
    ).toBe(
      "Ciao Martina, ti ricordo l'appuntamento di Personal training giovedì 10 dicembre alle 18:00. A presto!",
    )
  })

  it('moved appointment without a known service', () => {
    expect(reminderMessage('moved', '', [{ start: '2026-12-11T09:30:00', title: '' }])).toBe(
      'Ciao, il tuo appuntamento è stato spostato a venerdì 11 dicembre alle 09:30. A presto!',
    )
  })

  it('several dates in order, service named once when shared', () => {
    expect(
      reminderMessage('new', 'Ada', [
        { start: '2026-12-17T18:00:00', title: 'Pilates' },
        { start: '2026-12-10T18:00:00', title: 'Pilates' },
      ]),
    ).toBe(
      'Ciao Ada, ti ricordo i prossimi appuntamenti di Pilates:\n' +
        '• giovedì 10 dicembre alle 18:00\n' +
        '• giovedì 17 dicembre alle 18:00\n' +
        'A presto!',
    )
  })

  it('several services: one per line', () => {
    expect(
      reminderMessage('new', 'Ada', [
        { start: '2026-12-10T18:00:00', title: 'Pilates' },
        { start: '2026-12-12T10:00:00', title: 'Posturale' },
      ]),
    ).toContain('• sabato 12 dicembre alle 10:00 · Posturale')
  })
})

describe('remindable and grouping', () => {
  const now = new Date(2026, 11, 9, 12, 0)
  it('only future planned sessions (provisional ones wait for the confirmation)', () => {
    expect(remindable({ status: 'PLANNED', startDate: '2026-12-09T13:00:00' }, now)).toBe(true)
    expect(remindable({ status: 'PROVISIONAL', startDate: '2026-12-10T13:00:00' }, now)).toBe(false)
    expect(remindable({ status: 'CANCELLED', startDate: '2026-12-10T13:00:00' }, now)).toBe(false)
    expect(remindable({ status: 'PLANNED', startDate: '2026-12-09T11:00:00' }, now)).toBe(false)
  })

  it('groups a group lesson per participant', () => {
    const a = { id: 'a', participants: [{ clientId: 'x' }, { clientId: 'y' }] }
    const b = { id: 'b', participants: [{ clientId: 'x' }] }
    const grouped = sessionsByClient([a, b] as never[])
    expect(grouped.get('x')).toHaveLength(2)
    expect(grouped.get('y')).toHaveLength(1)
  })
})
