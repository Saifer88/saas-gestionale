import json
import sys
sys.path.insert(0, '../.agents/tasks/push-overview/scripts')
from sub import sub

# ---- registry: extra toggle of the daily summary
sub('src/features/notifications/types.ts', [
    ("""export interface NotificationTypeDefinition {
  key: NotificationTypeKey
  icon: LucideIcon
  option: NotificationOption
}""", """export interface NotificationTypeDefinition {
  key: NotificationTypeKey
  icon: LucideIcon
  option: NotificationOption
  /** A second on/off choice shown under the option (e.g. the amount in the daily summary). */
  toggle?: { field: 'includeAmount' }
}"""),
    ("""    option: { kind: 'time', field: 'time' },
  },""", """    option: { kind: 'time', field: 'time' },
    toggle: { field: 'includeAmount' },
  },"""),
])

# ---- push.ts: the real backend sends the push itself, only the mock shows it locally
sub('src/features/notifications/push.ts', [
    ("import { getVapidPublicKey, sendTestPush, subscribePush, unsubscribePush } from '@/api/push'",
     "import { getVapidPublicKey, sendTestPush, subscribePush, unsubscribePush } from '@/api/push'\nimport { apiMocksEnabled } from '@/auth/demo'"),
    ("""/** Mock mode only: asks `/api/push/test` for a payload and shows it as a real push would. */
export async function showTestNotification(type: string): Promise<void> {
  const registration = await requireRegistration()
  const payload = await sendTestPush(type)
  await registration.showNotification(""", """/**
 * Asks `POST /api/push/test` for a push of `type`. The real backend delivers it through the
 * push service to this device's subscription; the mock cannot, so there the payload it returns
 * is shown locally the way the service worker would.
 */
export async function showTestNotification(type: string): Promise<void> {
  const registration = await requireRegistration()
  const payload = await sendTestPush(type)
  if (!apiMocksEnabled) return
  await registration.showNotification("""),
])

# ---- NotificationSettings.tsx
p = 'src/features/notifications/NotificationSettings.tsx'
s = open(p).read()


import re as _re


def rep(a, b):
    global s
    pat = _re.escape(a).replace('\\\n', '\n\n?')
    m = _re.search(pat, s)
    assert m, a[:70]
    s = s[:m.start()] + b + s[m.end():]


rep("import { apiMocksEnabled } from '@/auth/demo'\n", "")
rep("import { getNotificationPreferences,", "import { getNotificationPreferences,") if False else None
rep("""import type { NotificationPreferences } from '@/api/types'""", """import { getVapidPublicKey, pushKeys } from '@/api/push'
import type { NotificationPreferences } from '@/api/types'""")
rep("""  const [testing, setTesting] = useState(false)
""", """  const [testing, setTesting] = useState<NotificationTypeKey | null>(null)
  // `testEnabled`: `POST /api/push/test` exists on this server (dev stacks); else the buttons stay hidden.
  const vapid = useQuery({
    queryKey: pushKeys.vapidKey,
    queryFn: ({ signal }) => getVapidPublicKey(signal),
    enabled: state === 'subscribed',
    retry: false,
  })
  const testEnabled = state === 'subscribed' && vapid.data?.testEnabled === true
  const sendTest = (type: NotificationTypeKey) => {
    setTesting(type)
    showTestNotification(type)
      .then(() => toast.success(t('notifications.testSent')))
      .catch(() => toast.error(t('notifications.testError')))
      .finally(() => {
        setTesting(null)
      })
  }
""")
a = s.index("      {apiMocksEnabled && state === 'subscribed' && (")
b = s.index("    </div>\n  )\n}\n\nfunction TimeOption")
s = s[:a] + """      {testEnabled && (
        <div
          role="group"
          aria-label={t('notifications.testTitle')}
          className="mt-4 flex flex-wrap gap-2"
          data-testid="push-test"
        >
          {notificationTypes.map(({ key }) => (
            <Button
              key={key}
              type="button"
              variant="outline"
              className="w-full sm:w-auto"
              disabled={testing !== null}
              onClick={() => {
                sendTest(key)
              }}
            >
              <Send aria-hidden="true" />
              {t(`notifications.types.${key}.test`)}
            </Button>
          ))}
        </div>
      )}
""" + s[b:]
rep("""import {
  notificationTypes,
  TIME_PATTERN,
  type LeadTime,
  type NotificationTypeDefinition,
} from './types'""", """import {
  notificationTypes,
  TIME_PATTERN,
  type LeadTime,
  type NotificationTypeDefinition,
  type NotificationTypeKey,
} from './types'""")

# TypeRow: toggle under the option
rep("  const { key, icon: Icon, option } = definition\n", "  const { key, icon: Icon, option, toggle } = definition\n")
rep("  const optionId = useId()\n  const descriptionId = useId()\n  return (\n    <li",
    "  const optionId = useId()\n  const descriptionId = useId()\n  const toggleId = useId()\n  const toggleHintId = useId()\n  return (\n    <li")
rep("""              />
            )}
          </div>
        </div>
      </div>
    </li>""", """              />
            )}
          </div>
          {toggle && (
            <div className="flex min-h-11 items-start justify-between gap-4 pt-3 pl-13">
              <div className="min-w-0">
                <label htmlFor={toggleId} className="text-[0.9375rem]">
                  {t(`notifications.types.${key}.${toggle.field}`)}
                </label>
                <p id={toggleHintId} className="mt-0.5 text-sm text-muted-foreground">
                  {t(`notifications.types.${key}.${toggle.field}Hint`)}
                </p>
              </div>
              <Switch
                id={toggleId}
                size="lg"
                className="mt-0.5"
                checked={current[toggle.field] === true}
                aria-describedby={toggleHintId}
                onCheckedChange={(checked) => {
                  onChange({ [toggle.field]: checked })
                }}
              />
            </div>
          )}
        </div>
      </div>
    </li>""")
open(p, 'w').write(s)

# ---- i18n
p = 'src/i18n/locales/it/settings.json'
d = json.load(open(p))
n = d['notifications']
n['types']['lessonStart']['test'] = 'Prova: inizio lezione'
n['types']['dailySummary']['test'] = 'Prova: riepilogo'
n['types']['dailySummary']['includeAmount'] = 'Incasso previsto nel testo'
n['types']['dailySummary']['includeAmountHint'] = (
    "Il riepilogo indica l'incasso previsto della giornata. La modalità privacy dell'app non può "
    "nasconderlo: se non vuoi che compaia a schermo bloccato, disattiva questa opzione o regola le "
    "notifiche nelle impostazioni del dispositivo."
)
n['testTitle'] = 'Notifica di prova'
n.pop('test', None)
json.dump(d, open(p, 'w'), ensure_ascii=False, indent=2)
open(p, 'a').write('\n')
print('ok')
