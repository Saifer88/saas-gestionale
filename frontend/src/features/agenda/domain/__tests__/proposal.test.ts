import type { CalendarSlot, LessonPackage, TrainingService } from '@/api/types'
import { participantDefaults, proposeAppointment, type ProposalInput } from '../proposal'

const PERSONAL = 'svc-personal'
const PILATES = 'svc-pilates'
const POSTURAL = 'svc-postural'
const CLIENT = 'client-1'

function service(
  id: string,
  name: string,
  durationMinutes: number,
  rates: [string, number][],
  archived = false,
): TrainingService {
  return {
    importedPackagesOnly: false,
    id,
    name,
    description: '',
    durationMinutes,
    colorHex: '',
    archived,
    rates: rates.map(([rateId, priceCents], index) => ({
      id: rateId,
      serviceId: id,
      name: rateId,
      priceCents,
      durationMinutes,
      archived: false,
      sortOrder: index,
    })),
  }
}

const services = [
  service(PILATES, 'Pilates', 50, [['pilates-group', 1500]]),
  service(PERSONAL, 'Personal training', 60, [
    ['personal-60', 5000],
    ['personal-45', 4000],
  ]),
  service(POSTURAL, 'Posturale', 45, [['postural', 4000]], true),
]

function pkg(overrides: Partial<LessonPackage> = {}): LessonPackage {
  return {
    id: 'pkg-1',
    clientId: CLIENT,
    serviceId: PERSONAL,
    purchasedOn: '2025-01-10T10:00:00',
    priceCents: 40000,
    paid: true,
    capacity: 10,
    expiresOn: null,
    notes: '',
    paymentMethod: 'CARD',
    invoiceDate: null,
    black: false,
    kind: 'LESSONS',
    usedCredits: 4,
    remainingCredits: 6,
    bookedCredits: 0,
    ...overrides,
  }
}

const noPreferences = {
  id: CLIENT,
  preferredServiceId: null,
  preferredRateId: null,
  preferredPackageId: null,
  preferredTime: null,
  preferredDurationMinutes: null,
  preferredPriceCents: null,
  lastAppointmentServiceId: null,
}

/** Wednesday 12 March 2025, 10:30. */
const NOW = new Date(2025, 2, 12, 10, 30)

function input(overrides: Partial<ProposalInput> = {}): ProposalInput {
  return {
    client: noPreferences,
    services,
    packages: [],
    busy: [],
    now: NOW,
    ...overrides,
  }
}

function block(id: string, start: string, end: string): CalendarSlot {
  return {
    type: 'UNAVAILABILITY',
    id,
    start,
    end,
    allDay: false,
    status: null,
    serviceId: null,
    courseId: null,
    clientIds: [],
    reason: 'Ferie',
    notes: null,
  }
}

describe('proposeAppointment', () => {
  it('uses the attended service for a follow-up when the client has no saved choice', () => {
    const presetStart = '2025-03-14T09:30:00'
    expect(proposeAppointment(input({ fallbackServiceId: PILATES, presetStart }))).toMatchObject({
      serviceId: PILATES, durationMinutes: 50, start: presetStart,
    })
  })
  it('uses the configured service and rate, the snapshot time, duration and package', () => {
    const proposal = proposeAppointment(
      input({
        packages: [pkg()],
        client: {
          ...noPreferences,
          preferredServiceId: PERSONAL,
          preferredRateId: 'personal-45',
          preferredPackageId: 'pkg-1',
          preferredTime: '18:00:00',
          preferredDurationMinutes: 45,
        },
      }),
    )
    expect(proposal).toEqual({
      serviceId: PERSONAL,
      durationMinutes: 45,
      rateId: 'personal-45',
      priceCents: 4000,
      packageId: 'pkg-1',
      start: '2025-03-12T18:00:00',
      notices: [],
    })
  })

  it('without preferences: first active service by name, its default rate, first free quick hour', () => {
    const proposal = proposeAppointment(input())
    expect(proposal).toMatchObject({
      serviceId: PERSONAL,
      durationMinutes: 60,
      rateId: 'personal-60',
      priceCents: 5000,
      packageId: null,
      start: '2025-03-12T13:00:00',
      notices: [],
    })
  })

  it('notices an inactive preferred service', () => {
    const proposal = proposeAppointment(
      input({ client: { ...noPreferences, preferredServiceId: POSTURAL } }),
    )
    expect(proposal.serviceId).toBe(PERSONAL)
    expect(proposal.notices).toContain(
      'Il servizio preferito non è attivo: vengono proposte le ultime scelte disponibili.',
    )
  })

  it('notices a preferred rate that no longer exists', () => {
    const proposal = proposeAppointment(
      input({
        client: { ...noPreferences, preferredServiceId: PERSONAL, preferredRateId: 'gone' },
      }),
    )
    expect(proposal.rateId).toBe('personal-60')
    expect(proposal.notices).toEqual([
      'La tariffa preferita non è più disponibile: proposta la tariffa predefinita del servizio.',
    ])
  })

  it('keeps the snapshot price of the same service (no configured service)', () => {
    const proposal = proposeAppointment(
      input({
        client: {
          ...noPreferences,
          preferredPackageId: 'pkg-pilates',
          preferredPriceCents: 1500,
          preferredDurationMinutes: 55,
        },
        packages: [pkg({ id: 'pkg-pilates', serviceId: PILATES, usedCredits: 10 })],
      }),
    )
    expect(proposal).toMatchObject({
      serviceId: PILATES,
      rateId: 'pilates-group',
      priceCents: 1500,
      durationMinutes: 55,
    })
  })

  it('reuses the last direct appointment when the client has no configured preference', () => {
    const proposal = proposeAppointment(
      input({
        client: {
          ...noPreferences,
          lastAppointmentServiceId: PILATES,
          preferredPriceCents: 2100,
          preferredDurationMinutes: 45,
          preferredTime: '18:00:00',
        },
      }),
    )
    expect(proposal).toMatchObject({
      serviceId: PILATES,
      durationMinutes: 45,
      priceCents: 2100,
      rateId: null,
      packageId: null,
      start: '2025-03-12T18:00:00',
    })
  })

  it('notices a previous service that is not active', () => {
    const proposal = proposeAppointment(
      input({
        client: { ...noPreferences, preferredPackageId: 'pkg-postural' },
        packages: [pkg({ id: 'pkg-postural', serviceId: POSTURAL })],
      }),
    )
    expect(proposal.serviceId).toBe(PERSONAL)
    expect(proposal.notices).toContain(
      'Il servizio precedente non è attivo: proposto il primo servizio disponibile.',
    )
  })

  it('notices when no quick hour is free and proposes now', () => {
    const proposal = proposeAppointment(
      input({ busy: [block('away', '2025-03-01T00:00:00', '2025-04-01T00:00:00')] }),
    )
    expect(proposal.start).toBe('2025-03-12T10:30:00')
    expect(proposal.notices).toEqual([
      'Nessun orario rapido libero: seleziona manualmente giorno e orario.',
    ])
  })

  it('notices when the previous time is never free and takes the first free hour', () => {
    const evenings = Array.from({ length: 10 }, (_, index) => {
      const day = String(12 + index).padStart(2, '0')
      return block(`evening-${day}`, `2025-03-${day}T17:30:00`, `2025-03-${day}T19:00:00`)
    })
    const proposal = proposeAppointment(
      input({ client: { ...noPreferences, preferredTime: '18:00:00' }, busy: evenings }),
    )
    expect(proposal.start).toBe('2025-03-12T13:00:00')
    expect(proposal.notices).toEqual([
      "L'orario precedente non è disponibile nelle proposte: selezionato il primo orario libero.",
    ])
  })

  it('notices a previous package that is exhausted or expired', () => {
    for (const previous of [
      pkg({ usedCredits: 10 }),
      pkg({ expiresOn: '2025-03-01T23:59:59' }),
    ]) {
      const proposal = proposeAppointment(
        input({
          client: { ...noPreferences, preferredServiceId: PERSONAL, preferredPackageId: 'pkg-1' },
          packages: [previous],
        }),
      )
      expect(proposal.packageId).toBeNull()
      expect(proposal.notices).toContain(
        'Il pacchetto precedente è esaurito, scaduto o non disponibile: verifica la scelta prima di salvare.',
      )
    }
  })

  it('chooses the oldest usable lesson package and its service before the preferred service', () => {
    const proposal = proposeAppointment(input({
      client: { ...noPreferences, preferredServiceId: PERSONAL },
      presetStart: '2025-03-20T18:00:00',
      packages: [
        pkg({ id: 'later', purchasedOn: '2025-03-03T09:00:00' }),
        pkg({ id: 'expired', expiresOn: '2025-03-19T23:59:59', purchasedOn: '2025-03-01T09:00:00' }),
        pkg({ id: 'oldest-usable', serviceId: PILATES, purchasedOn: '2025-03-02T09:00:00' }),
      ],
    }))
    expect(proposal).toMatchObject({
      serviceId: PILATES, packageId: 'oldest-usable', durationMinutes: 50,
      start: '2025-03-20T18:00:00',
    })
  })

  it('reuses the imported package and its service only when usable at the proposed date', () => {
    const imported = {
      ...service('imported', 'Pacchetto importato', 60, []),
      importedPackagesOnly: true,
    }
    const options = input({
      client: {
        ...noPreferences,
        preferredServiceId: PERSONAL,
        lastAppointmentServiceId: imported.id,
        preferredPackageId: 'pkg-1',
        preferredDurationMinutes: 45,
      },
      services: [...services, imported],
      packages: [pkg({ serviceId: imported.id, expiresOn: '2025-03-20T23:59:59' })],
      presetStart: '2025-03-20T18:00:00',
    })
    expect(proposeAppointment(options)).toMatchObject({
      serviceId: imported.id,
      packageId: 'pkg-1',
      durationMinutes: 45,
      notices: [],
    })
    expect(proposeAppointment({ ...options, presetStart: '2025-03-21T18:00:00' })).toMatchObject({
      serviceId: PERSONAL,
      packageId: null,
      durationMinutes: 60,
    })
  })

  it('keeps a preset start and checks the package there, without time notices', () => {
    const proposal = proposeAppointment(
      input({
        client: {
          ...noPreferences,
          preferredServiceId: PERSONAL,
          preferredPackageId: 'pkg-1',
          preferredTime: '18:00:00',
        },
        packages: [pkg({ expiresOn: '2025-03-20T23:59:59' })],
        busy: [block('away', '2025-03-01T00:00:00', '2025-04-01T00:00:00')],
        presetStart: '2025-03-21T09:00:00',
      }),
    )
    expect(proposal.start).toBe('2025-03-21T09:00:00')
    expect(proposal.packageId).toBeNull()
    expect(proposal.notices).toEqual([
      'Il pacchetto precedente è esaurito, scaduto o non disponibile: verifica la scelta prima di salvare.',
    ])
  })
})

describe('participantDefaults', () => {
  const personal = services[1] ?? null

  it('uses the preferred rate when the participant prefers the session service', () => {
    expect(
      participantDefaults({
        client: { ...noPreferences, preferredServiceId: PERSONAL, preferredRateId: 'personal-45' },
        service: personal,
        packages: [],
        at: '2025-03-12T18:00:00',
        updatePackage: true,
      }),
    ).toEqual({ rateId: 'personal-45', priceCents: 4000, packageId: null })
  })

  it('offers the snapshot package only when it can pay for the session', () => {
    const client = { ...noPreferences, preferredServiceId: PERSONAL, preferredPackageId: 'pkg-1' }
    const at = '2025-03-12T18:00:00'
    expect(
      participantDefaults({ client, service: personal, packages: [pkg()], at, updatePackage: true })
        .packageId,
    ).toBe('pkg-1')
    expect(
      participantDefaults({
        client,
        service: personal,
        packages: [pkg({ usedCredits: 10 })],
        at,
        updatePackage: true,
      }).packageId,
    ).toBeNull()
    expect(
      participantDefaults({
        client,
        service: personal,
        packages: [pkg()],
        at,
        updatePackage: false,
      }),
    ).not.toHaveProperty('packageId')
  })

  it('falls back to the default rate', () => {
    expect(
      participantDefaults({
        client: null,
        service: personal,
        packages: [],
        at: '2025-03-12T18:00:00',
        updatePackage: false,
      }),
    ).toEqual({ rateId: 'personal-60', priceCents: 5000 })
  })
})
