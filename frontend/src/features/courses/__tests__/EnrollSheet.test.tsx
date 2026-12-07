import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { captureRequests } from '@/features/agenda/__tests__/helpers'
import { getDb, mutateDb } from '@/mocks/db'
import { server } from '@/mocks/node'
import { seedIds } from '@/mocks/seed'
import { addEmptyCourse, renderCourses } from './helpers'
import { optionLabels, selectValue } from '@/test/select'

const { clients, packages, services } = seedIds

function nameOf(clientId: string): string {
  const client = getDb().clients.find((item) => item.id === clientId)
  return client ? `${client.firstName} ${client.lastName}` : ''
}

async function openEnroll(courseId: string) {
  renderCourses(`/corsi/${courseId}?iscrizione=new`)
  const dialog = await screen.findByRole('dialog', { name: 'Iscrivi cliente' })
  return { dialog, combobox: await within(dialog).findByRole('combobox', { name: 'Cliente' }) }
}

describe('EnrollSheet', () => {
  afterEach(() => {
    server.events.removeAllListeners()
  })

  it('offers only active clients with a package of the course service valid today', async () => {
    const user = userEvent.setup()
    const courseId = addEmptyCourse()
    const { combobox } = await openEnroll(courseId)
    await user.click(combobox)
    const listbox = await screen.findByRole('listbox', { name: 'Cliente' })
    const offered = within(listbox)
      .getAllByRole('option')
      .map((option) => option.textContent)
    // Pilates: Giulia and Matteo (TIME), Sofia (LESSONS with lessons left). Never Martina
    // (Personal), Andrea (exhausted), Niccolò (expired, other service) or Elena (no package).
    expect(offered).toHaveLength(3)
    for (const id of [clients.giulia, clients.matteo, clients.sofia]) {
      expect(offered.some((text) => text.includes(nameOf(id)))).toBe(true)
    }
    await user.type(combobox, 'martina')
    expect(within(listbox).queryAllByRole('option')).toHaveLength(0)
  })

  it('preselects the TIME package, then enrolls with clientId and packageId', async () => {
    const user = userEvent.setup()
    const requests = captureRequests()
    const courseId = addEmptyCourse()
    // An older LESSONS Pilates package for Giulia: the TIME one still comes first.
    mutateDb((db) => {
      db.packages.push({
        id: '9ac00000-0000-4000-8000-0000000000aa',
        clientId: clients.giulia,
        serviceId: services.pilates,
        purchasedOn: '2020-01-01T10:00:00',
        priceCents: 10000,
        paid: true,
        capacity: 5,
        expiresOn: null,
        notes: '',
        paymentMethod: 'CASH',
        invoiceDate: null,
        black: true,
        kind: 'LESSONS',
      })
    })
    const { dialog, combobox } = await openEnroll(courseId)
    await user.type(combobox, 'giulia')
    await user.click(await screen.findByRole('option', { name: /Giulia Esposito/ }))
    const select = within(dialog).getByLabelText('Pacchetto')
    const labels = await optionLabels(user, select)
    expect(labels).toHaveLength(2)
    expect(labels[0]).toMatch(/^A tempo · fino al /)
    expect(labels[1]).toMatch(/^5 lezioni rimaste su 5 · /)
    expect(selectValue(select)).toBe(packages.giulia)

    await user.click(within(dialog).getByRole('button', { name: 'Iscrivi' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
    const post = requests.find((r) => r.method === 'POST' && r.path.endsWith('/participants'))
    expect(post?.body).toEqual({ clientId: clients.giulia, packageId: packages.giulia })
    expect(await screen.findByText('Giulia Esposito iscritto al corso')).toBeInTheDocument()
    const participants = await screen.findByTestId('course-participants')
    expect(await within(participants).findByRole('link', { name: 'Giulia Esposito' })).toBeVisible()
  })

  it('shows the backend 409 message inline', async () => {
    const user = userEvent.setup()
    const courseId = addEmptyCourse()
    const { dialog, combobox } = await openEnroll(courseId)
    await user.type(combobox, 'giulia')
    await user.click(await screen.findByRole('option', { name: /Giulia Esposito/ }))
    // Someone else enrolled her in the meantime.
    mutateDb((db) => {
      db.courseParticipants.push({
        id: 'c0e00000-0000-4000-8000-0000000000aa',
        courseId,
        clientId: clients.giulia,
        joinedOn: '2025-01-01T00:00:00',
        packageId: packages.giulia,
        active: true,
        notes: '',
      })
    })
    await user.click(within(dialog).getByRole('button', { name: 'Iscrivi' }))
    const alert = await within(dialog).findByRole('alert')
    expect(alert).toHaveTextContent('Iscrizione non riuscita')
    expect(alert).toHaveTextContent('Il cliente è già iscritto al corso.')
  })

  it('tells when nobody can enroll', async () => {
    const courseId = addEmptyCourse({ serviceId: services.personal })
    // Personal packages: Andrea's is exhausted; expire Martina's.
    mutateDb((db) => {
      const martina = db.packages.find((pkg) => pkg.id === packages.martina)
      if (martina) martina.expiresOn = '2000-01-01T23:59:59'
    })
    const { dialog, combobox } = await openEnroll(courseId)
    expect(combobox).toBeDisabled()
    expect(within(dialog).getByTestId('enroll-no-eligible')).toHaveTextContent(
      'Nessun cliente può iscriversi: serve un pacchetto di Personal training valido oggi',
    )
  })
})
