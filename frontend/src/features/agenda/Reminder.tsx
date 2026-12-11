import { CheckCircle2, ChevronDown } from 'lucide-react'
import { useEffect, useId, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import type { SessionDetail, Uuid } from '@/api/types'
import { Button } from '@/components/ui/button'
import { whatsappMessageUrl } from '@/features/clients/domain/whatsapp'
import { WhatsAppIcon, WhatsAppPhoneSheet } from '@/features/clients/WhatsApp'
import { cn } from '@/lib/cn'
import { useNoOpenDialog } from '@/lib/useNoOpenDialog'
import {
  clientReminder,
  remindable,
  sessionsByClient,
  type ClientReminder,
  type ReminderKind,
} from './domain/reminder'
import { useAgendaLookups } from './useAgenda'
import { useAgendaPreferences } from './useAgendaPreferences'
import './reminder.css'

const COMPACT_AFTER_MS = 3000

/** Sessions just booked or moved: the reminder prompt offers one message per opted-in client. */
export interface ReminderRequest {
  kind: ReminderKind
  sessions: SessionDetail[]
}

/**
 * "Invia promemoria": opens WhatsApp on the client's chat with the reminder prefilled; without a
 * number it opens the client's WhatsApp number screen first (same as the client page).
 */
export function ReminderButton({
  reminder,
  label,
  sent = false,
  onSent,
  size = 'default',
  tone = 'outline',
  className,
}: {
  reminder: ClientReminder
  /** `whatsapp`: solid WhatsApp-green call to action. */
  tone?: 'outline' | 'whatsapp'
  label: string
  sent?: boolean
  onSent?: () => void
  size?: 'default' | 'sm'
  className?: string
}) {
  const { t } = useTranslation('agenda')
  const [asking, setAsking] = useState(false)
  const url = whatsappMessageUrl(reminder.phone, reminder.message)
  const whatsapp = tone === 'whatsapp'
  const look = cn(
    'justify-start',
    whatsapp && 'border-0 bg-[#1DA851] text-white hover:bg-[#178f45] hover:text-white',
    sent && 'border-success/50',
    className,
  )
  const content = (
    <>
      {sent ? (
        <CheckCircle2 className="size-4 text-success" aria-hidden="true" />
      ) : (
        <WhatsAppIcon className={cn('size-4', whatsapp && 'size-5 text-current')} />
      )}
      {label}
    </>
  )
  return (
    <>
      {url ? (
        <Button asChild variant="outline" size={size} className={look}>
          <a href={url} target="_blank" rel="noopener noreferrer" onClick={onSent}>
            {content}
          </a>
        </Button>
      ) : (
        <Button
          variant="outline"
          size={size}
          className={look}
          onClick={() => {
            setAsking(true)
          }}
        >
          {content}
        </Button>
      )}
      {asking && (
        <WhatsAppPhoneSheet
          clientId={reminder.clientId}
          name={reminder.name}
          message={reminder.message}
          openLabel={t('reminderPrompt.sendNumber')}
          onOpened={onSent}
          onClose={() => {
            setAsking(false)
          }}
        />
      )}
    </>
  )
}

/**
 * Reminder after an appointment is booked/moved (Settings → "Promemoria su WhatsApp"), without
 * blocking the agenda: a WhatsApp-green tab "Invia promemoria a <cliente>" slides in on the right
 * edge and shrinks to the icon after 3 s. One client: the tab opens WhatsApp with the message
 * prefilled (or the client's number screen first, as on the client page). Several clients: it
 * opens a small non-modal panel with one button each. It stays until sent or replaced by the next
 * booking.
 */
export function ReminderPrompt({
  request,
  onClose,
}: {
  request: ReminderRequest | null
  onClose: () => void
}) {
  const { t } = useTranslation('agenda')
  const lookups = useAgendaLookups()
  const preferences = useAgendaPreferences()
  const panelId = useId()
  const [now] = useState(() => new Date())
  const [sent, setSent] = useState<ReadonlySet<Uuid>>(new Set())
  const [expanded, setExpanded] = useState(false)
  // The client's number screen: outside the tab, which hides while any sheet is open.
  const [asking, setAsking] = useState<ClientReminder | null>(null)
  // The tab names the client for a moment, then shrinks to the WhatsApp icon.
  const [compact, setCompact] = useState(false)
  const [shown, setShown] = useState(request)
  const pageFree = useNoOpenDialog()
  if (shown !== request) {
    setShown(request)
    setSent(new Set())
    setExpanded(false)
    setCompact(false)
    setAsking(null)
  }
  const visible = !!request && pageFree
  useEffect(() => {
    if (!visible || compact) return
    const timer = window.setTimeout(() => {
      setCompact(true)
    }, COMPACT_AFTER_MS)
    return () => {
      window.clearTimeout(timer)
    }
  }, [visible, compact, request])
  // Esc collapses the open panel (it is not a dialog: the rest of the page stays usable).
  useEffect(() => {
    if (!expanded) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setExpanded(false)
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
    }
  }, [expanded])
  // Settings → Agenda → "Promemoria su WhatsApp" (on by default, for every client).
  if (!request || !preferences.data?.whatsappReminders) return null
  const reminders = [...sessionsByClient(request.sessions.filter((s) => remindable(s, now)))]
    .filter(([clientId]) => lookups.client(clientId))
    .map(([clientId, sessions]) => clientReminder(request.kind, clientId, sessions, lookups))
  if (reminders.length === 0) return null
  const single = reminders.length === 1
  const pending = reminders.filter((reminder) => !sent.has(reminder.clientId))
  // First name only: short enough for the tab.
  const firstName = (reminder: ClientReminder) =>
    lookups.client(reminder.clientId)?.firstName ?? reminder.name
  const tabLabel = single
    ? t('reminderPrompt.tabFor', { name: reminders[0] ? firstName(reminders[0]) : '' })
    : t('reminderPrompt.tabCount', { count: pending.length })

  const markSent = (reminder: ClientReminder) => {
    const next = new Set(sent).add(reminder.clientId)
    if (next.size === reminders.length) onClose()
    else setSent(next)
  }
  // Opened in the tap itself (no popup blocker); without a number, the number screen first.
  const send = (reminder: ClientReminder) => {
    const url = whatsappMessageUrl(reminder.phone, reminder.message)
    if (url) {
      window.open(url, '_blank', 'noopener,noreferrer')
      markSent(reminder)
    } else {
      setExpanded(false)
      setAsking(reminder)
    }
  }

  const phoneSheet = asking && (
    <WhatsAppPhoneSheet
      clientId={asking.clientId}
      name={asking.name}
      message={asking.message}
      openLabel={t('reminderPrompt.sendNumber')}
      onOpened={() => {
        markSent(asking)
      }}
      onClose={() => {
        setAsking(null)
      }}
    />
  )

  // Same tree in both cases: moving the number screen would remount it (and loop on its dialog).
  // The tab waits for sheets to close (an open one makes the page inert).
  return (
    <>
      {pageFree &&
        createPortal(
          <section
            aria-label={t('reminderPrompt.title')}
            data-testid="reminder-prompt"
            className="reminder-dock fixed right-0 bottom-[calc(var(--tabbar-height)+env(safe-area-inset-bottom)+5.5rem)] z-40 flex flex-col items-end gap-2 lg:bottom-6"
          >
            {expanded && !single && (
              <div
                id={panelId}
                className="reminder-panel mr-3 w-[min(20rem,calc(100vw-1.5rem))] rounded-2xl border bg-card p-4 shadow-float"
              >
                <div className="mb-3 flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h2 className="text-[0.9375rem] font-semibold">{t('reminderPrompt.title')}</h2>
                    <p className="mt-0.5 text-sm text-muted-foreground">
                      {t(`reminderPrompt.description.${request.kind}`)}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    className="-mt-1 -mr-2 shrink-0"
                    aria-label={t('reminderPrompt.collapse')}
                    onClick={() => {
                      setExpanded(false)
                    }}
                  >
                    <ChevronDown className="size-5" aria-hidden="true" />
                  </Button>
                </div>
                <div className="grid gap-2">
                  {pending.map((reminder) => (
                    <Button
                      key={reminder.clientId}
                      type="button"
                      className="w-full justify-center border-0 bg-[#1DA851] text-white hover:bg-[#178f45] hover:text-white"
                      onClick={() => {
                        send(reminder)
                      }}
                    >
                      <WhatsAppIcon className="size-5 text-current" />
                      {t('reminderPrompt.sendTo', { name: firstName(reminder) })}
                    </Button>
                  ))}
                </div>
              </div>
            )}
            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-label={tabLabel}
                title={compact ? tabLabel : undefined}
                aria-expanded={single ? undefined : expanded}
                aria-controls={!single && expanded ? panelId : undefined}
                onClick={() => {
                  const only = pending[0]
                  if (single && only) send(only)
                  else setExpanded(!expanded)
                }}
                className={cn(
                  'reminder-tab reminder-halo pressable relative flex min-h-11 items-center gap-2 rounded-l-2xl bg-[#1DA851] py-2 pr-3.5 pl-3 text-xs font-semibold text-white shadow-float outline-none hover:bg-[#178f45] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
                  compact && !expanded && 'gap-0',
                )}
              >
                <WhatsAppIcon className="size-5 shrink-0 text-current" />
                <span
                  aria-hidden="true"
                  data-testid="reminder-tab-label"
                  className={cn(
                    'reminder-tab-label block max-w-[13rem] truncate whitespace-nowrap',
                    compact && !expanded && 'max-w-0 opacity-0',
                  )}
                >
                  {tabLabel}
                </span>
              </button>
            </div>
            <p className="sr-only" role="status">
              {t(`reminderPrompt.description.${request.kind}`)}
            </p>
          </section>,
          document.body,
        )}
      {phoneSheet}
    </>
  )
}
