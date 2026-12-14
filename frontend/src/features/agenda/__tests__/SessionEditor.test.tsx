import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import type { SessionDraft } from '@/api/types'
import { getDb, mutateDb } from '@/mocks/db'
import { usedCredits } from '@/mocks/derive'
import { server } from '@/mocks/node'
import { API } from '@/mocks/handlers/utils'
import { seedIds } from '@/mocks/seed'
import { toLocalDate } from '@/lib/dates'
import { captureRequests, renderAgenda } from './helpers'
import { optionLabels, pickOption, selectValue } from '@/test/select'

afterEach(() => {
  server.events.removeAllListeners()
})

const { clients, services, packages } = seedIds

const sessionPosts = (requests: ReturnType<typeof captureRequests>) =>
  requests.filter((r) => r.method === 'POST' && r.path === '/api/agenda/sessions')

const optionTexts = async (user: ReturnType<typeof userEvent.setup>, select: HTMLElement) =>
  (await optionLabels(user, select)).map((label) => label.replace(/\s/g, ' '))

async function openNew(path = '/agenda?appuntamento=new') {
  const user = userEvent.setup()
  renderAgenda(path, { desktop: true })
  // The first render loads the lazy Agenda route before mounting the dialog.
  const dialog = await screen.findByRole('dialog', { name: 'Nuovo appuntamento' }, { timeout: 5000 })
  return { user, dialog }
}

async function pickClient(
  user: ReturnType<typeof userEvent.setup>,
  combobox: HTMLElement,
  query: string,
  name: RegExp,
) {
  await user.type(combobox, query)
  await user.click(await screen.findByRole('option', { name }))
}

describe('SessionEditor', () => {
  it('loads the preceding week for a session crossing midnight into the first displayed day', { timeout: 15000 }, async () => {
    mutateDb((db) => {
      db.sessions.push({
        id: 'overnight',
        startDate: '2031-04-06T23:30:00',
        durationMinutes: 90,
        serviceId: null,
        courseId: null,
        notes: '',
        status: 'PLANNED',
        invoiceDate: null,
      })
    })
    const { user, dialog } = await openNew('/agenda?appuntamento=new&inizio=2031-04-12T09:00')
    await pickClient(user, await within(dialog).findByRole('combobox', { name: 'Cliente' }), 'andrea', /Andrea Bruno/)
    const startBatch = within(dialog).getByRole('button', { name: 'Pianifica più sessioni' })
    await waitFor(() => expect(startBatch).toBeEnabled())
    await user.click(startBatch)
    const slot = await screen.findByRole('button', { name: 'Orario 2031-04-07T00:00' })
    const freeSlot = screen.getByRole('button', { name: 'Orario 2031-04-07T01:00' })
    await waitFor(() => expect(freeSlot).toBeEnabled())
    expect(slot).toBeDisabled()
  })

  it('disables batch selection when a calendar week fails and enables it after retry', { timeout: 15000 }, async () => {
    const first = '2031-04-07T09:00'
    const { user, dialog } = await openNew(`/agenda?appuntamento=new&inizio=${first}`)
    await pickClient(user, await within(dialog).findByRole('combobox', { name: 'Cliente' }), 'andrea', /Andrea Bruno/)
    let fail = true
    server.use(http.get(`${API}/agenda`, ({ request }) => {
      if (new URL(request.url).searchParams.get('reference') === '2031-04-14' && fail) {
        return new HttpResponse(null, { status: 503 })
      }
    }))
    const startBatch = within(dialog).getByRole('button', { name: 'Pianifica più sessioni' })
    await waitFor(() => expect(startBatch).toBeEnabled())
    await user.click(startBatch)
    const slot = await screen.findByRole('button', { name: 'Orario 2031-04-14T11:30' })
    const error = await screen.findByRole('alert')
    expect(slot).toBeDisabled()
    fail = false
    await user.click(within(error).getByRole('button', { name: 'Riprova' }))
    await waitFor(() => expect(slot).toBeEnabled())
  })

  it('selects another week on the calendar and fixes a late conflict without recreating the draft', { timeout: 15000 }, async () => {
    const first = '2031-04-07T09:00'
    const second = '2031-04-14T11:30'
    const corrected = '2031-04-14T13:00'
    const requests = captureRequests()
    const { user, dialog } = await openNew(`/agenda?appuntamento=new&inizio=${first}`)
    await pickClient(
      user,
      await within(dialog).findByRole('combobox', { name: 'Cliente' }),
      'andrea',
      /Andrea Bruno/,
    )
    const startBatch = await within(dialog).findByRole('button', { name: 'Pianifica più sessioni' })
    await waitFor(() => expect(startBatch).toBeEnabled())
    await user.click(startBatch)
    expect(await screen.findByRole('button', { name: `Orario ${first}`, pressed: true })).toBeVisible()
    const nextSlot = await screen.findByRole('button', { name: `Orario ${second}` })
    await waitFor(() => expect(nextSlot).toBeEnabled())
    await user.click(nextSlot)
    expect(screen.getByText('2 lezioni pianificate')).toBeVisible()
    mutateDb((db) => {
      db.sessions.push({
        id: 'late-conflict',
        startDate: `${second}:00`,
        durationMinutes: 60,
        serviceId: null,
        courseId: null,
        notes: '',
        status: 'PLANNED',
        invoiceDate: null,
      })
    })
    await user.click(screen.getByRole('button', { name: 'Conferma' }))
    const review = await screen.findByRole('dialog', { name: 'Rivedi le lezioni' })
    await user.click(within(review).getByRole('button', { name: 'Conferma' }))
    await waitFor(() => expect(within(review).getByLabelText('Lezione 2')).toHaveAttribute('aria-invalid', 'true'))
    expect(getDb().sessions.some(({ startDate }) => startDate.startsWith(first))).toBe(false)
    fireEvent.change(within(review).getByLabelText('Lezione 2'), { target: { value: corrected } })
    await user.click(within(review).getByRole('button', { name: 'Conferma' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Rivedi le lezioni' })).not.toBeInTheDocument())
    const batches = requests.filter((r) => r.method === 'POST' && r.path === '/api/agenda/sessions/batch')
    expect(batches).toHaveLength(2)
    expect(batches[1]?.body).toMatchObject({
      sessions: [first, corrected].map((start) => ({
        startDate: `${start}:00`,
        serviceId: services.personal,
        participants: [{ clientId: clients.andrea }],
      })),
    })
    expect(sessionPosts(requests)).toHaveLength(0)
  })

  it('multi-planning offers a renewal for the lessons the package does not cover', { timeout: 20000 }, async () => {
    // Martina's package with exactly one lesson neither done nor booked.
    mutateDb((db) => {
      const pkg = db.packages.find((p) => p.id === packages.martina)!
      const open = db.participants.filter(
        (p) =>
          p.packageId === pkg.id &&
          db.sessions.some(
            (s) => s.id === p.sessionId && (s.status === 'PLANNED' || s.status === 'PROVISIONAL'),
          ),
      ).length
      pkg.capacity = usedCredits(db, pkg.id) + open + 1
      pkg.expiresOn = null
    })
    const first = '2031-04-07T09:00'
    const second = '2031-04-14T11:30'
    const requests = captureRequests()
    const { user, dialog } = await openNew(`/agenda?appuntamento=new&inizio=${first}`)
    await pickClient(
      user,
      await within(dialog).findByRole('combobox', { name: 'Cliente' }),
      'martina',
      /Martina Rossi/,
    )
    await waitFor(() =>
      expect(selectValue(within(dialog).getByLabelText('Pacchetto in uso'))).toBe(packages.martina),
    )
    const startBatch = await within(dialog).findByRole('button', { name: 'Pianifica più sessioni' })
    await waitFor(() => expect(startBatch).toBeEnabled())
    await user.click(startBatch)
    const nextSlot = await screen.findByRole('button', { name: `Orario ${second}` })
    await waitFor(() => expect(nextSlot).toBeEnabled())
    await user.click(nextSlot)
    expect(await screen.findByTestId('batch-package-shortage')).toBeVisible()

    await user.click(screen.getByRole('button', { name: 'Conferma' }))
    const review = await screen.findByRole('dialog', { name: 'Rivedi le lezioni' })
    const offer = within(review).getByTestId('package-renewal')
    expect(offer).toHaveTextContent(
      'Il pacchetto di Martina Rossi non copre 1 delle 2 lezioni selezionate.',
    )
    expect(within(review).getByTestId('batch-row-package')).toHaveTextContent(
      'Non coperta dal pacchetto',
    )
    await user.click(within(offer).getByRole('button', { name: 'Crea nuovo pacchetto' }))
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Crea pacchetto' }),
    )
    await waitFor(() => expect(within(review).queryByTestId('package-renewal')).toBeNull())
    expect(within(review).getByTestId('batch-row-package')).toHaveTextContent('Nuovo pacchetto')
    const created = getDb().packages.find(
      (p) => p.clientId === clients.martina && p.id !== packages.martina && !p.paid,
    )
    expect(created).toMatchObject({ paid: false, serviceId: services.personal })

    await user.click(within(review).getByRole('button', { name: 'Conferma' }))
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Rivedi le lezioni' })).not.toBeInTheDocument(),
    )
    const batch = requests.find((r) => r.method === 'POST' && r.path === '/api/agenda/sessions/batch')
    expect(batch?.body).toMatchObject({
      sessions: [
        { startDate: `${first}:00`, participants: [{ packageId: packages.martina }] },
        { startDate: `${second}:00`, participants: [{ packageId: created?.id }] },
      ],
    })
  })

  it('asks for the client first', async () => {
    const { dialog } = await openNew()
    expect(
      await within(dialog).findByText('Seleziona un cliente per continuare.'),
    ).toBeInTheDocument()
    expect(within(dialog).queryByLabelText('Servizio')).not.toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Provvisorio' })).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Programma' })).toBeInTheDocument()
  })

  it('preselects a usable package without a saved preference and lets it drive the service', async () => {
    mutateDb((db) => {
      const client = db.clients.find((entry) => entry.id === clients.martina)
      if (!client) throw new Error('Missing client fixture')
      client.preferredPackageId = null
      client.preferredServiceId = services.pilates
    })
    const { user, dialog } = await openNew()
    await pickClient(
      user,
      await within(dialog).findByRole('combobox', { name: 'Cliente' }),
      'martina',
      /Martina Rossi/,
    )
    const service = await within(dialog).findByLabelText('Servizio')
    await waitFor(() => {
      expect(selectValue(service)).toBe(services.personal)
    })

    const pkg = within(dialog).getByLabelText('Pacchetto in uso')
    await waitFor(() => {
      expect(selectValue(pkg)).toBe(packages.martina)
    })
    expect(await optionTexts(user, pkg)).toEqual(['No', '6 lezioni rimaste su 10 · 400,00 € · Pacchetto pagato'])
    expect(within(dialog).queryByLabelText('Prezzo concordato (€)')).not.toBeInTheDocument()
    expect(within(dialog).queryByTestId('participant-accounting')).not.toBeInTheDocument()

    await pickOption(user, service, services.pilates)
    expect(
      await within(dialog).findByText('Il pacchetto non è valido per il nuovo servizio: rimosso.'),
    ).toBeInTheDocument()
    expect(selectValue(pkg)).toBe('')
    expect(await optionTexts(user, pkg)).toEqual([
      'No', expect.stringContaining('6 lezioni rimaste su 10'),
    ])
    expect(within(dialog).getByLabelText('Prezzo concordato (€)')).toBeEnabled()
    await pickOption(user, pkg, packages.martina)
    expect(selectValue(service)).toBe(services.personal)
    expect(selectValue(pkg)).toBe(packages.martina)
  })

  it('lets a client use a package for a session before the purchase date', async () => {
    mutateDb((db) => {
      const pkg = db.packages.find((p) => p.id === packages.martina)
      if (!pkg) throw new Error('Missing package fixture')
      pkg.purchasedOn = '2025-03-01T10:00:00'
      pkg.expiresOn = null
    })
    const requests = captureRequests()
    const { user, dialog } = await openNew('/agenda?appuntamento=new&inizio=2025-02-20T09:00')
    await pickClient(
      user,
      await within(dialog).findByRole('combobox', { name: 'Cliente' }),
      'martina',
      /Martina Rossi/,
    )
    const packageSelect = await within(dialog).findByLabelText('Pacchetto in uso')
    await waitFor(() => expect(selectValue(packageSelect)).toBe(packages.martina))
    await user.click(within(dialog).getByRole('button', { name: 'Programma' }))
    await waitFor(() => expect(sessionPosts(requests)).toHaveLength(1))
    expect(sessionPosts(requests)[0]?.body).toMatchObject({
      startDate: '2025-02-20T09:00:00',
      participants: [{ clientId: clients.martina, packageId: packages.martina }],
    })
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Nuovo appuntamento' })).not.toBeInTheDocument(),
    )
  })

  it('never offers exhausted packages (Andrea) or packages of other clients', async () => {
    const { user, dialog } = await openNew()
    await pickClient(
      user,
      await within(dialog).findByRole('combobox', { name: 'Cliente' }),
      'andrea',
      /Andrea Bruno/,
    )
    const service = await within(dialog).findByLabelText('Servizio')
    await waitFor(() => {
      expect(selectValue(service)).toBe(services.personal)
    })

    expect(await optionTexts(user, within(dialog).getByLabelText('Pacchetto in uso'))).toEqual([
      'No',
    ])
    expect(
      within(dialog).getByText('Nessun pacchetto utilizzabile per questo servizio e questa data.'),
    ).toBeInTheDocument()
  })

  it('offers to renew a used-up package: an unpaid copy, selected and booked', { timeout: 15000 }, async () => {
    const requests = captureRequests()
    const { user, dialog } = await openNew()
    await pickClient(
      user,
      await within(dialog).findByRole('combobox', { name: 'Cliente' }),
      'andrea',
      /Andrea Bruno/,
    )
    await waitFor(() => {
      expect(selectValue(within(dialog).getByLabelText('Servizio'))).toBe(services.personal)
    })
    const offer = await within(dialog).findByTestId('package-renewal')
    expect(offer).toHaveTextContent(
      'Il pacchetto di Andrea Bruno è terminato: 5 lezioni svolte e 1 prenotate su 5.',
    )
    await user.click(within(offer).getByRole('button', { name: 'Crea nuovo pacchetto' }))
    const confirm = await screen.findByRole('alertdialog', {
      name: 'Nuovo pacchetto per Andrea Bruno?',
    })
    expect(confirm).toHaveTextContent(/5 lezioni · Personal training · 225,00\s€ · da pagare/)
    await user.click(within(confirm).getByRole('button', { name: 'Crea pacchetto' }))

    const packageSelect = within(dialog).getByLabelText('Pacchetto in uso')
    await waitFor(() => expect(selectValue(packageSelect)).not.toBe(''))
    const created = getDb().packages.find(
      (p) => p.clientId === clients.andrea && p.id !== packages.andrea,
    )
    expect(created).toMatchObject({
      serviceId: services.personal,
      kind: 'LESSONS',
      capacity: 5,
      priceCents: 22500,
      paid: false,
      paymentMethod: 'CARD',
    })
    expect(selectValue(packageSelect)).toBe(created?.id)
    expect(within(dialog).queryByTestId('package-renewal')).not.toBeInTheDocument()

    await user.click(within(dialog).getByRole('button', { name: 'Programma' }))
    await waitFor(() => expect(sessionPosts(requests)).toHaveLength(1))
    expect(sessionPosts(requests)[0]?.body).toMatchObject({
      participants: [{ clientId: clients.andrea, packageId: created?.id }],
    })
  })

  it('reuses a saved imported package automatically and still requires it for the system service', async () => {
    mutateDb((db) => {
      const pkg = db.packages.find((p) => p.id === packages.martina)
      const original = db.services.find((s) => s.id === services.personal)
      const client = db.clients.find((c) => c.id === clients.martina)
      if (!pkg || !original || !client) throw new Error('Missing package fixture')
      db.services.push({
        ...original,
        id: 'import-only',
        name: 'Pacchetto importato',
        importedPackagesOnly: true,
      })
      pkg.serviceId = 'import-only'
      client.lastAppointmentServiceId = 'import-only'
      client.preferredPackageId = pkg.id
    })
    const { user, dialog } = await openNew()
    await pickClient(
      user,
      await within(dialog).findByRole('combobox', { name: 'Cliente' }),
      'martina',
      /Martina Rossi/,
    )
    const service = await within(dialog).findByLabelText('Servizio')
    await waitFor(() => expect(selectValue(service)).toBe('import-only'))
    const pkg = within(dialog).getByLabelText('Pacchetto in uso')
    expect(selectValue(pkg)).toBe(packages.martina)
    await pickOption(user, pkg, '')
    await user.click(within(dialog).getByRole('button', { name: 'Programma' }))
    expect(
      await within(dialog).findByText(
        'Seleziona un pacchetto importato per usare questo servizio.',
      ),
    ).toBeInTheDocument()
  })

  it('PLANNED on a busy slot: 409 → "Salva come provvisorio" re-submits PROVISIONAL', async () => {
    const requests = captureRequests()
    const today = toLocalDate(new Date())
    const { user, dialog } = await openNew(`/agenda?appuntamento=new&inizio=${today}T09:00`)
    await pickClient(
      user,
      await within(dialog).findByRole('combobox', { name: 'Cliente' }),
      'chiara',
      /Chiara Marino/,
    )
    await waitFor(() => {
      expect(selectValue(within(dialog).getByLabelText('Servizio'))).toBe(services.personal)
    })
    // The preset start of the "+" wins over the proposal.
    expect(within(dialog).getByLabelText('Data')).toHaveValue(today)
    expect(within(dialog).getByLabelText('Ora di inizio')).toHaveValue('09:00')
    expect(within(dialog).getByTestId('editor-conflicts')).toHaveTextContent('Personal training')

    await user.click(within(dialog).getByRole('button', { name: 'Programma' }))
    const alert = await screen.findByRole('alertdialog', { name: 'Orario non disponibile' })
    expect(alert).toHaveTextContent("Sovrapposizione con un'altra sessione pianificata.")
    await user.click(within(alert).getByRole('button', { name: 'Salva come provvisorio' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Nuovo appuntamento' })).not.toBeInTheDocument()
    })
    const bodies = sessionPosts(requests).map((r) => r.body as SessionDraft)
    expect(bodies.map((b) => b.status)).toEqual(['PLANNED', 'PROVISIONAL'])
    expect(bodies[1]).toMatchObject({
      startDate: `${today}T09:00:00`,
      serviceId: services.personal,
      notes: '',
      courseId: null,
      invoiceDate: null,
      participants: [
        {
          clientId: clients.chiara,
          priceCents: 5000,
          packageId: null,
          paymentMethod: 'CASH',
          paid: false,
          black: true,
        },
      ],
    })
    expect(
      getDb().sessions.some(
        (s) => s.status === 'PROVISIONAL' && s.startDate === `${today}T09:00:00`,
      ),
    ).toBe(true)
  })

  it('group appointment with 2 participants', { timeout: 15000 }, async () => {
    const requests = captureRequests()
    const { user, dialog } = await openNew()
    await pickClient(
      user,
      await within(dialog).findByRole('combobox', { name: 'Cliente' }),
      'lorenzo',
      /Lorenzo Ricci/,
    )
    await waitFor(() => {
      expect(selectValue(within(dialog).getByLabelText('Servizio'))).toBe(services.personal)
    })
    await user.click(within(dialog).getByRole('button', { name: 'Aggiungi partecipante' }))
    const row = await within(dialog).findByTestId('participant-row')
    await pickClient(
      user,
      within(row).getByRole('combobox', { name: 'Cliente' }),
      'elena',
      /Elena De Luca/,
    )
    fireEvent.change(within(dialog).getByLabelText('Data'), { target: { value: '2030-01-07' } })
    fireEvent.change(within(dialog).getByLabelText('Ora di inizio'), { target: { value: '16:00' } })
    // Each direct payer has its own Bianco/Nero choice, defaulting from the method (cash = Nero).
    const accounting = within(dialog).getAllByTestId('participant-accounting')
    expect(accounting).toHaveLength(2)
    for (const group of accounting) {
      expect(within(group).getByRole('radio', { name: 'Nero' })).toHaveAttribute(
        'aria-checked',
        'true',
      )
    }
    // Lorenzo is set to Nero explicitly: switching to PayPal keeps it; Elena follows the method.
    await user.click(within(accounting[0]!).getByRole('radio', { name: 'Bianco' }))
    await user.click(within(accounting[0]!).getByRole('radio', { name: 'Nero' }))
    await pickOption(user, within(dialog).getByLabelText('Modalità di pagamento'), 'PAYPAL')
    expect(within(accounting[1]!).getByRole('radio', { name: 'Bianco' })).toHaveAttribute(
      'aria-checked',
      'true',
    )
    await user.click(within(dialog).getByRole('button', { name: 'Programma' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Nuovo appuntamento' })).not.toBeInTheDocument()
    })
    const body = sessionPosts(requests)[0]?.body as SessionDraft
    expect(body).toMatchObject({ startDate: '2030-01-07T16:00:00', status: 'PLANNED' })
    expect(body.participants).toEqual([
      expect.objectContaining({
        clientId: clients.lorenzo,
        priceCents: 5000,
        paymentMethod: 'PAYPAL',
        black: true,
      }),
      expect.objectContaining({
        clientId: clients.elena,
        priceCents: 5000,
        packageId: null,
        paymentMethod: 'PAYPAL',
        black: false,
      }),
    ])
  })

  it('an empty participant row is rejected with the Swift message', async () => {
    mutateDb((db) => {
      db.clients.find((c) => c.id === clients.lorenzo)!.preferredPaymentMethod = 'CARD'
    })
    const requests = captureRequests()
    const { user, dialog } = await openNew()
    await pickClient(
      user,
      await within(dialog).findByRole('combobox', { name: 'Cliente' }),
      'lorenzo',
      /Lorenzo Ricci/,
    )
    await waitFor(() =>
      expect(within(dialog).getByLabelText('Modalità di pagamento')).toHaveTextContent('Carta'),
    )
    await waitFor(() => {
      expect(selectValue(within(dialog).getByLabelText('Servizio'))).toBe(services.personal)
    })
    await user.click(within(dialog).getByRole('button', { name: 'Aggiungi partecipante' }))
    await user.click(within(dialog).getByRole('button', { name: 'Provvisorio' }))
    expect(
      await within(dialog).findByText(
        'Seleziona il cliente per ogni partecipante oppure rimuovi la riga vuota.',
      ),
    ).toBeInTheDocument()
    expect(sessionPosts(requests)).toHaveLength(0)
  })

  it('a completed session is read-only, without the save bar', async () => {
    renderAgenda(`/agenda?appuntamento=${seedIds.sessions.sofiaCompleted}`, { desktop: true })
    const dialog = await screen.findByRole('dialog', { name: 'Appuntamento' })
    expect(
      await within(dialog).findByText(
        'Appuntamento chiuso: per modificarlo, riportalo prima a programmata dal dettaglio.',
      ),
    ).toBeInTheDocument()
    expect(within(dialog).queryByRole('button', { name: 'Programma' })).not.toBeInTheDocument()
    expect(within(dialog).getByLabelText('Servizio')).toBeDisabled()
    expect(within(dialog).getAllByRole('button', { name: 'Chiudi' }).length).toBeGreaterThan(0)
  })
  it('a no-show session opened by URL is read-only too (no Provvisorio/Programma)', async () => {
    renderAgenda(`/agenda?appuntamento=${seedIds.sessions.chiaraNoShow}`, { desktop: true })
    const dialog = await screen.findByRole('dialog', { name: 'Appuntamento' })
    expect(
      await within(dialog).findByText(
        'Appuntamento chiuso: per modificarlo, riportalo prima a programmata dal dettaglio.',
      ),
    ).toBeInTheDocument()
    expect(within(dialog).queryByRole('button', { name: 'Programma' })).not.toBeInTheDocument()
    expect(within(dialog).queryByRole('button', { name: /Provvisorio/ })).not.toBeInTheDocument()
  })
})
