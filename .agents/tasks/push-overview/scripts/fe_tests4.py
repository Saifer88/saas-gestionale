import sys
sys.path.insert(0, '../.agents/tasks/push-overview/scripts')
from sub import sub

sub('src/mocks/__tests__/handlers.test.ts', [
    ("'Inserisci nomi di tariffa non vuoti e distinti.'", "'Inserire nomi di tariffa non vuoti e distinti.'")])

p = 'src/features/services/__tests__/ServiceEditor.test.tsx'
s = open(p).read()
a = s.index("  it('retries a partially failed create without duplicating the service'")
s = s[:a] + """  it('saves the service and its rates in one request; a failure saves nothing and the retry creates once', async () => {
    const user = userEvent.setup()
    let failures = 1
    let requests = 0
    server.use(
      http.post('*/api/services', () => {
        requests += 1
        if (failures <= 0) return undefined
        failures -= 1
        return HttpResponse.json(
          {
            status: 500,
            error: 'Internal Server Error',
            message: 'boom',
            details: [],
            timestamp: '',
          },
          { status: 500 },
        )
      }),
    )
    const dialog = await openEditor('/servizi?servizio=new', 'Nuovo servizio')
    await user.type(within(dialog).getByLabelText('Nome'), 'Yoga')
    await user.type(within(rateGroup(dialog, 1)).getByLabelText('Prezzo per persona (€)'), '20')
    await user.click(within(dialog).getByRole('button', { name: 'Salva' }))
    expect(await within(dialog).findByText('Salvataggio non riuscito')).toBeInTheDocument()
    expect(within(dialog).queryByText(/Alcune modifiche/)).not.toBeInTheDocument()
    expect(getDb().services.filter((s) => s.name === 'Yoga')).toHaveLength(0)
    await user.click(within(dialog).getByRole('button', { name: 'Salva' }))
    await waitForClosed()
    expect(requests).toBe(2)
    const yoga = getDb().services.filter((s) => s.name === 'Yoga')
    expect(yoga).toHaveLength(1)
    expect(yoga[0]?.rates.map((r) => [r.name, r.priceCents])).toEqual([['Standard', 2000]])
  })
})
"""
open(p, 'w').write(s)
print('ok')
