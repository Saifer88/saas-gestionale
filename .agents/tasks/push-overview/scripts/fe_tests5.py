import sys
sys.path.insert(0, '../.agents/tasks/push-overview/scripts')
from sub import sub

sub('src/mocks/__tests__/handlers.test.ts', [
    ("    await updateService(created.id, { ...created, name: 'Yoga flow' })",
     "    // Without `rates` only the service fields change.\n    await updateService(created.id, { name: 'Yoga flow', description: '', durationMinutes: 75, colorHex: '' })"),
    ("""    expect(updated.rates.map((r) => [r.name, r.archived, r.sortOrder])).toEqual([
      ['Coppia', false, 0],
      ['Trio', false, 1],
      ['Standard', true, 0],
    ])""", """    // Archived rates included, by sortOrder then price.
    expect(updated.rates.map((r) => [r.name, r.archived, r.sortOrder])).toEqual([
      ['Standard', true, 0],
      ['Coppia', false, 0],
      ['Trio', false, 1],
    ])"""),
])
sub('src/mocks/__tests__/courses.test.ts', [
    ("""      priceCents: 9000,
      expiresOn: null,
      notes: '',
      paymentMethod: 'CASH',
      invoiceDate: null,
      black: true,
      kind: 'TIME',""", """      priceCents: 9000,
      expiresOn: formatLocalDateTime(new Date(Date.now() + 90 * 24 * 3600 * 1000)),
      notes: '',
      paymentMethod: 'CASH',
      invoiceDate: null,
      black: true,
      kind: 'TIME',"""),
])
sub('src/mocks/__tests__/packages.test.ts', [
    ("""  it('purchases a package (201); TIME capacity defaults to 10', async () => {
    const lessons = await purchasePackage(purchase())
    expect(lessons).toMatchObject({ capacity: 5, usedCredits: 0, remainingCredits: 5 })
    const { capacity: _capacity, ...withoutCapacity } = purchase({ kind: 'TIME' })
    const time""", """  it('purchases a package (201); TIME needs an expiry, capacity defaults to 10', async () => {
    const lessons = await purchasePackage(purchase())
    expect(lessons).toMatchObject({ capacity: 5, usedCredits: 0, remainingCredits: 5 })
    const noExpiry = await failure(purchasePackage(purchase({ kind: 'TIME', expiresOn: null })))
    expect(noExpiry.status).toBe(400)
    expect(noExpiry.message).toBe('Un pacchetto a tempo richiede una data di scadenza.')
    const { capacity: _capacity, ...withoutCapacity } = purchase({
      kind: 'TIME',
      expiresOn: '2099-12-31T23:59:59',
    })
    const time"""),
])
sub('src/features/notifications/__tests__/NotificationSettings.test.tsx', [
    ("{ ...defaultNotificationPreferences, dailySummary: { enabled: false, time: '07:30' } },",
     "{\n        ...defaultNotificationPreferences,\n        dailySummary: { enabled: false, time: '07:30', includeAmount: true },\n      },"),
])
sub('e2e/notifications.spec.ts', [
    ("        dailySummary: { enabled: false, time: '07:30' },\n      })",
     "        dailySummary: { enabled: false, time: '07:30', includeAmount: true },\n      })"),
])
