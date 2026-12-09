import { CheckCircle2 } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { SessionDetail, Uuid } from '@/api/types'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { whatsappMessageUrl } from '@/features/clients/domain/whatsapp'
import { WhatsAppIcon, WhatsAppPhoneSheet } from '@/features/clients/WhatsApp'
import { cn } from '@/lib/cn'
import {
  clientReminder,
  remindable,
  sessionsByClient,
  type ClientReminder,
  type ReminderKind,
} from './domain/reminder'
import { useAgendaLookups } from './useAgenda'
import { useAgendaPreferences } from './useAgendaPreferences'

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
 * Small alert shown after an appointment is booked/moved (Settings → "Promemoria su WhatsApp"): one WhatsApp button per client (the text is prefilled there, the user presses
 * Send) and "Non inviare". Tapping the backdrop dismisses it.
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
  const [now] = useState(() => new Date())
  const [sent, setSent] = useState<ReadonlySet<Uuid>>(new Set())
  const [shown, setShown] = useState(request)
  if (shown !== request) {
    setShown(request)
    setSent(new Set())
  }
  // Settings → Agenda → "Promemoria su WhatsApp" (on by default, for every client).
  if (!request || !preferences.data?.whatsappReminders) return null
  const reminders = [...sessionsByClient(request.sessions.filter((s) => remindable(s, now)))]
    .filter(([clientId]) => lookups.client(clientId))
    .map(([clientId, sessions]) => clientReminder(request.kind, clientId, sessions, lookups))
  if (reminders.length === 0) return null
  const single = reminders.length === 1
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <DialogContent showCloseButton={false} className="max-w-xs gap-4 p-5 sm:max-w-sm">
        <DialogTitle className="sr-only">{t('reminderPrompt.title')}</DialogTitle>
        <DialogDescription className="sr-only">
          {t(`reminderPrompt.description.${request.kind}`)}
        </DialogDescription>
        <div className="grid gap-2" data-testid="reminder-prompt">
          {reminders
            .filter((reminder) => !sent.has(reminder.clientId))
            .map((reminder) => (
              <ReminderButton
                key={reminder.clientId}
                reminder={reminder}
                tone="whatsapp"
                label={
                  single
                    ? t('reminderPrompt.send')
                    : t('reminderPrompt.sendTo', { name: reminder.name })
                }
                className="w-full justify-center"
                onSent={() => {
                  const next = new Set(sent).add(reminder.clientId)
                  if (next.size === reminders.length) onClose()
                  else setSent(next)
                }}
              />
            ))}
          <Button variant="ghost" onClick={onClose}>
            {t('reminderPrompt.skip')}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
