import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { onTestFinished } from 'vitest'
import { addDays, toLocalDate } from '@/lib/dates'
import { getDb } from '@/mocks/db'
import { seedIds } from '@/mocks/seed'
import { mockClient, renderClients } from './helpers'
import { pickOption, selectValue } from '@/test/select'

const { clients } = seedIds

describe('ClientDetailPage', () => {
  it('puts the operational snapshot and quick actions before personal details', async () => {
    renderClients(`/clienti/${clients.martina}`, { desktop: true })
    expect(await screen.findByRole('heading', { level: 1, name: 'Martina Rossi' })).toBeVisible()
    expect(screen.getByTestId('client-status')).toHaveTextContent('Cliente attivo')

    const personal = screen.getByTestId('client-section-personal')
    expect(within(personal).getByRole('heading', { name: 'Anagrafica' })).toBeInTheDocument()
    expect(personal).toHaveTextContent('1 gennaio 1990')
    expect(personal).toHaveTextContent('RSSMTN90A41F205X')
    expect(within(personal).getByRole('link', { name: 'Chiama +39 333 123 4567' })).toHaveAttribute(
      'href',
      'tel:+393331234567',
    )

    const info = screen.getByTestId('client-section-info')
    await waitFor(() => {
      expect(info).toHaveTextContent('Personal training')
    })
    expect(info).toHaveTextContent(/Singola 60 minuti · 50,00\s€/)
    expect(info).toHaveTextContent('Cliente dal')
    expect(info).toHaveTextContent('Scheda creata')
    expect(info).toHaveTextContent('Ultima modifica')
    expect(info).toHaveTextContent('Preferisce allenarsi la sera dopo le 18.')

    const anamnesis = screen.getByTestId('client-section-anamnesis')
    const versions = within(anamnesis).getAllByTestId('anamnesis-version')
    expect(versions.map((v) => v.textContent)).toEqual([
      expect.stringContaining('Controllo trimestrale'),
      expect.stringContaining('Prima valutazione'),
    ])
    expect(anamnesis).toHaveTextContent('Buona mobilità generale')

    const snapshot = screen.getByLabelText('Riepilogo cliente')
    const quickActions = screen.getByTestId('client-quick-actions')
    expect(snapshot).toAppearBefore(quickActions)
    expect(quickActions).toAppearBefore(personal)
    expect(quickActions).toAppearBefore(anamnesis)
    expect(
      await within(snapshot).findByRole('link', { name: '6 lezioni rimaste su 10' }),
    ).toHaveAttribute('href', `/pacchetti/${seedIds.packages.martina}`)
    expect(within(snapshot).getByTestId('client-balance')).toHaveTextContent(
      /Da saldare.*100,00\s€/,
    )
    expect(within(snapshot).getByText('2 lezioni non pagate')).toBeVisible()
    const balance = screen.getByTestId('client-section-balance')
    expect(balance).toHaveTextContent('Pacchetto 10 lezioni')
    expect(balance).toHaveTextContent(/400,00\s€Incasso/)
    expect(balance).toHaveTextContent(/50,00\s€Addebito/)
    expect(balance).not.toHaveTextContent(/[+-]\d/)
  })

  it.each([
    [clients.lorenzo, /Credito cliente20,00\s€/],
    [clients.giulia, /Saldo in pari0,00\s€/],
  ])('shows the Swift balance title for %s', async (id, expected) => {
    renderClients(`/clienti/${id}`)
    expect(await screen.findByTestId('client-balance')).toHaveTextContent(expected)
  })

  it('hides missing personal data behind "Completa profilo" and shows the "last choices" text', async () => {
    const user = userEvent.setup()
    const { router } = renderClients(`/clienti/${clients.chiara}`)
    const personal = await screen.findByTestId('client-section-personal')
    expect(within(personal).queryByText('—')).not.toBeInTheDocument()
    expect(within(personal).queryByText('Telefono')).not.toBeInTheDocument()
    const complete = within(personal).getByRole('button', { name: /Completa profilo/ })
    expect(complete).toHaveTextContent(/Mancano: .*telefono/)
    expect(screen.getByTestId('client-section-info')).toHaveTextContent(
      'PreferenzeUltime scelte disponibili',
    )
    expect(screen.getByText('Nessuna anamnesi inserita.')).toBeInTheDocument()
    expect(screen.getByText('Nessun movimento registrato.')).toBeInTheDocument()
    const snapshot = within(screen.getByLabelText('Riepilogo cliente'))
    expect(await snapshot.findByText('Nessun pacchetto acquistato')).toBeVisible()
    const appointment = await snapshot.findByRole('link', { name: /Programmata/ })
    expect(appointment.getAttribute('href')).toContain(`sessione=${seedIds.sessions.chiaraPlanned}`)
    await user.click(complete)
    await waitFor(() => {
      expect(router.state.location.search).toBe('?editor=edit')
    })
  })

  it('does not present a cancelled appointment as upcoming', async () => {
    const session = getDb().sessions.find((item) => item.id === seedIds.sessions.chiaraPlanned)
    if (!session) throw new Error('Missing fixture')
    session.status = 'CANCELLED'
    renderClients(`/clienti/${clients.chiara}`)
    expect(await screen.findByText('Nessun appuntamento in programma')).toBeVisible()
  })

  it('archives and restores the client, keeping the data', async () => {
    const user = userEvent.setup()
    renderClients(`/clienti/${clients.andrea}`)
    await screen.findByRole('heading', { level: 1, name: 'Andrea Bruno' })
    expect(
      screen.getByText(
        "L'archiviazione conserva tutti i dati. Puoi riattivare il cliente in qualsiasi momento.",
      ),
    ).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Archivia cliente' }))
    const confirm = await screen.findByRole('alertdialog', { name: 'Archiviare il cliente?' })
    expect(confirm).toHaveTextContent('I dati e le note vengono conservati.')
    await user.click(within(confirm).getByRole('button', { name: 'Archivia' }))

    await waitFor(() => {
      expect(screen.getByTestId('client-status')).toHaveTextContent('Cliente archiviato')
    })
    expect(mockClient(clients.andrea)).toMatchObject({ archived: true, phone: '+39 328 111 2233' })

    await user.click(screen.getByRole('button', { name: 'Riattiva cliente' }))
    const restore = await screen.findByRole('alertdialog', { name: 'Riattivare il cliente?' })
    await user.click(within(restore).getByRole('button', { name: 'Riattiva' }))
    await waitFor(() => {
      expect(screen.getByTestId('client-status')).toHaveTextContent('Cliente attivo')
    })
    expect(mockClient(clients.andrea).archived).toBe(false)
  })

  it('moves an archived client to "Archiviati" in the desktop list', async () => {
    const user = userEvent.setup()
    renderClients(`/clienti/${clients.andrea}`, { desktop: true })
    await screen.findByRole('heading', { level: 1, name: 'Andrea Bruno' })
    expect(screen.getAllByTestId('client-row')).toHaveLength(12)
    await user.click(screen.getByRole('button', { name: 'Archivia cliente' }))
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Archivia' }),
    )
    await waitFor(() => {
      expect(screen.getAllByTestId('client-row')).toHaveLength(11)
    })
    await user.click(screen.getByRole('radio', { name: 'Archiviati' }))
    expect(screen.getAllByTestId('client-row').map((row) => row.textContent)).toEqual([
      expect.stringContaining('Andrea Bruno'),
      expect.stringContaining('Davide Costa'),
      expect.stringContaining('Ilaria Giordano'),
    ])
  })

  it('shows "Elemento non disponibile" for an unknown client', async () => {
    renderClients('/clienti/00000000-0000-4000-8000-000000000000')
    expect(
      await screen.findByRole('heading', { name: 'Elemento non disponibile' }),
    ).toBeInTheDocument()
  })

  it('"Nuovo appuntamento" opens the session editor with the client fixed and saves', async () => {
    const user = userEvent.setup()
    const { router } = renderClients(`/clienti/${clients.martina}`)
    await screen.findByRole('heading', { level: 1, name: 'Martina Rossi' })
    const actions = screen.getByRole('group', { name: 'Azioni rapide' })
    await user.click(within(actions).getByRole('button', { name: 'Nuovo appuntamento' }))
    await waitFor(() => {
      expect(router.state.location.search).toBe('?appuntamento=new')
    })
    const dialog = await screen.findByRole('dialog', { name: 'Nuovo appuntamento' })
    const chip = await within(dialog).findByTestId('client-combobox-selected')
    expect(chip).toHaveTextContent('Martina Rossi')
    expect(within(chip).queryByRole('button', { name: /Cambia/ })).not.toBeInTheDocument()
    // The proposal (Martina's Personal package) is applied on opening.
    await waitFor(() => {
      expect(selectValue(within(dialog).getByLabelText('Servizio'))).toBe(seedIds.services.personal)
    })

    const day = toLocalDate(addDays(new Date(), 10))
    const before = getDb().sessions.length
    fireEvent.change(within(dialog).getByLabelText('Data'), { target: { value: day } })
    fireEvent.change(within(dialog).getByLabelText('Ora di inizio'), { target: { value: '07:00' } })
    // Provisional never blocks (the day may be the seed's all-day "Ferie").
    await user.click(within(dialog).getByRole('button', { name: 'Provvisorio' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Nuovo appuntamento' })).not.toBeInTheDocument()
    })
    expect(getDb().sessions).toHaveLength(before + 1)
    const saved = getDb().sessions.find((s) => s.startDate === `${day}T07:00:00`)
    expect(saved?.status).toBe('PROVISIONAL')
    expect(getDb().participants.filter((p) => p.sessionId === saved?.id)).toEqual([
      expect.objectContaining({ clientId: clients.martina }),
    ])

    // Provisional: the WhatsApp reminder is offered only once it is confirmed.
    expect(screen.queryByRole('dialog', { name: 'Promemoria su WhatsApp' })).toBeNull()

    expect(await screen.findByText('Appuntamento salvato')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Apri in agenda' }))
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/agenda')
    })
    expect(router.state.location.search).toBe(
      `?vista=giorno&data=${day}&sessione=${saved?.id ?? ''}`,
    )
  })

  it('"Nuovo pacchetto" opens the package editor with the client fixed and registers it', async () => {
    const user = userEvent.setup()
    const { router } = renderClients(`/clienti/${clients.lorenzo}`)
    await screen.findByRole('heading', { level: 1, name: 'Lorenzo Ricci' })
    await user.click(screen.getByRole('button', { name: 'Nuovo pacchetto' }))
    await waitFor(() => {
      expect(router.state.location.search).toBe('?pacchetto=new')
    })
    const dialog = await screen.findByRole('dialog', { name: 'Assegna pacchetto' })
    const chip = await within(dialog).findByTestId('client-combobox-selected')
    expect(chip).toHaveTextContent('Lorenzo Ricci')
    expect(within(chip).queryByRole('button', { name: /Cambia/ })).not.toBeInTheDocument()

    await pickOption(user, within(dialog).getByLabelText('Servizio'), 'Personal training')
    await user.type(within(dialog).getByLabelText('Prezzo totale del pacchetto (€)'), '250')
    await user.click(within(dialog).getByRole('button', { name: 'Registra' }))
    const confirm = await screen.findByRole('alertdialog', {
      name: 'Registrare il pacchetto da pagare?',
    })
    await user.click(within(confirm).getByRole('button', { name: 'Conferma pacchetto da pagare' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Assegna pacchetto' })).not.toBeInTheDocument()
    })
    const created = getDb().packages.find(
      (p) => p.clientId === clients.lorenzo && p.priceCents === 25000,
    )
    expect(created).toMatchObject({ serviceId: seedIds.services.personal, kind: 'LESSONS' })

    expect(await screen.findByText('Pacchetto registrato')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Apri pacchetto' }))
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(`/pacchetti/${created?.id ?? ''}`)
    })
  })

  it('"WhatsApp" opens the chat when the client has a phone number', async () => {
    renderClients(`/clienti/${clients.martina}`)
    const link = await screen.findByRole('link', { name: 'Scrivi su WhatsApp a Martina Rossi' })
    expect(link).toHaveAttribute('href', 'https://wa.me/393331234567')
    expect(link).toHaveAttribute('target', '_blank')
  })

  it('"WhatsApp" without a phone asks for the number, saves it and then offers the chat', async () => {
    const user = userEvent.setup()
    renderClients(`/clienti/${clients.chiara}`)
    await user.click(
      await screen.findByRole('button', { name: 'Aggiungi il numero WhatsApp di Chiara Marino' }),
    )
    const dialog = await screen.findByRole('dialog', { name: 'Numero WhatsApp' })
    // jsdom has no Contact Picker API: paste and typing are offered.
    expect(within(dialog).queryByRole('button', { name: 'Scegli dai contatti' })).toBeNull()
    const field = within(dialog).getByLabelText('Numero di telefono')
    await user.type(field, '12')
    await user.click(within(dialog).getByRole('button', { name: 'Salva numero' }))
    expect(within(dialog).getByText('Inserisci un numero di telefono valido.')).toBeVisible()

    await navigator.clipboard.writeText('Ciao!')
    await user.click(within(dialog).getByRole('button', { name: 'Incolla numero' }))
    expect(
      await within(dialog).findByText("Negli appunti non c'è un numero di telefono valido."),
    ).toBeVisible()
    await navigator.clipboard.writeText(' 347 000 1122 ')
    await user.click(within(dialog).getByRole('button', { name: 'Incolla numero' }))
    await waitFor(() => {
      expect(field).toHaveValue('347 000 1122')
    })
    await user.click(within(dialog).getByRole('button', { name: 'Salva numero' }))
    const open = await within(dialog).findByRole('link', { name: 'Apri WhatsApp' })
    expect(open).toHaveAttribute('href', 'https://wa.me/393470001122')
    expect(mockClient(clients.chiara).phone).toBe('347 000 1122')
  })

  it('on iPhone without the contact picker explains how to enable it in Safari', async () => {
    const userAgent = vi
      .spyOn(navigator, 'userAgent', 'get')
      .mockReturnValue(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15',
      )
    onTestFinished(() => {
      userAgent.mockRestore()
    })
    const user = userEvent.setup()
    renderClients(`/clienti/${clients.chiara}`)
    await user.click(
      await screen.findByRole('button', { name: 'Aggiungi il numero WhatsApp di Chiara Marino' }),
    )
    const dialog = await screen.findByRole('dialog', { name: 'Numero WhatsApp' })
    const help = within(dialog).getByTestId('ios-contacts-help')
    expect(help).not.toHaveAttribute('open')
    await user.click(within(help).getByText("Vuoi scegliere il numero dalla rubrica dell'iPhone?"))
    expect(help).toHaveAttribute('open')
    expect(within(help).getByText('Attiva «Contact Picker API».')).toBeVisible()
  })

  it('links the balance to the packages list and the appointment history', async () => {
    renderClients(`/clienti/${clients.martina}`)
    const balance = await screen.findByTestId('client-section-balance')
    expect(within(balance).getByRole('link', { name: 'Pacchetti e utilizzi' })).toHaveAttribute(
      'href',
      `/pacchetti?cliente=${clients.martina}`,
    )
    expect(within(balance).getByRole('link', { name: 'Storico appuntamenti' })).toHaveAttribute(
      'href',
      `/clienti/${clients.martina}/appuntamenti`,
    )
  })

  it('hides the quick actions for an archived client (Swift)', async () => {
    renderClients(`/clienti/${clients.davide}`)
    await screen.findByRole('heading', { level: 1, name: 'Davide Costa' })
    expect(screen.queryByRole('group', { name: 'Azioni rapide' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Nuovo appuntamento' })).not.toBeInTheDocument()
  })

  it('opens the editor with "Modifica"', async () => {
    const user = userEvent.setup()
    const { router } = renderClients(`/clienti/${clients.martina}`)
    await screen.findByRole('heading', { level: 1, name: 'Martina Rossi' })
    await user.click(screen.getByRole('button', { name: 'Modifica' }))
    await waitFor(() => {
      expect(router.state.location.search).toBe('?editor=edit')
    })
    expect(await screen.findByRole('heading', { name: 'Modifica cliente' })).toBeInTheDocument()
  })
})
