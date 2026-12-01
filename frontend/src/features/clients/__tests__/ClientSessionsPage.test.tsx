import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { getDb } from '@/mocks/db'
import { seedIds } from '@/mocks/seed'
import { renderClients } from './helpers'

const { clients, sessions } = seedIds

function sessionIdsOf(clientId: string): string[] {
  const db = getDb()
  const ids = new Set(
    db.participants.filter((p) => p.clientId === clientId).map((p) => p.sessionId),
  )
  return db.sessions
    .filter((s) => ids.has(s.id))
    .sort((a, b) => b.startDate.localeCompare(a.startDate))
    .map((s) => s.id)
}

const rowLinks = () => screen.getAllByTestId('client-session')

describe('ClientSessionsPage', () => {
  it("lists the client's sessions newest first, with status, overlap badge and agenda links", async () => {
    const { router } = renderClients(`/clienti/${clients.lorenzo}/appuntamenti`)
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Storico appuntamenti' }),
    ).toBeInTheDocument()
    expect(await screen.findByRole('link', { name: 'Lorenzo Ricci' })).toHaveAttribute(
      'href',
      `/clienti/${clients.lorenzo}`,
    )
    const expected = sessionIdsOf(clients.lorenzo)
    await waitFor(() => {
      expect(rowLinks()).toHaveLength(expected.length)
    })
    const db = getDb()
    expect(rowLinks().map((link) => link.getAttribute('href'))).toEqual(
      expected.map((id) => {
        const day = db.sessions.find((s) => s.id === id)?.startDate.slice(0, 10) ?? ''
        return `/agenda?vista=giorno&data=${day}&sessione=${id}`
      }),
    )

    const provisional = rowLinks()[expected.indexOf(sessions.lorenzoProvisional)]
    expect(provisional).toHaveTextContent('11:00')
    expect(provisional).toHaveTextContent('Personal training')
    expect(provisional).toHaveTextContent('60 min')
    expect(provisional).toHaveTextContent('Provvisorio')
    expect(provisional).not.toHaveTextContent('Sovrapposizione da verificare')

    // Yesterday's PLANNED lesson overlaps Federica's COMPLETED one (another client).
    const planned = rowLinks()[expected.indexOf(sessions.conflictPlanned)]
    expect(planned).toHaveTextContent('Programmata')
    await waitFor(() => {
      expect(planned).toHaveTextContent('Sovrapposizione da verificare')
    })
    expect(screen.getByText(`${String(expected.length)} appuntamenti`)).toBeInTheDocument()
    expect(router.state.location.search).toBe('')
  })

  it('filters by every status, including Annullata, and resets from the empty state', async () => {
    const user = userEvent.setup()
    const { router } = renderClients(`/clienti/${clients.beatrice}/appuntamenti`)
    const select = await screen.findByLabelText('Stato')
    expect(
      within(select)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual([
      'Tutti gli stati',
      'Provvisorio',
      'Programmata',
      'Completata',
      'Annullata',
      'Assenza',
    ])

    await user.selectOptions(select, 'CANCELLED')
    await waitFor(() => {
      expect(router.state.location.search).toBe('?stato=CANCELLED')
    })
    await waitFor(() => {
      expect(rowLinks().length).toBeGreaterThan(0)
    })
    for (const row of rowLinks()) expect(row).toHaveTextContent('Annullata')

    await user.selectOptions(select, 'NO_SHOW')
    expect(await screen.findByRole('heading', { name: 'Nessun appuntamento' })).toBeInTheDocument()
    expect(screen.getByText('Nessun appuntamento con lo stato «Assenza».')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Mostra tutti gli stati' }))
    await waitFor(() => {
      expect(router.state.location.search).toBe('')
    })
    expect(rowLinks()).toHaveLength(sessionIdsOf(clients.beatrice).length)
  })

  it('shows "Nessun appuntamento" for a client without sessions', async () => {
    const db = getDb()
    const withSessions = new Set(db.participants.map((p) => p.clientId))
    const idle = db.clients.find((client) => !withSessions.has(client.id))
    if (!idle) throw new Error('every seed client has sessions')
    renderClients(`/clienti/${idle.id}/appuntamenti`)
    expect(await screen.findByRole('heading', { name: 'Nessun appuntamento' })).toBeInTheDocument()
    expect(screen.queryByTestId('client-session')).not.toBeInTheDocument()
  })

  it('keeps the client list beside it on desktop', async () => {
    renderClients(`/clienti/${clients.lorenzo}/appuntamenti`, { desktop: true })
    await screen.findByRole('heading', { level: 1, name: 'Storico appuntamenti' })
    expect(await screen.findAllByTestId('client-row')).toHaveLength(12)
    expect(
      screen.getAllByTestId('client-row').find((row) => row.textContent.includes('Lorenzo')),
    ).toHaveAttribute('aria-current', 'page')
  })
})
