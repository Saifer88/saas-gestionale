import type { LessonPackage, SessionDetail, TrainingService } from '@/api/types'
import { formatCents, MONEY_PARSE_ERROR } from '@/lib/money'
import {
  dropIncompatiblePackages,
  emptyParticipant,
  newSessionValues,
  serviceLabel,
  sessionToValues,
  toSessionDraftDto,
  validateSession,
  withPrice,
  withRate,
  type SessionFormValues,
} from '../draft'

const PERSONAL = 'svc-personal'
const PILATES = 'svc-pilates'

const personal: TrainingService = {
  importedPackagesOnly: false,
  id: PERSONAL,
  name: 'Personal training',
  description: '',
  durationMinutes: 60,
  colorHex: '',
  archived: false,
  rates: [
    {
      id: 'r60',
      serviceId: PERSONAL,
      name: 'Singola 60 minuti',
      priceCents: 5000,
      durationMinutes: 60,
      sortOrder: 0,
      archived: false,
    },
    {
      id: 'r45',
      serviceId: PERSONAL,
      name: 'Singola 45 minuti',
      priceCents: 4000,
      durationMinutes: 45,
      sortOrder: 1,
      archived: false,
    },
  ],
}
const rates = personal.rates

function values(overrides: Partial<SessionFormValues> = {}): SessionFormValues {
  return {
    participants: [
      { ...emptyParticipant(), clientId: 'c-1', rateId: 'r60', price: '50,00' },
      { ...emptyParticipant(), clientId: 'c-2', packageId: 'pkg-2', price: '50,00' },
    ],
    serviceId: PERSONAL,
    paymentMethod: 'CASH',
    day: '2025-03-12',
    time: '18:30',
    durationMinutes: 60,
    notes: '',
    ...overrides,
  }
}

describe('toSessionDraftDto', () => {
  it('sends every field, notes "" and one method for every participant (black from cash)', () => {
    expect(toSessionDraftDto(values({ notes: '   ' }), 'PLANNED')).toEqual({
      startDate: '2025-03-12T18:30:00',
      durationMinutes: 60,
      serviceId: PERSONAL,
      courseId: null,
      notes: '',
      status: 'PLANNED',
      invoiceDate: null,
      participants: [
        {
          clientId: 'c-1',
          priceCents: 5000,
          packageId: null,
          paymentMethod: 'CASH',
          paid: false,
          black: true,
        },
        {
          // With a package there is neither price nor accounting: 0 and Bianco are sent.
          clientId: 'c-2',
          priceCents: 0,
          packageId: 'pkg-2',
          paymentMethod: 'CASH',
          paid: false,
          black: false,
        },
      ],
    })
  })

  it('card defaults to bianco; stored black/paid, course and invoice date are kept on edit', () => {
    const [first, second] = values().participants
    if (!first || !second) throw new Error('fixture')
    const dto = toSessionDraftDto(
      values({
        paymentMethod: 'CARD',
        notes: 'Portare il tappetino',
        participants: [{ ...first, black: true, paid: true }, second],
      }),
      'PROVISIONAL',
      { courseId: 'course-1', invoiceDate: '2025-03-31T00:00:00' },
    )
    expect(dto).toMatchObject({
      status: 'PROVISIONAL',
      notes: 'Portare il tappetino',
      courseId: 'course-1',
      invoiceDate: '2025-03-31T00:00:00',
    })
    expect(dto.participants?.map((p) => [p.paymentMethod, p.black, p.paid])).toEqual([
      ['CARD', true, true],
      ['CARD', false, false],
    ])
  })

  it('per participant: an explicit Bianco/Nero wins over the payment method default', () => {
    const [first] = values().participants
    if (!first) throw new Error('fixture')
    const other = { ...emptyParticipant(), clientId: 'c-3', price: '40,00' }
    const participants = [{ ...first, black: false }, other]
    // Cash: the untouched participant follows the method (Nero), the chosen one stays Bianco.
    expect(
      toSessionDraftDto(values({ participants }), 'PLANNED').participants?.map((p) => p.black),
    ).toEqual([false, true])
    // Card: the default becomes Bianco; an explicit Nero is kept.
    expect(
      toSessionDraftDto(
        values({ paymentMethod: 'CARD', participants: [{ ...first, black: true }, other] }),
        'PLANNED',
      ).participants?.map((p) => p.black),
    ).toEqual([true, false])
  })

  it('a new participant follows the method until chosen (black: null)', () => {
    expect(newSessionValues(null, 'c-1', new Date(2025, 2, 12, 9, 0)).participants[0]?.black).toBe(
      null,
    )
  })
})

describe('validateSession', () => {
  it('asks for a client and a service first (Swift)', () => {
    expect(validateSession(values({ serviceId: null })).form).toBe(
      'Seleziona un cliente e un servizio.',
    )
    const [, second] = values().participants
    if (!second) throw new Error('fixture')
    expect(
      validateSession(values({ participants: [{ ...emptyParticipant() }, second] })).form,
    ).toBe('Seleziona un cliente e un servizio.')
  })

  it('rejects an empty participant row', () => {
    const [first] = values().participants
    if (!first) throw new Error('fixture')
    expect(validateSession(values({ participants: [first, emptyParticipant()] })).form).toBe(
      'Seleziona il cliente per ogni partecipante oppure rimuovi la riga vuota.',
    )
  })

  it('reports money, date and time errors', () => {
    const [first, second] = values().participants
    if (!first || !second) throw new Error('fixture')
    const errors = validateSession(
      values({
        day: '2025-02-30',
        time: '25:00',
        participants: [{ ...first, price: '12,345' }, second],
      }),
    )
    expect(errors.prices).toEqual({ [first.key]: MONEY_PARSE_ERROR })
    expect(errors.day).toBe('Inserisci una data valida.')
    expect(errors.time).toBe('Inserisci un orario valido.')
    expect(validateSession(values())).toEqual({})
  })
})

describe('rate and price (Swift)', () => {
  it('choosing a rate sets its price; a different price clears the rate', () => {
    const participant = { ...emptyParticipant(), clientId: 'c-1' }
    const withRate45 = withRate(participant, 'r45', rates)
    expect(withRate45).toMatchObject({ rateId: 'r45', price: '40,00' })
    expect(withPrice(withRate45, '40,00', rates).rateId).toBe('r45')
    expect(withPrice(withRate45, '42,00', rates)).toMatchObject({ rateId: null, price: '42,00' })
    expect(withRate(withRate45, null, rates)).toMatchObject({ rateId: null, price: '40,00' })
  })

  it('reads a stored session: rate by price, method of the first participant', () => {
    const session: SessionDetail = {
      id: 's-1',
      startDate: '2025-03-12T18:00:00',
      durationMinutes: 45,
      serviceId: PERSONAL,
      courseId: null,
      notes: 'Nota',
      status: 'PLANNED',
      invoiceDate: null,
      participants: [
        {
          id: 'p-1',
          sessionId: 's-1',
          clientId: 'c-1',
          priceCents: 4000,
          packageId: null,
          paymentMethod: 'TRANSFER',
          paid: true,
          black: false,
        },
      ],
    }
    const form = sessionToValues(session, [personal])
    expect(form).toMatchObject({
      serviceId: PERSONAL,
      paymentMethod: 'TRANSFER',
      day: '2025-03-12',
      time: '18:00',
      durationMinutes: 45,
      notes: 'Nota',
    })
    expect(form.participants[0]).toMatchObject({
      clientId: 'c-1',
      rateId: 'r45',
      price: '40,00',
      paid: true,
      black: false,
    })
  })

  it('a new appointment keeps the preset start', () => {
    expect(
      newSessionValues('2025-03-12T15:00:00', 'c-1', new Date(2025, 2, 1, 8, 2)),
    ).toMatchObject({ day: '2025-03-12', time: '15:00', serviceId: null })
    expect(newSessionValues(null, null, new Date(2025, 2, 1, 8, 2))).toMatchObject({
      day: '2025-03-01',
      time: '08:05',
    })
  })
})

describe('dropIncompatiblePackages / serviceLabel', () => {
  const packages = [{ id: 'pkg-2', serviceId: PERSONAL }] as LessonPackage[]

  it('drops the packages of another service and says so', () => {
    const kept = dropIncompatiblePackages(values().participants, PERSONAL, packages)
    expect(kept.removed).toBe(false)
    const dropped = dropIncompatiblePackages(values().participants, PILATES, packages)
    expect(dropped.removed).toBe(true)
    expect(dropped.participants.map((p) => p.packageId)).toEqual([null, null])
  })

  it('labels a service with its price range and the archived suffix', () => {
    expect(serviceLabel(personal, (cents) => formatCents(cents)).replace(/\s/g, ' ')).toBe(
      'Personal training · 40,00 € – 50,00 €',
    )
    expect(
      serviceLabel({ ...personal, archived: true, rates: personal.rates.slice(0, 1) }, (cents) =>
        formatCents(cents),
      ).replace(/\s/g, ' '),
    ).toBe('Personal training · 50,00 € · disattivato')
  })
})
