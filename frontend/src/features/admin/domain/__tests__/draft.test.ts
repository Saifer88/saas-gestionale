import type { AdminAccount } from '@/api/types'
import {
  buildAccountCreate,
  buildAccountUpdate,
  buildStudioDraft,
  initialAccountValues,
  initialStudioValues,
  isValidTimeZone,
  NEW_STUDIO,
  validateAccount,
  validateStudio,
  type AccountFormValues,
} from '../draft'

const values = (overrides: Partial<AccountFormValues> = {}): AccountFormValues => ({
  displayName: ' Anna Rossi ',
  email: ' anna@studio.it ',
  role: 'user',
  studioChoice: 'studio-1',
  studioName: '',
  ...overrides,
})

describe('account draft', () => {
  it('validates name, email format and studio', () => {
    expect(validateAccount(values())).toEqual({})
    expect(validateAccount(values({ displayName: '  ', email: '' }))).toEqual({
      displayName: 'nameRequired',
      email: 'emailRequired',
    })
    expect(validateAccount(values({ email: 'anna@studio' }))).toEqual({ email: 'emailInvalid' })
    expect(validateAccount(values({ studioChoice: '' }))).toEqual({
      studioChoice: 'studioRequired',
    })
  })

  it('requires the name of a new studio only when creating one', () => {
    expect(validateAccount(values({ studioChoice: NEW_STUDIO, studioName: ' ' }))).toEqual({
      studioName: 'studioRequired',
    })
    expect(validateAccount(values({ studioChoice: NEW_STUDIO, studioName: 'Nuovo' }))).toEqual({})
  })

  it('creates with studioId XOR studioName, trimmed', () => {
    expect(buildAccountCreate(values())).toEqual({
      email: 'anna@studio.it',
      displayName: 'Anna Rossi',
      role: 'user',
      studioId: 'studio-1',
    })
    const withNewStudio = buildAccountCreate(
      values({ studioChoice: NEW_STUDIO, studioName: ' Palestra Sud ', role: 'admin' }),
    )
    expect(withNewStudio).toEqual({
      email: 'anna@studio.it',
      displayName: 'Anna Rossi',
      role: 'admin',
      studioName: 'Palestra Sud',
    })
    expect(withNewStudio).not.toHaveProperty('studioId')
  })

  it('updates with name, email, role and studio', () => {
    expect(buildAccountUpdate(values({ role: 'admin' }))).toEqual({
      email: 'anna@studio.it',
      displayName: 'Anna Rossi',
      role: 'admin',
      studioId: 'studio-1',
    })
  })

  it('starts from the account, or from the first studio for a new one', () => {
    expect(initialAccountValues(undefined, 'studio-9')).toMatchObject({
      role: 'user',
      studioChoice: 'studio-9',
      displayName: '',
    })
    const account = {
      displayName: 'Luca',
      email: 'luca@x.it',
      role: 'admin',
      studioId: 'studio-3',
    } as AdminAccount
    expect(initialAccountValues(account)).toEqual({
      displayName: 'Luca',
      email: 'luca@x.it',
      role: 'admin',
      studioChoice: 'studio-3',
      studioName: '',
    })
  })
})

describe('studio draft', () => {
  it('defaults to Europe/Rome and validates name and IANA zone', () => {
    expect(initialStudioValues(undefined)).toEqual({ name: '', timeZone: 'Europe/Rome' })
    expect(validateStudio({ name: 'Studio', timeZone: 'Europe/Rome' })).toEqual({})
    expect(validateStudio({ name: ' ', timeZone: 'Marte/Olympus' })).toEqual({
      name: 'nameRequired',
      timeZone: 'timeZoneInvalid',
    })
    expect(isValidTimeZone('America/New_York')).toBe(true)
    expect(buildStudioDraft({ name: ' Studio ', timeZone: ' Europe/Rome ' })).toEqual({
      name: 'Studio',
      timeZone: 'Europe/Rome',
    })
  })
})
