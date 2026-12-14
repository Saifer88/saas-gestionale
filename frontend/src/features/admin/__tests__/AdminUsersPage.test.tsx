import { File as NodeFile } from 'node:buffer'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { routes } from '@/app/router'
import { getDb } from '@/mocks/db'
import { server } from '@/mocks/node'
import { pickOption } from '@/test/select'
import { renderRoutes, signIn } from '@/test/utils'
import { accounts, renderAdmin, studios } from './helpers'

vi.setConfig({ testTimeout: 20_000 })

const rowNames = () =>
  screen
    .queryAllByTestId('account-row')
    .map((row) => within(row).getByRole('heading', { level: 3, hidden: true }).textContent)

const studioNames = () =>
  screen
    .queryAllByTestId('studio-row')
    .map((row) => within(row).getByRole('heading', { level: 3, hidden: true }).textContent)

const accountRow = (name: string) => {
  const row = screen
    .getAllByTestId('account-row')
    .find((item) => within(item).queryByRole('heading', { name, hidden: true }) !== null)
  if (!row) throw new Error(`no row ${name}`)
  return row
}

const studioRow = (name: string) => {
  const row = screen
    .getAllByTestId('studio-row')
    .find((item) => within(item).queryByRole('heading', { name, hidden: true }) !== null)
  if (!row) throw new Error(`no row ${name}`)
  return row
}

async function openMenu(user: ReturnType<typeof userEvent.setup>, row: HTMLElement, name: string) {
  await user.click(within(row).getByRole('button', { name: `Azioni per ${name}` }))
  return screen.findByRole('menu')
}

async function loaded() {
  await screen.findByRole('heading', { level: 1, name: 'Utenti e studi' })
  await waitFor(() => {
    expect(screen.queryAllByTestId('account-row').length).toBeGreaterThan(0)
  })
}

describe('AdminUsersPage: accounts', () => {
  it('lists every account by name, marks the admin and the deactivated ones', async () => {
    renderAdmin()
    await loaded()
    expect(rowNames()).toEqual(['Luca Ferri', 'Marta Greco', 'Paola'])
    expect(within(accountRow('Paola')).getByText('Tu')).toBeInTheDocument()
    expect(within(accountRow('Paola')).getByText('Amministratore')).toBeInTheDocument()
    expect(within(accountRow('Luca Ferri')).getByText('Operatore')).toBeInTheDocument()
    expect(within(accountRow('Luca Ferri')).getByText('Palestra Centro')).toBeInTheDocument()
    expect(within(accountRow('Marta Greco')).getByText('Disattivato')).toBeInTheDocument()
    expect(screen.getByText('3 utenti')).toBeInTheDocument()
  })

  it('filters by status and searches name, email and studio', async () => {
    const user = userEvent.setup()
    renderAdmin()
    await loaded()
    await user.click(screen.getByRole('radio', { name: 'Disattivati' }))
    expect(rowNames()).toEqual(['Marta Greco'])
    await user.click(screen.getByRole('radio', { name: 'Attivi' }))
    expect(rowNames()).toEqual(['Luca Ferri', 'Paola'])
    await user.click(screen.getByRole('radio', { name: 'Tutti' }))
    const search = screen.getByRole('searchbox', { name: 'Cerca utenti' })
    await user.type(search, 'CENTRO')
    expect(rowNames()).toEqual(['Luca Ferri', 'Marta Greco'])
    await user.clear(search)
    await user.type(search, 'paola@')
    expect(rowNames()).toEqual(['Paola'])
    await user.clear(search)
    await user.type(search, 'nessuno')
    expect(screen.getByText('Nessun risultato')).toBeInTheDocument()
  })

  it('creates an account, then shows the temporary password once with a copy action', async () => {
    const user = userEvent.setup()
    renderAdmin()
    await loaded()
    await user.click(screen.getByRole('button', { name: 'Nuovo utente' }))
    const sheet = await screen.findByRole('dialog', { name: 'Nuovo utente' })
    await within(sheet).findByLabelText('Nome')

    // Validation first.
    await user.click(within(sheet).getByRole('button', { name: 'Crea utente' }))
    expect(await within(sheet).findByText('Inserisci il nome.')).toBeInTheDocument()
    expect(within(sheet).getByText("Inserisci l'email.")).toBeInTheDocument()

    await user.type(within(sheet).getByLabelText('Nome'), 'Giulia Bianchi')
    await user.type(within(sheet).getByLabelText('Email'), 'giulia@palestra.it')
    await user.click(within(sheet).getByRole('button', { name: 'Crea utente' }))

    const dialog = await screen.findByRole('dialog', { name: 'Utente creato' })
    const password = within(dialog).getByTestId('temporary-password').textContent
    expect(password).toMatch(/^[A-HJKMNP-Za-km-z2-9]{12}$/)
    expect(within(dialog).getByText(/Non sarà più visibile/)).toBeInTheDocument()
    expect(within(dialog).getByText(/Valida fino al/)).toBeInTheDocument()
    // The new account is in the list behind (first studio: Palestra Centro).
    await waitFor(() => {
      expect(rowNames()).toContain('Giulia Bianchi')
    })

    await user.click(within(dialog).getByRole('button', { name: 'Copia password' }))
    expect(await navigator.clipboard.readText()).toBe(password)
    expect(await within(dialog).findByRole('button', { name: 'Copiata' })).toBeInTheDocument()

    // Escape does not dismiss it: only the explicit button does.
    await user.keyboard('{Escape}')
    expect(screen.getByRole('dialog', { name: 'Utente creato' })).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: /Ho copiato la password/ }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
    expect(screen.queryByText(password)).not.toBeInTheDocument()
  })

  it('creates an account together with a new studio', async () => {
    const user = userEvent.setup()
    renderAdmin()
    await loaded()
    await user.click(screen.getByRole('button', { name: 'Nuovo utente' }))
    const sheet = await screen.findByRole('dialog', { name: 'Nuovo utente' })
    await user.type(await within(sheet).findByLabelText('Nome'), 'Elena')
    await user.type(within(sheet).getByLabelText('Email'), 'elena@nuovo.it')
    await pickOption(user, within(sheet).getByLabelText('Studio'), 'Nuovo studio…')
    await user.click(within(sheet).getByRole('button', { name: 'Crea utente' }))
    expect(
      await within(sheet).findByText('Scegli uno studio o inserisci il nome del nuovo.'),
    ).toBeInTheDocument()
    await user.type(within(sheet).getByLabelText('Nome del nuovo studio'), 'Studio Elena')
    await user.click(within(sheet).getByRole('button', { name: 'Crea utente' }))
    await screen.findByRole('dialog', { name: 'Utente creato' })
    expect(getDb().studios.map((studio) => studio.name)).toContain('Studio Elena')
  })

  it('shows "email already used" on the email field', async () => {
    const user = userEvent.setup()
    renderAdmin()
    await loaded()
    await user.click(screen.getByRole('button', { name: 'Nuovo utente' }))
    const sheet = await screen.findByRole('dialog', { name: 'Nuovo utente' })
    await user.type(await within(sheet).findByLabelText('Nome'), 'Doppia')
    await user.type(within(sheet).getByLabelText('Email'), 'LUCA@palestra.it')
    await user.click(within(sheet).getByRole('button', { name: 'Crea utente' }))
    const error = await within(sheet).findByText('Esiste già un utente con questa email.')
    expect(within(sheet).getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true')
    expect(within(sheet).getByLabelText('Email')).toHaveAccessibleDescription(error.textContent)
    expect(getDb().accounts).toHaveLength(3)
  })

  it('edits an account: name, role and studio', async () => {
    const user = userEvent.setup()
    renderAdmin(`/utenti?utente=${accounts.luca}`)
    const sheet = await screen.findByRole('dialog', { name: 'Modifica utente' })
    const name = await within(sheet).findByLabelText('Nome')
    expect(name).toHaveValue('Luca Ferri')
    await user.clear(name)
    await user.type(name, 'Luca F.')
    await pickOption(user, within(sheet).getByLabelText('Ruolo'), 'Amministratore')
    await pickOption(user, within(sheet).getByLabelText('Studio'), 'Studio Paola')
    await user.click(within(sheet).getByRole('button', { name: 'Salva' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
    expect(getDb().accounts.find((a) => a.id === accounts.luca)).toMatchObject({
      displayName: 'Luca F.',
      role: 'admin',
      studioId: studios.paola,
    })
    expect(within(accountRow('Luca F.')).getByText('Studio Paola')).toBeInTheDocument()
  })

  it('does not let an admin remove their own admin role', async () => {
    renderAdmin(`/utenti?utente=${accounts.paola}`)
    const sheet = await screen.findByRole('dialog', { name: 'Modifica utente' })
    const role = await within(sheet).findByLabelText('Ruolo')
    expect(role).toBeDisabled()
    expect(role).toHaveAccessibleDescription(
      'Non puoi togliere a te stesso il ruolo di amministratore.',
    )
  })

  it('deactivates after a confirmation and can reactivate; cancel changes nothing', async () => {
    const user = userEvent.setup()
    renderAdmin()
    await loaded()
    await openMenu(user, accountRow('Luca Ferri'), 'Luca Ferri')
    await user.click(screen.getByRole('menuitem', { name: 'Disattiva' }))
    let confirm = await screen.findByRole('alertdialog', { name: 'Disattivare Luca Ferri?' })
    expect(within(confirm).getByText(/perde subito l'accesso/)).toBeInTheDocument()
    await user.click(within(confirm).getByRole('button', { name: 'Annulla' }))
    expect(getDb().accounts.find((a) => a.id === accounts.luca)?.active).toBe(true)

    await openMenu(user, accountRow('Luca Ferri'), 'Luca Ferri')
    await user.click(screen.getByRole('menuitem', { name: 'Disattiva' }))
    confirm = await screen.findByRole('alertdialog', { name: 'Disattivare Luca Ferri?' })
    await user.click(within(confirm).getByRole('button', { name: 'Disattiva utente' }))
    await waitFor(() => {
      expect(within(accountRow('Luca Ferri')).getByText('Disattivato')).toBeInTheDocument()
    })
    expect(await screen.findByText('Utente disattivato')).toBeInTheDocument()

    await openMenu(user, accountRow('Luca Ferri'), 'Luca Ferri')
    await user.click(screen.getByRole('menuitem', { name: 'Riattiva' }))
    await waitFor(() => {
      expect(within(accountRow('Luca Ferri')).queryByText('Disattivato')).not.toBeInTheDocument()
    })
  })

  it('disables deactivate and reset on the admin’s own row', async () => {
    const user = userEvent.setup()
    renderAdmin()
    await loaded()
    await openMenu(user, accountRow('Paola'), 'Paola')
    expect(screen.getByRole('menuitem', { name: 'Disattiva' })).toHaveAttribute(
      'aria-disabled',
      'true',
    )
    expect(screen.getByRole('menuitem', { name: 'Reimposta password' })).toHaveAttribute(
      'aria-disabled',
      'true',
    )
    expect(screen.getByRole('menuitem', { name: 'Modifica' })).not.toHaveAttribute('aria-disabled')
  })

  it('resets a password after a confirmation and shows the new temporary password', async () => {
    const user = userEvent.setup()
    renderAdmin()
    await loaded()
    await openMenu(user, accountRow('Luca Ferri'), 'Luca Ferri')
    await user.click(screen.getByRole('menuitem', { name: 'Reimposta password' }))
    const confirm = await screen.findByRole('alertdialog', {
      name: 'Reimpostare la password di Luca Ferri?',
    })
    await user.click(within(confirm).getByRole('button', { name: 'Reimposta password' }))
    const dialog = await screen.findByRole('dialog', { name: 'Password reimpostata' })
    const password = within(dialog).getByTestId('temporary-password').textContent
    expect(password).toHaveLength(12)
    await user.click(within(dialog).getByRole('button', { name: /Ho copiato la password/ }))
    await waitFor(() => {
      expect(within(accountRow('Luca Ferri')).getByText('Password temporanea')).toBeInTheDocument()
    })
    expect(getDb().accounts.find((a) => a.id === accounts.luca)).toMatchObject({
      password,
      mustChangePassword: true,
    })
  })

  it('cannot reset the password of a deactivated account', async () => {
    const user = userEvent.setup()
    renderAdmin()
    await loaded()
    await openMenu(user, accountRow('Marta Greco'), 'Marta Greco')
    expect(screen.getByRole('menuitem', { name: 'Reimposta password' })).toHaveAttribute(
      'aria-disabled',
      'true',
    )
  })

  it('reports a business error from the server as a toast', async () => {
    const user = userEvent.setup()
    server.use(
      http.post('*/api/admin/accounts/:id/deactivate', () =>
        HttpResponse.json(
          {
            status: 409,
            error: 'Conflict',
            message: 'x',
            details: [],
            timestamp: '2025-01-01T00:00:00',
            code: 'LAST_ADMIN',
          },
          { status: 409 },
        ),
      ),
    )
    renderAdmin()
    await loaded()
    await openMenu(user, accountRow('Luca Ferri'), 'Luca Ferri')
    await user.click(screen.getByRole('menuitem', { name: 'Disattiva' }))
    const confirm = await screen.findByRole('alertdialog')
    await user.click(within(confirm).getByRole('button', { name: 'Disattiva utente' }))
    expect(
      await screen.findByText('Deve restare almeno un amministratore attivo.'),
    ).toBeInTheDocument()
  })

  it('shows a retry when the list cannot be loaded', async () => {
    server.use(http.get('*/api/admin/accounts', () => HttpResponse.json({}, { status: 500 })))
    renderAdmin()
    expect(await screen.findByText("Impossibile caricare l'elenco")).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Riprova' })).toBeInTheDocument()
  })
})

describe('AdminUsersPage: studios', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  async function openStudios(user: ReturnType<typeof userEvent.setup>) {
    renderAdmin()
    await loaded()
    await user.click(screen.getByRole('radio', { name: 'Studi' }))
    await waitFor(() => {
      expect(studioNames().length).toBeGreaterThan(0)
    })
  }

  it('lists the active studios by default, with their accounts', async () => {
    const user = userEvent.setup()
    await openStudios(user)
    expect(studioNames()).toEqual(['Palestra Centro', 'Studio Paola'])
    expect(within(studioRow('Studio Paola')).getAllByText('Tu').length).toBeGreaterThan(0)
    expect(
      within(studioRow('Palestra Centro')).getAllByText('2 utenti (1 attivi)').length,
    ).toBeGreaterThan(0)
    await user.click(screen.getByRole('radio', { name: 'Disattivati' }))
    expect(studioNames()).toEqual(['Studio Dismesso'])
    await user.click(screen.getByRole('radio', { name: 'Tutti' }))
    expect(studioNames()).toHaveLength(3)
    await user.type(screen.getByRole('searchbox', { name: 'Cerca studi' }), 'dismesso')
    expect(studioNames()).toEqual(['Studio Dismesso'])
  })

  it('does not offer backup import over HTTP unless the server opts in', async () => {
    vi.stubGlobal('isSecureContext', false)
    const checked = vi.fn()
    server.use(
      http.get('*/api/admin/studios/import', () => {
        checked()
        return HttpResponse.json(false)
      }),
    )
    await openStudios(userEvent.setup())
    await waitFor(() => expect(checked).toHaveBeenCalled())
    expect(screen.queryByRole('button', { name: 'Importa nuovo studio' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Nuovo studio' })).toBeEnabled()
  })

  it('uploads on opted-in HTTP without randomUUID, clears the password, and keeps the retry ID', async () => {
    vi.stubGlobal('isSecureContext', false)
    vi.stubGlobal('crypto', { getRandomValues: crypto.getRandomValues.bind(crypto) })
    // Node's fetch needs its own multipart primitives rather than jsdom's.
    const nativeForm = await new Response('', {
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    }).formData()
    vi.stubGlobal('FormData', nativeForm.constructor)
    vi.stubGlobal('File', NodeFile)
    const user = userEvent.setup()
    const requestIds: string[] = []
    const imported = {
      id: '00c49297-1e5b-4ee3-89d1-4667ba11a198',
      name: 'Studio dal backup',
      timeZone: 'Europe/Rome',
      active: true,
      createdAt: '2026-01-01T00:00:00Z',
    }
    server.use(
      http.get('*/api/admin/studios/import', () => HttpResponse.json(true)),
      http.post('*/api/admin/studios/import', async ({ request }) => {
        expect(request.headers.get('authorization')).toMatch(/^Bearer /)
        expect(request.headers.get('content-type')).toMatch(/^multipart\/form-data; boundary=/)
        const form = await request.formData()
        expect(form.get('name')).toBe(imported.name)
        expect(form.get('timeZone')).toBe(imported.timeZone)
        expect(form.get('password')).toBe('  password backup  ')
        expect(form.get('backup')).toMatchObject({ name: 'export.paolabackup', size: 9 })
        const requestId = form.get('requestId')
        requestIds.push(typeof requestId === 'string' ? requestId : '')
        if (requestIds.length === 1) return HttpResponse.error()
        if (requestIds.length === 2) {
          return HttpResponse.json(
            { status: 400, message: 'Password errata o backup danneggiato.' },
            { status: 400 },
          )
        }
        getDb().studios.push(imported)
        return HttpResponse.json({ ...imported, accountCount: 0, activeAccountCount: 0 })
      }),
    )

    await openStudios(user)
    await user.click(await screen.findByRole('button', { name: 'Importa nuovo studio' }))
    const sheet = await screen.findByRole('dialog', { name: 'Importa nuovo studio' })
    expect(sheet).toHaveAccessibleDescription(
      /registro contabile e le fatture.*solo con il servizio di sistema «Pacchetto importato».*solo backup sintetici/i,
    )
    const name = within(sheet).getByLabelText('Nome dello studio')
    const file = within(sheet).getByLabelText('Archivio di backup')
    const password = within(sheet).getByLabelText('Password del backup')
    const submit = within(sheet).getByRole('button', { name: 'Importa' })
    await user.type(name, ' Studio dal backup ')
    const oversize = new File(['x'], 'large.paolabackup')
    Object.defineProperty(oversize, 'size', { value: 100_000_001 })
    await user.upload(file, oversize)
    await user.click(submit)
    expect(await within(sheet).findByRole('alert')).toHaveTextContent('supera il limite di 100 MB')
    expect(requestIds).toHaveLength(0)

    await user.upload(file, new File(['encrypted'], 'export.paolabackup'))
    await user.type(password, '  password backup  ')
    await user.click(submit)
    expect(await within(sheet).findByRole('alert')).toHaveTextContent(
      'Impossibile contattare il server',
    )
    expect(requestIds).toHaveLength(1)
    expect(password).toHaveValue('')
    await user.click(submit)
    expect(await within(sheet).findByRole('alert')).toHaveTextContent('Inserisci la password')
    await user.type(password, '  password backup  ')
    await user.click(submit)
    expect(await within(sheet).findByRole('alert')).toHaveTextContent(
      'Verifica la password del backup',
    )
    expect(password).toHaveValue('')
    await user.type(password, '  password backup  ')
    await user.click(submit)
    await waitFor(() => {
      expect(studioNames()).toContain(imported.name)
    })
    expect(screen.queryByRole('dialog', { name: 'Importa nuovo studio' })).not.toBeInTheDocument()
    expect(requestIds).toEqual([
      expect.stringMatching(/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i),
      requestIds[0],
      requestIds[0],
    ])
  })

  it('creates and edits a studio, validating the time zone', async () => {
    const user = userEvent.setup()
    await openStudios(user)
    await user.click(screen.getByRole('button', { name: 'Nuovo studio' }))
    const sheet = await screen.findByRole('dialog', { name: 'Nuovo studio' })
    const zone = await within(sheet).findByLabelText('Fuso orario')
    expect(zone).toHaveValue('Europe/Rome')
    await user.click(within(sheet).getByRole('button', { name: 'Salva' }))
    expect(await within(sheet).findByText('Inserisci il nome dello studio.')).toBeInTheDocument()
    await user.type(within(sheet).getByLabelText('Nome dello studio'), 'Studio Sud')
    await user.clear(zone)
    await user.type(zone, 'Marte/Olympus')
    await user.click(within(sheet).getByRole('button', { name: 'Salva' }))
    expect(await within(sheet).findByText(/Fuso orario non valido/)).toBeInTheDocument()
    await user.clear(zone)
    await user.type(zone, 'Europe/Rome')
    await user.click(within(sheet).getByRole('button', { name: 'Salva' }))
    await waitFor(() => {
      expect(studioNames()).toContain('Studio Sud')
    })
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    await openMenu(user, studioRow('Studio Sud'), 'Studio Sud')
    await user.click(screen.getByRole('menuitem', { name: 'Modifica' }))
    const edit = await screen.findByRole('dialog', { name: 'Modifica studio' })
    const name = await within(edit).findByLabelText('Nome dello studio')
    await user.clear(name)
    await user.type(name, 'Studio Sud 2')
    await user.click(within(edit).getByRole('button', { name: 'Salva' }))
    await waitFor(() => {
      expect(studioNames()).toContain('Studio Sud 2')
    })
  })

  it('deactivates a studio after a confirmation that counts the affected users', async () => {
    const user = userEvent.setup()
    await openStudios(user)
    await openMenu(user, studioRow('Palestra Centro'), 'Palestra Centro')
    await user.click(screen.getByRole('menuitem', { name: 'Disattiva' }))
    const confirm = await screen.findByRole('alertdialog', { name: 'Disattivare Palestra Centro?' })
    expect(
      within(confirm).getByText(/il suo utente \(1\) perde subito l'accesso/),
    ).toBeInTheDocument()
    await user.click(within(confirm).getByRole('button', { name: 'Disattiva studio' }))
    // The default list shows active studios only: it disappears.
    await waitFor(() => {
      expect(studioNames()).toEqual(['Studio Paola'])
    })
    await user.click(screen.getByRole('radio', { name: 'Disattivati' }))
    expect(studioNames()).toEqual(['Palestra Centro', 'Studio Dismesso'])
    await openMenu(user, studioRow('Palestra Centro'), 'Palestra Centro')
    await user.click(screen.getByRole('menuitem', { name: 'Riattiva' }))
    await waitFor(() => {
      expect(studioNames()).toEqual(['Studio Dismesso'])
    })
  })

  it('does not offer to deactivate the studio of the signed-in admin', async () => {
    const user = userEvent.setup()
    await openStudios(user)
    await openMenu(user, studioRow('Studio Paola'), 'Studio Paola')
    expect(screen.getByRole('menuitem', { name: 'Disattiva' })).toHaveAttribute(
      'aria-disabled',
      'true',
    )
  })
})

describe('navigation entry', () => {
  it('does not list it for a user account', async () => {
    globalThis.__mediaMatches = () => false
    window.scrollTo = () => undefined
    signIn(3600, { role: 'user', accountId: accounts.luca, displayName: 'Luca Ferri' })
    renderRoutes(routes, '/altro')
    const list = await screen.findByTestId('more-list')
    expect(
      within(list)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(['Panoramica', 'Oggi', 'Agenda', 'Clienti', 'Corsi', 'Pacchetti', 'Spese', 'Servizi', 'Conversioni', 'Impostazioni'])
  })

  it('lists "Utenti e studi" under the header Menu for an admin, before Impostazioni', async () => {
    renderAdmin('/altro', { desktop: false })
    const list = await screen.findByTestId('more-list')
    expect(
      within(list)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(['Panoramica', 'Oggi', 'Agenda', 'Clienti', 'Corsi', 'Pacchetti', 'Spese', 'Servizi', 'Conversioni', 'Utenti e studi', 'Impostazioni'])
  })
})
