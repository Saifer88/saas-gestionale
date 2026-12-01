import sys
sys.path.insert(0, '../.agents/tasks/push-overview/scripts')
from sub import sub

sub('src/mocks/handlers/notifications.ts', [
    ("""    const stored = getDb().notificationPreferences
    // A state saved by an older mock version has no `includeAmount`.
    return HttpResponse.json({
      ...stored,
      dailySummary: {
        ...stored.dailySummary,
        includeAmount: stored.dailySummary.includeAmount ?? true,
      },
    })""", """    const stored = getDb().notificationPreferences
    // A state saved by an older mock version has no `includeAmount`.
    const summary: { includeAmount?: boolean } = stored.dailySummary
    return HttpResponse.json({
      ...stored,
      dailySummary: { ...stored.dailySummary, includeAmount: summary.includeAmount ?? true },
    })"""),
    ("""    const { lessonStart, dailySummary } = body as NotificationPreferences
""", """    const { lessonStart, dailySummary } = body as NotificationPreferences
    // Optional in the request like the backend DTO (`Boolean`, default true).
    const sent: { includeAmount?: boolean } = dailySummary
"""),
    ("        includeAmount: dailySummary.includeAmount ?? true,", "        includeAmount: sent.includeAmount ?? true,"),
])
sub('src/mocks/handlers/services.ts', [
    ("  const wanted = key(String(name ?? ''))", "  const wanted = key(typeof name === 'string' ? name : '')"),
    ("    const name = key(String(item.name ?? ''))", "    const name = key(item.name)"),
    ("    rate.name = String(item.name).trim()", "    rate.name = item.name.trim()"),
])
sub('src/api/types.ts', [("export type Overview = {", "export interface Overview {")])
