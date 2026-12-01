import {
  createAdminAccount,
  createAdminStudio,
  deactivateAdminAccount,
  deactivateAdminStudio,
  listAdminAccounts,
  listAdminStudios,
  reactivateAdminAccount,
  reactivateAdminStudio,
  resetAdminAccountPassword,
  updateAdminAccount,
  updateAdminStudio,
} from '@/api/admin'
import { changePassword, login } from '@/api/auth'
import { ApiRequestError } from '@/api/http'
import { listClients } from '@/api/clients'
import { getDb } from '@/mocks/db'
import { generateTemporaryPassword } from '@/mocks/handlers/admin'
import { seedIds } from '@/mocks/seed'
import { signIn } from '@/test/utils'

const { studios, accounts } = seedIds.adminArea

async function failure(promise: Promise<unknown>): Promise<ApiRequestError> {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  )
  expect(error).toBeInstanceOf(ApiRequestError)
  return error as ApiRequestError
}

beforeEach(() => {
  signIn(3600, { accountId: accounts.paola })
})

describe('admin mock: access', () => {
  it('answers 403 to a user account and 401 without a session', async () => {
    signIn(3600, { role: 'user', accountId: accounts.luca })
    expect((await failure(listAdminAccounts())).status).toBe(403)
    expect((await failure(listAdminStudios())).status).toBe(403)
    localStorage.clear()
    expect((await failure(listAdminAccounts())).status).toBe(401)
  })

  it('refuses every other endpoint to a temporary-password token (403 code)', async () => {
    signIn(3600, { mustChangePassword: true, accountId: accounts.paola })
    const error = await failure(listClients('active'))
    expect(error.status).toBe(403)
    expect(error.code).toBe('PASSWORD_CHANGE_REQUIRED')
  })
})

describe('admin mock: accounts', () => {
  it('lists every account (default status all) sorted by name, with the studio', async () => {
    const list = await listAdminAccounts()
    expect(list.map((a) => a.displayName)).toEqual(['Luca Ferri', 'Marta Greco', 'Paola'])
    expect(list.find((a) => a.displayName === 'Marta Greco')).toMatchObject({
      active: false,
      studioName: 'Palestra Centro',
    })
    expect(list.every((a) => !('password' in a))).toBe(true)
  })

  it('filters by status, role, studio and text', async () => {
    expect((await listAdminAccounts({ status: 'active' })).map((a) => a.displayName)).toEqual([
      'Luca Ferri',
      'Paola',
    ])
    expect((await listAdminAccounts({ status: 'inactive' })).map((a) => a.displayName)).toEqual([
      'Marta Greco',
    ])
    expect((await listAdminAccounts({ role: 'admin' })).map((a) => a.displayName)).toEqual([
      'Paola',
    ])
    expect((await listAdminAccounts({ studioId: studios.palestra })).length).toBe(2)
    expect((await listAdminAccounts({ q: 'CENTRO' })).length).toBe(2)
  })

  it('creates an account with a generated temporary password, change forced', async () => {
    const created = await createAdminAccount({
      email: ' Nuovo@Studio.it ',
      displayName: ' Nuovo Utente ',
      studioId: studios.palestra,
    })
    expect(created.temporaryPassword).toMatch(/^[A-HJKMNP-Za-km-z2-9]{12}$/)
    expect(created.account).toMatchObject({
      email: 'Nuovo@Studio.it',
      displayName: 'Nuovo Utente',
      role: 'user',
      active: true,
      mustChangePassword: true,
      studioName: 'Palestra Centro',
    })
    expect(created.account.temporaryPasswordExpiresAt).toBe(created.temporaryPasswordExpiresAt)
    expect(JSON.stringify(created.account)).not.toContain(created.temporaryPassword)
    // The new account can log in only with the temporary password, and must change it.
    const rejected = await failure(login({ email: 'nuovo@studio.it', password: 'sbagliata' }))
    expect(rejected.status).toBe(401)
    const token = await login({ email: 'nuovo@studio.it', password: created.temporaryPassword })
    expect(token).toMatchObject({ mustChangePassword: true, role: 'user' })
  })

  it('creates the studio together with the account when given a studio name', async () => {
    const created = await createAdminAccount({
      email: 'solo@nuovostudio.it',
      displayName: 'Solo',
      studioName: ' Nuovo Studio ',
      role: 'admin',
    })
    expect(created.account).toMatchObject({ studioName: 'Nuovo Studio', role: 'admin' })
    expect((await listAdminStudios('all')).map((s) => s.name)).toContain('Nuovo Studio')
  })

  it('validates input: 400 for blank name, bad email, bad role, studioId/studioName both or none', async () => {
    const draft = { email: 'x@y.it', displayName: 'X', studioId: studios.paola }
    expect(
      (await failure(createAdminAccount({ ...draft, displayName: ' ' }))).details.join(),
    ).toContain('displayName: must not be blank')
    expect((await failure(createAdminAccount({ ...draft, email: 'no' }))).status).toBe(400)
    expect((await failure(createAdminAccount({ ...draft, role: 'boss' as 'user' }))).status).toBe(
      400,
    )
    expect((await failure(createAdminAccount({ ...draft, studioName: 'Due' }))).status).toBe(400)
    const { studioId: _studioId, ...noStudio } = draft
    expect((await failure(createAdminAccount(noStudio))).status).toBe(400)
  })

  it('rejects a duplicate email (case-insensitive, trimmed) with EMAIL_TAKEN', async () => {
    const error = await failure(
      createAdminAccount({
        email: ' PAOLA@studio.IT ',
        displayName: 'Doppia',
        studioId: studios.paola,
      }),
    )
    expect(error).toMatchObject({ status: 409, code: 'EMAIL_TAKEN' })
  })

  it('refuses to create or move an account into an inactive studio', async () => {
    const create = await failure(
      createAdminAccount({ email: 'a@b.it', displayName: 'A', studioId: studios.dismesso }),
    )
    expect(create).toMatchObject({ status: 409, code: 'STUDIO_INACTIVE' })
    const move = await failure(
      updateAdminAccount(accounts.luca, {
        displayName: 'Luca Ferri',
        email: 'luca@palestra.it',
        role: 'user',
        studioId: studios.dismesso,
      }),
    )
    expect(move.code).toBe('STUDIO_INACTIVE')
  })

  it('edits name, email, role and studio; 404 for an unknown id', async () => {
    const updated = await updateAdminAccount(accounts.luca, {
      displayName: 'Luca F.',
      email: 'luca.f@studio.it',
      role: 'admin',
      studioId: studios.paola,
    })
    expect(updated).toMatchObject({
      displayName: 'Luca F.',
      role: 'admin',
      studioName: 'Studio Paola',
    })
    expect(
      (
        await failure(
          updateAdminAccount('ffffffff-0000-4000-8000-000000000000', {
            displayName: 'X',
            email: 'x@y.it',
            role: 'user',
            studioId: studios.paola,
          }),
        )
      ).status,
    ).toBe(404)
  })

  it('protects the admin: no self-demotion, self-deactivation or self-reset', async () => {
    const demote = await failure(
      updateAdminAccount(accounts.paola, {
        displayName: 'Paola',
        email: 'paola@studio.it',
        role: 'user',
        studioId: studios.paola,
      }),
    )
    expect(demote.code).toBe('SELF_DEMOTION')
    expect((await failure(deactivateAdminAccount(accounts.paola))).code).toBe('SELF_DEACTIVATION')
    expect((await failure(resetAdminAccountPassword(accounts.paola))).code).toBe('SELF_RESET')
    expect(getDb().accounts.find((a) => a.id === accounts.paola)).toMatchObject({
      active: true,
      role: 'admin',
    })
  })

  it('never lets the last active admin go (deactivate, demote); two admins can', async () => {
    // Acting as another admin account: Paola is the only active admin.
    signIn(3600, { accountId: accounts.luca })
    expect((await failure(deactivateAdminAccount(accounts.paola))).code).toBe('LAST_ADMIN')
    const demote = await failure(
      updateAdminAccount(accounts.paola, {
        displayName: 'Paola',
        email: 'paola@studio.it',
        role: 'user',
        studioId: studios.paola,
      }),
    )
    expect(demote.code).toBe('LAST_ADMIN')
    // With a second active admin the first one can be deactivated.
    await updateAdminAccount(accounts.luca, {
      displayName: 'Luca Ferri',
      email: 'luca@palestra.it',
      role: 'admin',
      studioId: studios.palestra,
    })
    expect((await deactivateAdminAccount(accounts.paola)).active).toBe(false)
  })

  it('deactivates (idempotent) and reactivates; a deactivated account cannot log in', async () => {
    const off = await deactivateAdminAccount(accounts.luca)
    expect(off.active).toBe(false)
    expect((await deactivateAdminAccount(accounts.luca)).active).toBe(false)
    expect((await failure(login({ email: 'luca@palestra.it', password: 'x' }))).status).toBe(401)
    const on = await reactivateAdminAccount(accounts.luca)
    expect(on.active).toBe(true)
    expect((await login({ email: 'luca@palestra.it', password: 'x' })).role).toBe('user')
  })

  it('does not reactivate an account of an inactive studio', async () => {
    await deactivateAdminStudio(studios.palestra)
    expect((await failure(reactivateAdminAccount(accounts.marta))).code).toBe('STUDIO_INACTIVE')
  })

  it('resets the password: new secret, change forced, old one rejected; not for inactive accounts', async () => {
    const reset = await resetAdminAccountPassword(accounts.luca)
    expect(reset.temporaryPassword).toHaveLength(12)
    const account = (await listAdminAccounts()).find((a) => a.id === accounts.luca)
    expect(account).toMatchObject({
      mustChangePassword: true,
      temporaryPasswordExpiresAt: reset.temporaryPasswordExpiresAt,
    })
    expect((await failure(login({ email: 'luca@palestra.it', password: 'vecchia' }))).status).toBe(
      401,
    )
    expect(
      (await login({ email: 'luca@palestra.it', password: reset.temporaryPassword }))
        .mustChangePassword,
    ).toBe(true)
    expect((await failure(resetAdminAccountPassword(accounts.marta))).code).toBe('ACCOUNT_INACTIVE')
  })

  it('answers TEMP_PASSWORD_EXPIRED for an expired temporary password', async () => {
    const reset = await resetAdminAccountPassword(accounts.luca)
    const stored = getDb().accounts.find((a) => a.id === accounts.luca)
    if (stored) stored.temporaryPasswordExpiresAt = '2000-01-01T00:00:00'
    const error = await failure(
      login({ email: 'luca@palestra.it', password: reset.temporaryPassword }),
    )
    expect(error).toMatchObject({ status: 401, code: 'TEMP_PASSWORD_EXPIRED' })
  })

  it('generates 12-character passwords without look-alike glyphs', () => {
    const seen = new Set<string>()
    for (let i = 0; i < 200; i += 1) {
      const password = generateTemporaryPassword()
      expect(password).toMatch(/^[A-HJKMNP-Za-km-z2-9]{12}$/)
      seen.add(password)
    }
    expect(seen.size).toBe(200)
  })
})

describe('admin mock: first access', () => {
  it('change-password with the temporary password returns a clean token', async () => {
    const created = await createAdminAccount({
      email: 'primo@studio.it',
      displayName: 'Primo',
      studioId: studios.paola,
    })
    const first = await login({ email: 'primo@studio.it', password: created.temporaryPassword })
    signIn(3600, {
      accountId: created.account.id,
      mustChangePassword: true,
      role: 'user',
      displayName: 'Primo',
    })
    expect(first.mustChangePassword).toBe(true)
    const same = await failure(
      changePassword({
        currentPassword: created.temporaryPassword,
        newPassword: created.temporaryPassword,
      }),
    )
    expect(same.status).toBe(400)
    const token = await changePassword({
      currentPassword: created.temporaryPassword,
      newPassword: 'la-mia-password',
    })
    expect(token).toMatchObject({ mustChangePassword: false, displayName: 'Primo' })
    expect(
      (await failure(login({ email: 'primo@studio.it', password: created.temporaryPassword })))
        .status,
    ).toBe(401)
    expect(
      (await login({ email: 'primo@studio.it', password: 'la-mia-password' })).mustChangePassword,
    ).toBe(false)
  })

  it('refuses a wrong current password with 400', async () => {
    signIn(3600, { accountId: accounts.paola })
    // Demo account accepts any current password until it sets one.
    await changePassword({ currentPassword: 'qualsiasi', newPassword: 'nuovapassword' })
    const error = await failure(
      changePassword({ currentPassword: 'sbagliata', newPassword: 'ancoraaltra1' }),
    )
    expect(error.status).toBe(400)
  })
})

describe('admin mock: studios', () => {
  it('lists active studios by default; status all|inactive show the rest, with counters', async () => {
    expect((await listAdminStudios()).map((s) => s.name)).toEqual([
      'Palestra Centro',
      'Studio Paola',
    ])
    expect((await listAdminStudios('inactive')).map((s) => s.name)).toEqual(['Studio Dismesso'])
    const all = await listAdminStudios('all')
    expect(all).toHaveLength(3)
    expect(all.find((s) => s.name === 'Palestra Centro')).toMatchObject({
      accountCount: 2,
      activeAccountCount: 1,
    })
  })

  it('creates (default zone) and edits a studio; rejects blank name and invalid zone', async () => {
    const created = await createAdminStudio({ name: ' Nuovo ' })
    expect(created).toMatchObject({ name: 'Nuovo', timeZone: 'Europe/Rome', active: true })
    const updated = await updateAdminStudio(created.id, {
      name: 'Nuovo 2',
      timeZone: 'America/New_York',
    })
    expect(updated).toMatchObject({ name: 'Nuovo 2', timeZone: 'America/New_York' })
    expect((await failure(createAdminStudio({ name: ' ' }))).status).toBe(400)
    expect(
      (await failure(createAdminStudio({ name: 'X', timeZone: 'Marte/Olympus' }))).status,
    ).toBe(400)
    expect(
      (await failure(updateAdminStudio('ffffffff-0000-4000-8000-000000000000', { name: 'X' })))
        .status,
    ).toBe(404)
  })

  it('deactivates and reactivates a studio (idempotent), not the admin’s own', async () => {
    expect((await failure(deactivateAdminStudio(studios.paola))).code).toBe('SELF_DEACTIVATION')
    expect((await deactivateAdminStudio(studios.palestra)).active).toBe(false)
    expect((await deactivateAdminStudio(studios.palestra)).active).toBe(false)
    expect((await failure(login({ email: 'luca@palestra.it', password: 'x' }))).status).toBe(401)
    expect((await reactivateAdminStudio(studios.palestra)).active).toBe(true)
    expect((await login({ email: 'luca@palestra.it', password: 'x' })).role).toBe('user')
  })

  it('never deactivates the studio that holds the last active admin', async () => {
    signIn(3600, { accountId: accounts.luca })
    expect((await failure(deactivateAdminStudio(studios.paola))).code).toBe('LAST_ADMIN')
  })
})
