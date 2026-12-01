import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { getDb, mutateDb } from '@/mocks/db'
import { API } from '@/mocks/handlers/utils'
import { server } from '@/mocks/node'
import { seedIds } from '@/mocks/seed'
import { captureRequests, renderAgenda } from './helpers'

const { sessions: ids, packages, clients } = seedIds

async function openDetail(id: string, title: string) {
  const result = renderAgenda(`/agenda?sessione=${id}`, { desktop: true })
  const dialog = await screen.findByRole('dialog', { name: title })
  await within(dialog).findByTestId('session-detail')
  return { ...result, dialog }
}

afterEach(() => {
  server.events.removeAllListeners()
})

describe('SessionDetailSheet', () => {
  it('PLANNED: times, participant links, status actions, Modifica and Sposta', async () => {
    const { dialog, router } = await openDetail(ids.martinaToday, 'Personal training')
    expect(within(dialog).getByTestId('session-status')).toHaveTextContent('Programmata')
    expect(dialog).toHaveTextContent('60 minuti')
    expect(within(dialog).getByRole('link', { name: /Martina Rossi/ })).toHaveAttribute(
      'href',
      `/clienti/${clients.martina}`,
    )
    expect(
      within(dialog).getByRole('link', {
        name: '1 lezione da pacchetto · nessun addebito singolo',
      }),
    ).toHaveAttribute('href', `/pacchetti/${packages.martina}`)
    for (const name of [
      'Segna come completata',
      'Annulla appuntamento',
      'Segna assenza',
      'Sposta',
    ]) {
      expect(within(dialog).getByRole('button', { name })).toBeInTheDocument()
    }
    expect(dialog).toHaveTextContent(
      'Nessuna penale per annullamento o assenza. Completa la lezione solo dopo averla svolta.',
    )
    await userEvent.setup().click(within(dialog).getByRole('button', { name: 'Modifica' }))
    expect(new URLSearchParams(router.state.location.search).get('appuntamento')).toBe(
      ids.martinaToday,
    )
  })

  it('group: paid toggle per direct payer and the Bianco/Nero switch', async () => {
    const user = userEvent.setup()
    const { dialog } = await openDetail(ids.groupToday, 'Pilates')
    expect(within(dialog).getByRole('heading', { name: 'Partecipanti' })).toBeInTheDocument()
    expect(within(dialog).getAllByRole('link', { name: /lezione da pacchetto/ })).toHaveLength(2)
    // Package users: automatic "Pagato", no toggle.
    const packagePaid = within(dialog).getAllByTestId('package-paid')
    expect(packagePaid).toHaveLength(2)
    expect(packagePaid[0]).toHaveTextContent('Pagato (con pacchetto)')
    expect(within(dialog).getAllByRole('button', { name: /^Pagato:/ })).toHaveLength(1)
    const paid = within(dialog).getByRole('button', { name: 'Pagato: Elena De Luca' })
    expect(paid).toHaveAttribute('aria-pressed', 'false')
    await user.click(paid)
    await waitFor(() => {
      expect(
        getDb().participants.find(
          (p) => p.sessionId === ids.groupToday && p.clientId === clients.elena,
        )?.paid,
      ).toBe(true)
    })
    await waitFor(() => {
      expect(paid).toHaveAttribute('aria-pressed', 'true')
    })
    // Elena pays cash: Nero by default; the chip switches every direct payer to Bianco.
    const accounting = within(dialog).getByRole('button', { name: 'Contabilità: nero' })
    expect(accounting).toHaveTextContent('Nero')
    await user.click(accounting)
    await waitFor(() => {
      expect(within(dialog).getByRole('button', { name: 'Contabilità: bianco' })).toHaveTextContent(
        'Bianco',
      )
    })
  })

  it('Bianco/Nero on a group: a failing participant is named, the others are updated', async () => {
    const user = userEvent.setup()
    const elena = getDb().participants.find(
      (p) => p.sessionId === ids.groupToday && p.clientId === clients.elena,
    )
    if (!elena) throw new Error('seed participant missing')
    mutateDb((db) => {
      db.participants.push({
        ...elena,
        id: '9a710000-0000-4000-8000-0000000000bb',
        clientId: clients.lorenzo,
      })
    })
    server.use(
      http.put(`${API}/agenda/sessions/:id/participants/:participantId`, ({ params }) =>
        params.participantId === elena.id
          ? HttpResponse.json({ message: 'boom' }, { status: 500 })
          : undefined,
      ),
    )
    const { dialog } = await openDetail(ids.groupToday, 'Pilates')
    await user.click(within(dialog).getByRole('button', { name: 'Contabilità: nero' }))
    expect(
      await screen.findByText(
        'Non è stato possibile aggiornare: Elena De Luca. Gli altri partecipanti sono stati aggiornati.',
      ),
    ).toBeInTheDocument()
    expect(getDb().participants.find((p) => p.id === elena.id)?.black).toBe(true)
    expect(
      getDb().participants.find((p) => p.id === '9a710000-0000-4000-8000-0000000000bb')?.black,
    ).toBe(false)
  })

  it('COMPLETED: locked, no Modifica nor status actions', async () => {
    const { dialog } = await openDetail(ids.sofiaCompleted, 'Pilates')
    expect(dialog).toHaveTextContent(
      'Lezione completata: orario, partecipanti e addebiti sono bloccati.',
    )
    expect(within(dialog).queryByRole('button', { name: 'Modifica' })).not.toBeInTheDocument()
    expect(
      within(dialog).queryByRole('button', { name: 'Segna come completata' }),
    ).not.toBeInTheDocument()
    expect(within(dialog).queryByRole('button', { name: 'Sposta' })).not.toBeInTheDocument()
    expect(dialog).toHaveTextContent('disfa gli effetti economici collegati')
  })

  it('NO_SHOW: "Riporta a programmata" after the Swift confirmation', async () => {
    const user = userEvent.setup()
    const { dialog } = await openDetail(ids.chiaraNoShow, 'Personal training')
    expect(dialog).toHaveTextContent('Nessun addebito e nessuna lezione scalata dal pacchetto.')
    // Closed session: no editor (it would only fail or silently reopen it).
    expect(within(dialog).queryByRole('button', { name: 'Modifica' })).not.toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Riporta a programmata' }))
    const confirm = await screen.findByRole('alertdialog', { name: "Ripristinare l'appuntamento?" })
    await user.click(within(confirm).getByRole('button', { name: 'Riporta a programmata' }))
    await waitFor(() => {
      expect(getDb().sessions.find((s) => s.id === ids.chiaraNoShow)?.status).toBe('PLANNED')
    })
    await waitFor(() => {
      expect(within(dialog).getByTestId('session-status')).toHaveTextContent('Programmata')
    })
  })

  it('PROVISIONAL: "Conferma appuntamento" makes it PLANNED', async () => {
    const user = userEvent.setup()
    const { dialog } = await openDetail(ids.lorenzoProvisional, 'Personal training')
    await user.click(within(dialog).getByRole('button', { name: 'Conferma appuntamento' }))
    await waitFor(() => {
      expect(getDb().sessions.find((s) => s.id === ids.lorenzoProvisional)?.status).toBe('PLANNED')
    })
  })

  it('cancels after "Annullare l\'appuntamento?" keeping the participants', async () => {
    const user = userEvent.setup()
    const { dialog } = await openDetail(ids.chiaraPlanned, 'Personal training')
    await user.click(within(dialog).getByRole('button', { name: 'Annulla appuntamento' }))
    const confirm = await screen.findByRole('alertdialog', { name: "Annullare l'appuntamento?" })
    expect(confirm).toHaveTextContent('Annullamento e assenza non applicano penali')
    await user.click(within(confirm).getByRole('button', { name: 'Annulla appuntamento' }))
    await waitFor(() => {
      expect(getDb().sessions.find((s) => s.id === ids.chiaraPlanned)?.status).toBe('CANCELLED')
    })
    expect(getDb().participants.filter((p) => p.sessionId === ids.chiaraPlanned)).toHaveLength(1)
  })

  it('completion pre-check: friendly message, no confirmation, no request', async () => {
    const user = userEvent.setup()
    const requests = captureRequests()
    const { dialog } = await openDetail(ids.andreaExhausted, 'Personal training')
    await user.click(within(dialog).getByRole('button', { name: 'Segna come completata' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Il pacchetto di Andrea Bruno non ha lezioni residue',
    )
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(requests.some((r) => r.path.endsWith('/complete'))).toBe(false)
  })

  it('deletes after "Eliminare l\'appuntamento?"', async () => {
    const user = userEvent.setup()
    const { dialog, router } = await openDetail(ids.chiaraPlanned, 'Personal training')
    await user.click(within(dialog).getByRole('button', { name: 'Elimina appuntamento' }))
    const confirm = await screen.findByRole('alertdialog', { name: "Eliminare l'appuntamento?" })
    expect(confirm).toHaveTextContent("L'appuntamento verrà rimosso. L'azione non è reversibile.")
    await user.click(within(confirm).getByRole('button', { name: 'Elimina' }))
    expect(await screen.findByText('Appuntamento eliminato')).toBeInTheDocument()
    expect(getDb().sessions.some((s) => s.id === ids.chiaraPlanned)).toBe(false)
    expect(router.state.location.search).not.toContain('sessione=')
  })

  it('a deleted or unknown session reads "non esiste più"', async () => {
    renderAgenda('/agenda?sessione=5e550000-0000-4000-8000-0000000000ff', { desktop: true })
    expect(await screen.findByText('Questo appuntamento non esiste più.')).toBeInTheDocument()
  })
})
