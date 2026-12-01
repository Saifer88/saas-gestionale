import sys
sys.path.insert(0, '../.agents/tasks/push-overview/scripts')
from sub import sub

sub('src/mocks/seed.ts', [("dailySummary: { enabled: true, time: '07:30' },", "dailySummary: { enabled: true, time: '07:30', includeAmount: true },")])
sub('src/features/notifications/types.ts', [("dailySummary: { enabled: true, time: '07:30' },", "dailySummary: { enabled: true, time: '07:30', includeAmount: true },")])
sub('src/mocks/handlers/notifications.ts', [
    ("/** GAP endpoints: notification preferences (account level). */", "/** `NotificationResource`: notification preferences (account level). */"),
    ("    return HttpResponse.json(getDb().notificationPreferences)",
     """    const stored = getDb().notificationPreferences
    // A state saved by an older mock version has no `includeAmount`.
    return HttpResponse.json({
      ...stored,
      dailySummary: {
        ...stored.dailySummary,
        includeAmount: stored.dailySummary.includeAmount ?? true,
      },
    })"""),
    ("      dailySummary: { enabled: dailySummary.enabled, time: dailySummary.time },",
     """      dailySummary: {
        enabled: dailySummary.enabled,
        time: dailySummary.time,
        includeAmount: dailySummary.includeAmount ?? true,
      },"""),
])
sub('src/mocks/handlers/push.ts', [
    ("/** GAP endpoints: Web Push subscriptions and the dev-only test push. */", "/** `PushResource`: Web Push subscriptions and the test push (always enabled in the mock). */"),
    ("return HttpResponse.json({ publicKey: MOCK_VAPID_PUBLIC_KEY })", "return HttpResponse.json({ publicKey: MOCK_VAPID_PUBLIC_KEY, testEnabled: true })"),
])
