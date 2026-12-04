import type { ClientDetail } from '@/api/types'
import i18n from '@/i18n'
import {
  clientDraftSchema,
  ClientDraftError,
  detailToDraft,
  draftIssues,
  emptyDraft,
  isValidEmail,
  normalizeDraft,
  toDraftDto,
  validateDraft,
  type ClientDraftErrorCode,
  type ClientFormValues,
} from '../draft'

function draft(overrides: Partial<ClientFormValues> = {}): ClientFormValues {
  return { ...emptyDraft('2025-03-12'), firstName: 'Anna', lastName: 'Rossi', ...overrides }
}

function codeOf(values: ClientFormValues): ClientDraftErrorCode | null {
  try {
    validateDraft(values)
    return null
  } catch (error) {
    if (error instanceof ClientDraftError) return error.code
    throw error
  }
}

describe('ClientDraft.validated() port', () => {
  it('normalises spaces, trims, lower-cases email and upper-cases the tax code', () => {
    const result = normalizeDraft(
      draft({
        firstName: '  Anna   Maria ',
        lastName: "\tD'Angelo ",
        phone: ' +39  333\n123 ',
        email: '  Anna.Rossi@Example.IT ',
        taxCode: ' rssnna90a41f205x ',
        billingAddress: '\n Via Roma 1\n70121 Bari  ',
        notes: '  nota  ',
        anamnesis: ' [] ',
        physicalAnalysis: ' ok ',
      }),
    )
    expect(result).toMatchObject({
      firstName: 'Anna Maria',
      lastName: "D'Angelo",
      phone: '+39 333 123',
      email: 'anna.rossi@example.it',
      taxCode: 'RSSNNA90A41F205X',
      billingAddress: 'Via Roma 1\n70121 Bari',
      notes: 'nota',
      anamnesis: '[]',
      physicalAnalysis: 'ok',
    })
  })

  it('requires both names', () => {
    expect(codeOf(draft({ firstName: '   ' }))).toBe('missingName')
    expect(codeOf(draft({ lastName: '' }))).toBe('missingName')
    expect(codeOf(draft())).toBeNull()
  })

  it('accepts an empty email and rejects invalid ones', () => {
    expect(codeOf(draft({ email: '' }))).toBeNull()
    expect(codeOf(draft({ email: 'anna@' }))).toBe('invalidEmail')
  })

  it('requires a valid start date', () => {
    expect(codeOf(draft({ joinedOn: '' }))).toBe('invalidDate')
    expect(codeOf(draft({ joinedOn: '2025-02-30' }))).toBe('invalidDate')
  })

  it('rejects a rate without a service', () => {
    expect(codeOf(draft({ preferredRateId: 'r1' }))).toBe('invalidPreference')
    expect(codeOf(draft({ preferredServiceId: 's1', preferredRateId: 'r1' }))).toBeNull()
  })

  it('reports the first failing rule in Swift order', () => {
    expect(codeOf(draft({ firstName: '', email: 'x', joinedOn: '' }))).toBe('missingName')
    expect(codeOf(draft({ email: 'x', joinedOn: '' }))).toBe('invalidEmail')
    expect(draftIssues(normalizeDraft(draft({ firstName: '', lastName: '' })))).toEqual([
      { code: 'missingName', field: 'firstName' },
      { code: 'missingName', field: 'lastName' },
    ])
  })

  it('has the Swift message for every error', () => {
    const t = i18n.getFixedT('it', 'clients')
    expect(t('validation.missingName')).toBe('Inserisci sia il nome sia il cognome.')
    expect(t('validation.invalidEmail')).toBe(
      'Inserisci un indirizzo email valido oppure lascia il campo vuoto.',
    )
    expect(t('validation.invalidDate')).toBe('Inserisci una data di inizio rapporto valida.')
    expect(t('validation.invalidPreference')).toBe(
      'Seleziona un servizio attivo e una sua tariffa valida, oppure rimuovi le preferenze.',
    )
  })
})

describe('isValidEmail port', () => {
  it.each([
    'anna@example.it',
    'anna.rossi+tag@studio-paola.example.com',
    'a@b.c',
    'niccolò@dominio.it',
    'anna@dominiò.it',
  ])('accepts %s', (email) => {
    expect(isValidEmail(email)).toBe(true)
  })

  it.each([
    'anna',
    'anna@',
    '@example.it',
    'anna@@example.it',
    'an@na@example.it',
    'anna@example',
    'anna@example.',
    'anna@.example.it',
    'anna@-example.it',
    'anna@example-.it',
    'anna@exa_mple.it',
    '.anna@example.it',
    'anna.@example.it',
    'an..na@example.it',
    'an na@example.it',
    'anna@exam ple.it',
    'an"na@example.it',
    'an(na@example.it',
    'an,na@example.it',
    'an:na@example.it',
    'an;na@example.it',
    'an<na@example.it',
    'an[na@example.it',
    'an\\na@example.it',
    'an\u0007na@example.it',
  ])('rejects %j', (email) => {
    expect(isValidEmail(email)).toBe(false)
  })
})

describe('draft ↔ HTTP', () => {
  const detail = {
    id: 'c1',
    firstName: 'Anna',
    lastName: 'Rossi',
    phone: '333',
    email: 'anna@example.it',
    taxCode: 'RSS',
    billingAddress: 'Via Roma',
    birthDate: '1990-01-01',
    notes: 'n',
    anamnesis: '[]',
    physicalAnalysis: 'p',
    preferredServiceId: 's1',
    preferredRateId: 'r1',
    preferredPackageId: null,
    preferredTime: null,
    preferredDurationMinutes: null,
    preferredPriceCents: null,
    lastAppointmentServiceId: null,
    preferredPaymentMethod: 'CASH',
    joinedOn: '2024-05-06T00:00:00',
    createdAt: '2024-05-06T09:00:00',
    updatedAt: '2024-05-06T09:00:00',
    archived: false,
    balanceCents: 0,
    history: [],
    revision: 0,
    unpaidLessonCount: 0,
  } satisfies ClientDetail

  it('maps a detail to form values (joinedOn as a date)', () => {
    expect(detailToDraft(detail)).toEqual({
      firstName: 'Anna',
      lastName: 'Rossi',
      phone: '333',
      email: 'anna@example.it',
      taxCode: 'RSS',
      billingAddress: 'Via Roma',
      birthDate: '1990-01-01',
      notes: 'n',
      anamnesis: '[]',
      physicalAnalysis: 'p',
      preferredServiceId: 's1',
      preferredRateId: 'r1',
      joinedOn: '2024-05-06',
    })
  })

  it('sends "" for cleared strings, null for unset birth date/preferences', () => {
    const body = toDraftDto({ ...detailToDraft(detail), phone: '', birthDate: null })
    expect(body.phone).toBe('')
    expect(body.birthDate).toBeNull()
    expect(body.joinedOn).toBe('2024-05-06T00:00:00')
    expect(toDraftDto(draft()).preferredServiceId).toBeNull()
    expect(Object.values(toDraftDto(draft()))).not.toContain(undefined)
  })

  it('schema reports issues as codes and outputs normalised values', () => {
    const invalid = clientDraftSchema.safeParse(draft({ firstName: ' ', email: 'x@' }))
    expect(invalid.success).toBe(false)
    expect(invalid.error?.issues.map((issue) => [issue.path.join('.'), issue.message])).toEqual([
      ['firstName', 'missingName'],
      ['email', 'invalidEmail'],
    ])
    const valid = clientDraftSchema.safeParse(draft({ email: ' A@B.IT ' }))
    expect(valid.data?.email).toBe('a@b.it')
  })
})
