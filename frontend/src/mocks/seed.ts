/**
 * Demo data for the in-page mocks. Dates are relative to `now`, so month/year totals always
 * have data. Ids are fixed so tests and e2e can address records.
 */
import type {
  Expense,
  HistoryEntry,
  PackageKind,
  PaymentMethod,
  SessionStatus,
  TrainingService,
} from '@/api/types'
import { defaultsToBlack } from '@/features/agenda/domain/payment'
import {
  addDays,
  addMonthsLocal,
  endOfDayLocalDateTime,
  formatLocalDateTime,
  startOfWeekMonday,
} from '@/lib/dates'
import type { MockClient, MockDb } from './db'

/** The demo studio and admin the mock login resolves to (and the fake JWT carries). */
export const MOCK_STUDIO_ID = '57d10000-0000-4000-8000-000000000001'
export const MOCK_ACCOUNT_ID = 'acc00000-0000-4000-8000-000000000001'

export const seedIds = {
  adminArea: {
    studios: {
      paola: MOCK_STUDIO_ID,
      palestra: '57d10000-0000-4000-8000-000000000002',
      dismesso: '57d10000-0000-4000-8000-000000000003',
    },
    accounts: {
      paola: MOCK_ACCOUNT_ID,
      luca: 'acc00000-0000-4000-8000-000000000002',
      marta: 'acc00000-0000-4000-8000-000000000003',
    },
  },
  services: {
    personal: '5e7a1c10-0000-4000-8000-000000000001',
    pilates: '5e7a1c10-0000-4000-8000-000000000002',
    postural: '5e7a1c10-0000-4000-8000-000000000003',
  },
  rates: {
    personal60: 'a7e00000-0000-4000-8000-000000000001',
    personal45: 'a7e00000-0000-4000-8000-000000000002',
    pilatesGroup: 'a7e00000-0000-4000-8000-000000000003',
    pilatesSingle: 'a7e00000-0000-4000-8000-000000000004',
    pilatesOld: 'a7e00000-0000-4000-8000-000000000005',
    postural: 'a7e00000-0000-4000-8000-000000000006',
  },
  clients: {
    martina: 'c1e00000-0000-4000-8000-000000000001',
    niccolo: 'c1e00000-0000-4000-8000-000000000002',
    giulia: 'c1e00000-0000-4000-8000-000000000003',
    lorenzo: 'c1e00000-0000-4000-8000-000000000004',
    chiara: 'c1e00000-0000-4000-8000-000000000005',
    francesca: 'c1e00000-0000-4000-8000-000000000006',
    andrea: 'c1e00000-0000-4000-8000-000000000007',
    sofia: 'c1e00000-0000-4000-8000-000000000008',
    matteo: 'c1e00000-0000-4000-8000-000000000009',
    elena: 'c1e00000-0000-4000-8000-00000000000a',
    federica: 'c1e00000-0000-4000-8000-00000000000b',
    beatrice: 'c1e00000-0000-4000-8000-00000000000c',
    davide: 'c1e00000-0000-4000-8000-00000000000d',
    ilaria: 'c1e00000-0000-4000-8000-00000000000e',
  },
  sessions: {
    fee: '5e550000-0000-4000-8000-000000000001',
    participant: '9a710000-0000-4000-8000-000000000001',
    /** Today 09:00, PLANNED, Martina with her Personal package (a booking, no credit used). */
    martinaToday: '5e550000-0000-4000-8000-000000000010',
    /** Today 11:00, PROVISIONAL, Lorenzo single lesson 50 €. */
    lorenzoProvisional: '5e550000-0000-4000-8000-000000000011',
    /** Today 12:30, PLANNED, Andrea with his exhausted package (completion fails). */
    andreaExhausted: '5e550000-0000-4000-8000-000000000012',
    /** Today 17:00, PLANNED, Pilates group: Giulia and Matteo (TIME packages), Elena 15 €. */
    groupToday: '5e550000-0000-4000-8000-000000000013',
    /** In 2 days 18:00, PLANNED, Chiara single lesson 50 € (cash, black). */
    chiaraPlanned: '5e550000-0000-4000-8000-000000000014',
    /** Tomorrow 10:00, CANCELLED, Beatrice (not in the calendar). */
    beatriceCancelled: '5e550000-0000-4000-8000-000000000015',
    /** 3 days ago 10:00, NO_SHOW, Chiara. */
    chiaraNoShow: '5e550000-0000-4000-8000-000000000016',
    /** Yesterday 10:00, COMPLETED, Federica with her Posturale package (conflict pair). */
    conflictCompleted: '5e550000-0000-4000-8000-000000000017',
    /** Yesterday 10:30, PLANNED (never completed), Lorenzo single lesson (conflict pair). */
    conflictPlanned: '5e550000-0000-4000-8000-000000000018',
    /** 6 and 2 days ago 18:00, COMPLETED single lessons of Martina mirrored in legacyHistory. */
    martinaLegacy6: '5e550000-0000-4000-8000-000000000019',
    martinaLegacy2: '5e550000-0000-4000-8000-00000000001a',
    /** 5 days ago 10:00, COMPLETED, Sofia with her Pilates package. */
    sofiaCompleted: '5e550000-0000-4000-8000-00000000001b',
    /** Next week Monday 09:00 PLANNED Sofia (package). */
    sofiaNextWeek: '5e550000-0000-4000-8000-00000000001c',
    /** Next week Tuesday 10:00 PLANNED Federica (Posturale package, archived service). */
    federicaNextWeek: '5e550000-0000-4000-8000-00000000001d',
    /** Next week Wednesday 18:00 PLANNED Martina (package). */
    martinaNextWeek: '5e550000-0000-4000-8000-00000000001e',
    /** Next week Thursday 09:00 PROVISIONAL Elena (Pilates single 45 €, transfer). */
    elenaNextWeek: '5e550000-0000-4000-8000-00000000001f',
  },
  packages: {
    fee: '9ac00000-0000-4000-8000-000000000001',
    /** LESSONS 10 Personal, 60 days ago, 400 € card, 4 completed uses (6 left), legacy. */
    martina: '9ac00000-0000-4000-8000-000000000002',
    /** LESSONS 5 Pilates, 12 days ago, 250 € card, legacy (= the package fee expense). */
    sofia: '9ac00000-0000-4000-8000-000000000001',
    /** TIME 3 months Pilates, active. */
    giulia: '9ac00000-0000-4000-8000-000000000003',
    /** TIME 1 month Pilates, active, expires in about 10 days. */
    matteo: '9ac00000-0000-4000-8000-000000000004',
    /** LESSONS 5 Posturale (archived service), expired 10 days ago. */
    niccolo: '9ac00000-0000-4000-8000-000000000005',
    /** LESSONS 5 Personal, exhausted (5 completed uses). */
    andrea: '9ac00000-0000-4000-8000-000000000006',
    /** LESSONS 10 Posturale (archived service), still usable. */
    federica: '9ac00000-0000-4000-8000-000000000007',
  },
  courses: {
    /** "Pilates di gruppo", Tuesday 19:00, 60', capacity 8, Pilates, active. */
    pilates: 'c0c00000-0000-4000-8000-000000000001',
    /** "Postura in gruppo", Thursday 12:00, inactive. */
    postura: 'c0c00000-0000-4000-8000-000000000002',
  },
  courseParticipants: {
    giulia: 'c0e00000-0000-4000-8000-000000000001',
    matteo: 'c0e00000-0000-4000-8000-000000000002',
    /** Inactive enrollment of Niccolò in "Postura in gruppo". */
    niccolo: 'c0e00000-0000-4000-8000-000000000003',
  },
  unavailabilities: {
    /** "Visita medica", Wednesday of this week 14:00–16:00. */
    medical: 'b10c0000-0000-4000-8000-000000000001',
    /** "Ferie", Friday of next week, all day. */
    holidays: 'b10c0000-0000-4000-8000-000000000002',
  },
} as const

/** Seconds between 1970-01-01 and 2001-01-01 (Swift `Date` reference date). */
const SWIFT_EPOCH_OFFSET = 978_307_200

function daysAgo(now: Date, days: number, hour = 9, minute = 0): Date {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() - days, hour, minute, 0)
}

function monthsAgo(now: Date, months: number, day = 1): Date {
  return new Date(now.getFullYear(), now.getMonth() - months, day, 0, 0, 0)
}

const ldt = (d: Date) => formatLocalDateTime(d)

function swiftDate(d: Date): number {
  return Math.round(d.getTime() / 1000) - SWIFT_EPOCH_OFFSET
}

/** Swift `AnamnesisHistory.serialized()` format: array of versions, keys sorted. */
function swiftAnamnesis(now: Date): string {
  const versions = [
    {
      attachments: [],
      date: swiftDate(daysAgo(now, 20, 10)),
      id: '7B1F0C3E-2D4A-4C8B-9E61-3A5D2F8C9B10',
      title: 'Controllo trimestrale',
      values: {
        activityStatus: 'Attiva, 3 allenamenti a settimana',
        currentWeight: '61',
        height: '168',
        motivation: 'Preparazione alla mezza maratona di primavera.',
        sleepHours: '7',
        stressLevel: '4',
        weeklyFrequency: '3',
      },
    },
    {
      attachments: [],
      date: swiftDate(daysAgo(now, 130, 10)),
      id: '0E9A6B52-81C7-4F2D-B3A8-5C6D7E8F9012',
      title: 'Prima valutazione',
      values: {
        boneJointIssues: 'true',
        currentWeight: '64',
        height: '168',
        incidents: 'Distorsione caviglia destra (2019).',
        smoking: 'true',
        sportsHistory: 'Pallavolo agonistica per 6 anni.',
        stressLevel: '7',
      },
    },
  ]
  return JSON.stringify(versions)
}

interface ClientSeed {
  id: string
  firstName: string
  lastName: string
  phone?: string
  email?: string
  taxCode?: string
  billingAddress?: string
  birthDate?: string | null
  notes?: string
  anamnesis?: string
  physicalAnalysis?: string
  preferredServiceId?: string | null
  preferredRateId?: string | null
  /** Snapshot of the last appointment (set by the backend after a session create). */
  preferredPackageId?: string | null
  joinedDaysAgo: number
  archived?: boolean
  /** Phase-1 static entries, kept verbatim as `legacyHistory`. */
  history?: HistoryEntry[]
}

function client(now: Date, seed: ClientSeed): MockClient {
  const joined = daysAgo(now, seed.joinedDaysAgo, 0)
  const legacyHistory = (seed.history ?? []).slice().sort((a, b) => b.date.localeCompare(a.date))
  return {
    id: seed.id,
    firstName: seed.firstName,
    lastName: seed.lastName,
    phone: seed.phone ?? '',
    email: seed.email ?? '',
    taxCode: seed.taxCode ?? '',
    billingAddress: seed.billingAddress ?? '',
    birthDate: seed.birthDate ?? null,
    notes: seed.notes ?? '',
    anamnesis: seed.anamnesis ?? '',
    physicalAnalysis: seed.physicalAnalysis ?? '',
    preferredServiceId: seed.preferredServiceId ?? null,
    preferredRateId: seed.preferredRateId ?? null,
    preferredPackageId: seed.preferredPackageId ?? null,
    preferredTime: seed.preferredServiceId ? '18:00:00' : null,
    preferredDurationMinutes: seed.preferredServiceId ? 60 : null,
    preferredPriceCents: null,
    lastAppointmentServiceId: null,
    joinedOn: ldt(joined),
    archived: seed.archived ?? false,
    legacyHistory,
    createdAt: ldt(joined),
    updatedAt: ldt(daysAgo(now, Math.min(seed.joinedDaysAgo, 3), 12)),
  }
}

function lesson(
  now: Date,
  days: number,
  cents: number,
  description = 'Lezione completata',
): HistoryEntry {
  return { date: ldt(daysAgo(now, days, 18)), type: 'lesson', description, amountCents: cents }
}

function payment(
  now: Date,
  days: number,
  cents: number,
  description = 'Pagamento lezione',
): HistoryEntry {
  return { date: ldt(daysAgo(now, days, 19)), type: 'payment', description, amountCents: -cents }
}

function pack(now: Date, days: number, cents: number, description: string): HistoryEntry {
  return { date: ldt(daysAgo(now, days, 17)), type: 'package', description, amountCents: cents }
}

function clients(now: Date): MockClient[] {
  const { clients: c, services: s, rates: r } = seedIds
  return [
    client(now, {
      id: c.martina,
      firstName: 'Martina',
      lastName: 'Rossi',
      phone: '+39 333 123 4567',
      email: 'martina.rossi@example.it',
      taxCode: 'RSSMTN90A41F205X',
      billingAddress: 'Via Roma 12\n70121 Bari (BA)',
      birthDate: '1990-01-01',
      notes: 'Preferisce allenarsi la sera dopo le 18.',
      anamnesis: swiftAnamnesis(now),
      physicalAnalysis: 'Buona mobilità generale, rigidità catena posteriore.',
      preferredServiceId: s.personal,
      preferredRateId: r.personal60,
      preferredPackageId: seedIds.packages.martina,
      joinedDaysAgo: 400,
      history: [
        pack(now, 60, 40000, 'Pacchetto 10 lezioni'),
        payment(now, 60, 40000, 'Pagamento pacchetto'),
        lesson(now, 6, 5000),
        lesson(now, 2, 5000),
      ],
    }),
    client(now, {
      id: c.niccolo,
      firstName: 'Niccolò',
      lastName: 'Zanardelli',
      phone: '+39 347 765 4321',
      email: 'niccolo.zanardelli@example.it',
      anamnesis:
        'Mal di schiena ricorrente, evitare carichi assiali pesanti.\nControllo ortopedico ogni 6 mesi.',
      preferredServiceId: s.postural,
      preferredRateId: r.postural,
      joinedDaysAgo: 720,
      history: [lesson(now, 40, 4000), payment(now, 40, 4000), lesson(now, 10, 4000)],
    }),
    client(now, {
      id: c.giulia,
      firstName: 'Giulia',
      lastName: 'Esposito',
      phone: '0805 123456',
      email: 'giulia.esposito@example.it',
      birthDate: '1985-07-14',
      preferredServiceId: s.pilates,
      preferredRateId: r.pilatesGroup,
      joinedDaysAgo: 210,
      history: [
        lesson(now, 14, 1500),
        payment(now, 14, 1500),
        lesson(now, 7, 1500),
        payment(now, 7, 1500),
      ],
    }),
    client(now, {
      id: c.lorenzo,
      firstName: 'Lorenzo',
      lastName: 'Ricci',
      phone: '+39 320 555 0101',
      joinedDaysAgo: 90,
      history: [
        lesson(now, 20, 5000),
        lesson(now, 13, 5000),
        payment(now, 13, 12000, 'Pagamento anticipato'),
      ],
    }),
    client(now, {
      id: c.chiara,
      firstName: 'Chiara',
      lastName: 'Marino',
      email: 'chiara.marino@example.it',
      joinedDaysAgo: 45,
    }),
    client(now, {
      id: c.francesca,
      firstName: 'Francesca',
      lastName: "D'Angelo",
      phone: '+39 339 222 3344',
      email: 'f.dangelo@example.it',
      notes: 'Disponibile solo il martedì e il giovedì.',
      joinedDaysAgo: 300,
      history: [lesson(now, 30, 4500), lesson(now, 23, 4500), lesson(now, 16, 4500)],
    }),
    client(now, {
      id: c.andrea,
      firstName: 'Andrea',
      lastName: 'Bruno',
      phone: '+39 328 111 2233',
      joinedDaysAgo: 520,
      history: [lesson(now, 3, 5000), payment(now, 3, 5000)],
    }),
    client(now, {
      id: c.sofia,
      firstName: 'Sofia',
      lastName: 'Gallo',
      email: 'sofia.gallo@example.it',
      phone: '+39 366 909 0909',
      joinedDaysAgo: 15,
      history: [pack(now, 12, 25000, 'Pacchetto 5 lezioni')],
    }),
    client(now, {
      id: c.matteo,
      firstName: 'Matteo',
      lastName: 'Conti',
      phone: '+39 345 678 9012',
      joinedDaysAgo: 160,
    }),
    client(now, {
      id: c.elena,
      firstName: 'Elena',
      lastName: 'De Luca',
      email: 'elena.deluca@example.it',
      joinedDaysAgo: 80,
      history: [lesson(now, 9, 4500), payment(now, 9, 4500)],
    }),
    client(now, {
      id: c.federica,
      firstName: 'Federica',
      lastName: 'Mancini',
      phone: '+39 333 444 5566',
      email: 'federica.mancini@example.it',
      joinedDaysAgo: 600,
      history: [lesson(now, 5, 5000)],
    }),
    client(now, {
      id: c.beatrice,
      firstName: 'Beatrice',
      lastName: 'Lombardi',
      phone: '+39 351 000 1122',
      joinedDaysAgo: 4,
    }),
    client(now, {
      id: c.davide,
      firstName: 'Davide',
      lastName: 'Costa',
      phone: '+39 329 876 5432',
      email: 'davide.costa@example.it',
      joinedDaysAgo: 900,
      archived: true,
      history: [lesson(now, 400, 5000), payment(now, 400, 5000)],
    }),
    client(now, {
      id: c.ilaria,
      firstName: 'Ilaria',
      lastName: 'Giordano',
      email: 'ilaria.giordano@example.it',
      joinedDaysAgo: 650,
      archived: true,
    }),
  ]
}

function services(): TrainingService[] {
  const { services: s, rates: r } = seedIds
  return [
    {
      id: s.pilates,
      importedPackagesOnly: false,
      name: 'Pilates',
      description: 'Matwork e piccoli attrezzi',
      durationMinutes: 50,
      colorHex: '#178F86',
      archived: false,
      rates: [
        {
          id: r.pilatesGroup,
          serviceId: s.pilates,
          name: 'Lezione di gruppo',
          priceCents: 1500,
          durationMinutes: 50,
          archived: false,
          sortOrder: 0,
        },
        {
          id: r.pilatesSingle,
          serviceId: s.pilates,
          name: 'Individuale',
          priceCents: 4500,
          durationMinutes: 50,
          archived: false,
          sortOrder: 1,
        },
        {
          id: r.pilatesOld,
          serviceId: s.pilates,
          name: 'Promo lancio',
          priceCents: 1000,
          durationMinutes: 50,
          archived: true,
          sortOrder: 2,
        },
      ],
    },
    {
      id: s.personal,
      importedPackagesOnly: false,
      name: 'Personal training',
      description: 'Allenamento individuale',
      durationMinutes: 60,
      colorHex: '#A26A37',
      archived: false,
      rates: [
        {
          id: r.personal60,
          serviceId: s.personal,
          name: 'Singola 60 minuti',
          priceCents: 5000,
          durationMinutes: 60,
          archived: false,
          sortOrder: 0,
        },
        {
          id: r.personal45,
          serviceId: s.personal,
          name: 'Singola 45 minuti',
          priceCents: 4000,
          durationMinutes: 45,
          archived: false,
          sortOrder: 1,
        },
      ],
    },
    {
      id: s.postural,
      importedPackagesOnly: false,
      name: 'Posturale',
      description: 'Ginnastica posturale',
      durationMinutes: 45,
      colorHex: '#2A3D6B',
      archived: true,
      rates: [
        {
          id: r.postural,
          serviceId: s.postural,
          name: 'Seduta singola',
          priceCents: 4000,
          durationMinutes: 45,
          archived: false,
          sortOrder: 0,
        },
      ],
    },
  ]
}

let expenseCounter = 0

function expense(
  name: string,
  date: Date,
  amountCents: number,
  options: Partial<Pick<Expense, 'kind' | 'personal' | 'sourceKey'>> = {},
): Expense {
  expenseCounter += 1
  return {
    id: `e0e00000-0000-4000-8000-${String(expenseCounter).padStart(12, '0')}`,
    name,
    date: ldt(date),
    amountCents,
    kind: options.kind ?? 'ONE_TIME',
    sourceKey: options.sourceKey ?? '',
    personal: options.personal ?? false,
    endDate: null,
  }
}

function expenses(now: Date): Expense[] {
  expenseCounter = 0
  const lastYear = (month: number, day: number) => new Date(now.getFullYear() - 1, month, day)
  const { sessions, packages } = seedIds
  const list = [
    // Recurring (business + personal)
    expense('Affitto studio', lastYear(0, 1), 65000, { kind: 'RECURRING' }),
    expense('Software gestionale', monthsAgo(now, 5), 2900, { kind: 'RECURRING' }),
    expense('Abbonamento telefono', monthsAgo(now, 8), 1500, { kind: 'RECURRING', personal: true }),
    // One-time, current period
    expense('Tappetini pilates', daysAgo(now, 3, 11), 18990),
    expense('Elastici e piccoli attrezzi', daysAgo(now, 12, 16), 6450),
    expense('Corso di aggiornamento', monthsAgo(now, 1, 15), 35000),
    expense('Assicurazione RC professionale', monthsAgo(now, 2, 10), 24000),
    expense('Detersivi e igienizzanti', daysAgo(now, 1, 10), 2380),
    expense('Visita medico sportiva', monthsAgo(now, 3, 20), 8000, { personal: true }),
    expense('Abbigliamento tecnico', daysAgo(now, 8, 15), 7990, { personal: true }),
    // One-time, previous year
    expense('Kettlebell set', lastYear(10, 18), 21000),
    expense('Commercialista', lastYear(11, 5), 45000),
    expense('Stampa biglietti da visita', lastYear(8, 2), 3900),
    expense('Rinnovo dominio sito', lastYear(4, 9), 1990),
    // Automatic fees (read-only in the UI)
    expense('Commissione pagamento con carta', daysAgo(now, 2, 19), 95, {
      sourceKey: `expense:fee:session:${sessions.fee}:${sessions.participant}`,
    }),
    expense('Commissione pagamento pacchetto', daysAgo(now, 12, 17), 450, {
      sourceKey: `expense:fee:package:${packages.fee}`,
    }),
  ]
  return list.sort((a, b) => b.date.localeCompare(a.date))
}

// ---- Agenda, packages, courses ----

type Business = Pick<
  MockDb,
  'packages' | 'sessions' | 'participants' | 'unavailabilities' | 'courses' | 'courseParticipants'
>

interface PersonSeed {
  clientId: string
  /** Single lesson price; package participants are always 0. */
  priceCents?: number
  packageId?: string
  method?: PaymentMethod
  paid?: boolean
  black?: boolean
}

interface PackageSeed {
  id: string
  clientId: string
  serviceId: string
  kind: PackageKind
  purchased: Date
  priceCents: number
  method: PaymentMethod
  capacity?: number
  /** Last usable day (stored as `T23:59:59`). */
  lastDay?: Date
  black?: boolean
  notes?: string
  legacy?: boolean
}

const hexId = (prefix: string, n: number) => `${prefix}${n.toString(16).padStart(12, '0')}`

function business(now: Date): Business {
  const { clients: c, services: s, packages: p, sessions: id } = seedIds
  const state: Business = {
    packages: [],
    sessions: [],
    participants: [],
    unavailabilities: [],
    courses: [],
    courseParticipants: [],
  }
  let sessionCounter = 0x100
  let participantCounter = 0x100
  const nextSessionId = () => hexId('5e550000-0000-4000-8000-', (sessionCounter += 1))
  const nextParticipantId = () => hexId('9a710000-0000-4000-8000-', (participantCounter += 1))

  const addPackage = (seed: PackageSeed) => {
    state.packages.push({
      id: seed.id,
      clientId: seed.clientId,
      serviceId: seed.serviceId,
      purchasedOn: ldt(seed.purchased),
      priceCents: seed.priceCents,
      capacity: seed.capacity ?? 10,
      expiresOn: seed.lastDay ? endOfDayLocalDateTime(seed.lastDay) : null,
      notes: seed.notes ?? '',
      paymentMethod: seed.method,
      invoiceDate: null,
      black: seed.black ?? false,
      kind: seed.kind,
      paid: true,
      ...(seed.legacy ? { inLegacyHistory: true } : {}),
    })
  }

  const addSession = (
    sessionId: string,
    start: Date,
    durationMinutes: number,
    serviceId: string | null,
    status: SessionStatus,
    people: PersonSeed[],
    options: { notes?: string; courseId?: string; legacy?: boolean } = {},
  ) => {
    state.sessions.push({
      id: sessionId,
      startDate: ldt(start),
      durationMinutes,
      serviceId,
      courseId: options.courseId ?? null,
      notes: options.notes ?? '',
      status,
      invoiceDate: null,
      ...(options.legacy ? { inLegacyHistory: true } : {}),
    })
    for (const person of people) {
      const method = person.method ?? 'CASH'
      state.participants.push({
        id: nextParticipantId(),
        sessionId,
        clientId: person.clientId,
        priceCents: person.packageId ? 0 : (person.priceCents ?? 0),
        packageId: person.packageId ?? null,
        paymentMethod: method,
        paid: person.paid ?? false,
        black: person.packageId ? false : (person.black ?? defaultsToBlack(method)),
      })
    }
  }

  // Packages
  const giuliaPurchase = daysAgo(now, 40, 10)
  const matteoPurchase = daysAgo(now, 20, 10)
  addPackage({
    id: p.martina,
    clientId: c.martina,
    serviceId: s.personal,
    kind: 'LESSONS',
    purchased: daysAgo(now, 60, 17),
    priceCents: 40000,
    method: 'CARD',
    capacity: 10,
    legacy: true,
  })
  addPackage({
    id: p.sofia,
    clientId: c.sofia,
    serviceId: s.pilates,
    kind: 'LESSONS',
    purchased: daysAgo(now, 12, 17),
    priceCents: 25000,
    method: 'CARD',
    capacity: 5,
    legacy: true,
  })
  addPackage({
    id: p.giulia,
    clientId: c.giulia,
    serviceId: s.pilates,
    kind: 'TIME',
    purchased: giuliaPurchase,
    priceCents: 30000,
    method: 'TRANSFER',
    lastDay: addMonthsLocal(giuliaPurchase, 3),
  })
  addPackage({
    id: p.matteo,
    clientId: c.matteo,
    serviceId: s.pilates,
    kind: 'TIME',
    purchased: matteoPurchase,
    priceCents: 12000,
    method: 'CASH',
    lastDay: addMonthsLocal(matteoPurchase, 1),
    black: true,
  })
  addPackage({
    id: p.niccolo,
    clientId: c.niccolo,
    serviceId: s.postural,
    kind: 'LESSONS',
    purchased: daysAgo(now, 100, 11),
    priceCents: 20000,
    method: 'CASH',
    capacity: 5,
    lastDay: daysAgo(now, 10, 0),
    black: true,
  })
  addPackage({
    id: p.andrea,
    clientId: c.andrea,
    serviceId: s.personal,
    kind: 'LESSONS',
    purchased: daysAgo(now, 70, 11),
    priceCents: 22500,
    method: 'CARD',
    capacity: 5,
  })
  addPackage({
    id: p.federica,
    clientId: c.federica,
    serviceId: s.postural,
    kind: 'LESSONS',
    purchased: daysAgo(now, 30, 11),
    priceCents: 38000,
    method: 'TRANSFER',
    capacity: 10,
    notes: 'Rinnovo del pacchetto annuale.',
  })

  // Completed package uses (credits are derived from these)
  for (const days of [50, 40, 30, 20]) {
    addSession(nextSessionId(), daysAgo(now, days, 18), 60, s.personal, 'COMPLETED', [
      { clientId: c.martina, packageId: p.martina },
    ])
  }
  for (const days of [80, 60]) {
    addSession(nextSessionId(), daysAgo(now, days, 11), 45, s.postural, 'COMPLETED', [
      { clientId: c.niccolo, packageId: p.niccolo },
    ])
  }
  for (const days of [65, 55, 45, 35, 25]) {
    addSession(nextSessionId(), daysAgo(now, days, 8), 60, s.personal, 'COMPLETED', [
      { clientId: c.andrea, packageId: p.andrea },
    ])
  }
  addSession(id.sofiaCompleted, daysAgo(now, 5, 10), 50, s.pilates, 'COMPLETED', [
    { clientId: c.sofia, packageId: p.sofia },
  ])

  // Martina's single lessons already in her legacy history ("Lezione completata", unpaid)
  for (const [sessionId, days] of [
    [id.martinaLegacy6, 6],
    [id.martinaLegacy2, 2],
  ] as const) {
    addSession(
      sessionId,
      daysAgo(now, days, 18),
      60,
      s.personal,
      'COMPLETED',
      [{ clientId: c.martina, priceCents: 5000 }],
      { legacy: true },
    )
  }

  // Past: no-show and the COMPLETED + PLANNED overlap (conflict badge)
  addSession(id.chiaraNoShow, daysAgo(now, 3, 10), 60, s.personal, 'NO_SHOW', [
    { clientId: c.chiara, priceCents: 5000 },
  ])
  addSession(id.conflictCompleted, daysAgo(now, 1, 10), 45, s.postural, 'COMPLETED', [
    { clientId: c.federica, packageId: p.federica },
  ])
  addSession(id.conflictPlanned, daysAgo(now, 1, 10, 30), 60, s.personal, 'PLANNED', [
    { clientId: c.lorenzo, priceCents: 5000 },
  ])

  // Today and the next days
  addSession(id.martinaToday, daysAgo(now, 0, 9), 60, s.personal, 'PLANNED', [
    { clientId: c.martina, packageId: p.martina },
  ])
  addSession(id.lorenzoProvisional, daysAgo(now, 0, 11), 60, s.personal, 'PROVISIONAL', [
    { clientId: c.lorenzo, priceCents: 5000, method: 'CARD' },
  ])
  addSession(id.andreaExhausted, daysAgo(now, 0, 12, 30), 60, s.personal, 'PLANNED', [
    { clientId: c.andrea, packageId: p.andrea },
  ])
  addSession(
    id.groupToday,
    daysAgo(now, 0, 17),
    50,
    s.pilates,
    'PLANNED',
    [
      { clientId: c.giulia, packageId: p.giulia },
      { clientId: c.matteo, packageId: p.matteo },
      { clientId: c.elena, priceCents: 1500, method: 'CASH' },
    ],
    { notes: 'Portare gli elastici nuovi.' },
  )
  addSession(id.beatriceCancelled, daysAgo(now, -1, 10), 50, s.pilates, 'CANCELLED', [
    { clientId: c.beatrice, priceCents: 4500 },
  ])
  addSession(id.chiaraPlanned, daysAgo(now, -2, 18), 60, s.personal, 'PLANNED', [
    { clientId: c.chiara, priceCents: 5000, method: 'CASH' },
  ])

  // Next week (Friday is "Ferie")
  const nextMonday = addDays(startOfWeekMonday(now), 7)
  const nextWeek = (offset: number, hour: number) => {
    const day = addDays(nextMonday, offset)
    return new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour, 0, 0)
  }
  addSession(id.sofiaNextWeek, nextWeek(0, 9), 50, s.pilates, 'PLANNED', [
    { clientId: c.sofia, packageId: p.sofia },
  ])
  addSession(id.federicaNextWeek, nextWeek(1, 10), 45, s.postural, 'PLANNED', [
    { clientId: c.federica, packageId: p.federica },
  ])
  addSession(id.martinaNextWeek, nextWeek(2, 18), 60, s.personal, 'PLANNED', [
    { clientId: c.martina, packageId: p.martina },
  ])
  addSession(id.elenaNextWeek, nextWeek(3, 9), 50, s.pilates, 'PROVISIONAL', [
    { clientId: c.elena, priceCents: 4500, method: 'TRANSFER' },
  ])

  // Unavailability
  const wednesday = addDays(startOfWeekMonday(now), 2)
  const nextFriday = addDays(nextMonday, 4)
  state.unavailabilities.push(
    {
      id: seedIds.unavailabilities.medical,
      startDate: ldt(
        new Date(wednesday.getFullYear(), wednesday.getMonth(), wednesday.getDate(), 14),
      ),
      endDate: ldt(
        new Date(wednesday.getFullYear(), wednesday.getMonth(), wednesday.getDate(), 16),
      ),
      reason: 'Visita medica',
      allDay: false,
      notes: '',
    },
    {
      id: seedIds.unavailabilities.holidays,
      startDate: ldt(nextFriday),
      endDate: ldt(addDays(nextFriday, 1)),
      reason: 'Ferie',
      allDay: true,
      notes: '',
    },
  )

  // Courses: templates, enrollments and occurrences −3 … +4 weeks
  const { courses: co, courseParticipants: cp } = seedIds
  state.courses.push(
    {
      id: co.pilates,
      name: 'Pilates di gruppo',
      weekday: 2,
      startTime: '19:00:00',
      durationMinutes: 60,
      maxCapacity: 8,
      location: 'Sala grande',
      serviceId: s.pilates,
      active: true,
      notes: 'Livello misto, portare il tappetino.',
    },
    {
      id: co.postura,
      name: 'Postura in gruppo',
      weekday: 4,
      startTime: '12:00:00',
      durationMinutes: 45,
      maxCapacity: 6,
      location: 'Sala piccola',
      serviceId: s.postural,
      active: false,
      notes: '',
    },
  )
  state.courseParticipants.push(
    {
      id: cp.giulia,
      courseId: co.pilates,
      clientId: c.giulia,
      joinedOn: ldt(giuliaPurchase),
      packageId: p.giulia,
      active: true,
      notes: '',
    },
    {
      id: cp.matteo,
      courseId: co.pilates,
      clientId: c.matteo,
      joinedOn: ldt(matteoPurchase),
      packageId: p.matteo,
      active: true,
      notes: '',
    },
    {
      id: cp.niccolo,
      courseId: co.postura,
      clientId: c.niccolo,
      joinedOn: ldt(daysAgo(now, 100, 11)),
      packageId: p.niccolo,
      active: false,
      notes: '',
    },
  )
  const thisMonday = startOfWeekMonday(now)
  for (const course of state.courses) {
    const [hour = 0, minute = 0] = course.startTime.split(':').map(Number)
    for (let week = -3; week <= 4; week += 1) {
      const day = addDays(thisMonday, week * 7 + course.weekday - 1)
      const start = new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour, minute, 0)
      const past = start.getTime() < now.getTime()
      const status: SessionStatus = past ? 'COMPLETED' : course.active ? 'PLANNED' : 'CANCELLED'
      const people = state.courseParticipants
        .filter((enrollment) => enrollment.courseId === course.id && enrollment.active)
        .filter((enrollment) => {
          const pkg = state.packages.find((candidate) => candidate.id === enrollment.packageId)
          return (
            !!pkg &&
            pkg.purchasedOn <= ldt(start) &&
            (pkg.expiresOn === null || pkg.expiresOn >= ldt(start))
          )
        })
        .map((enrollment) => ({
          clientId: enrollment.clientId,
          packageId: enrollment.packageId ?? undefined,
        }))
      addSession(nextSessionId(), start, course.durationMinutes, course.serviceId, status, people, {
        courseId: course.id,
      })
    }
  }

  return state
}

function studiosAndAccounts(now: Date): Pick<MockDb, 'studios' | 'accounts'> {
  const createdAt = formatLocalDateTime(addDays(now, -120))
  const { studios, accounts } = seedIds.adminArea
  const studio = (id: string, name: string, active: boolean) => ({
    id,
    name,
    timeZone: 'Europe/Rome',
    active,
    createdAt,
  })
  const account = (
    id: string,
    studioId: string,
    email: string,
    displayName: string,
    role: 'admin' | 'user',
    active: boolean,
  ) => ({
    id,
    studioId,
    email,
    displayName,
    role,
    active,
    mustChangePassword: false,
    temporaryPasswordExpiresAt: null,
    createdAt,
    password: null,
  })
  return {
    studios: [
      studio(studios.paola, 'Studio Paola', true),
      studio(studios.palestra, 'Palestra Centro', true),
      studio(studios.dismesso, 'Studio Dismesso', false),
    ],
    accounts: [
      account(accounts.paola, studios.paola, 'paola@studio.it', 'Paola', 'admin', true),
      account(accounts.luca, studios.palestra, 'luca@palestra.it', 'Luca Ferri', 'user', true),
      account(accounts.marta, studios.palestra, 'marta@palestra.it', 'Marta Greco', 'user', false),
    ],
  }
}

/** A fresh seeded database. */
export function createSeed(now: Date = new Date()): MockDb {
  return {
    ...studiosAndAccounts(now),
    clients: clients(now),
    services: services(),
    expenses: expenses(now),
    ...business(now),
    notificationPreferences: {
      lessonStart: { enabled: true, minutesBefore: 15 },
      dailySummary: { enabled: true, time: '07:30', includeAmount: true },
    },
    pushSubscriptions: [],
  }
}
