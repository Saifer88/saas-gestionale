import { TriangleAlert } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import type { AgendaLookups } from '@/features/agenda/useAgenda'
import { cn } from '@/lib/cn'
import { formatLongDay, formatTime } from '@/lib/dates'
import type { DoubleBooking } from './domain/doubleBooking'

/** The classic yellow warning triangle (yellow fill, dark outline and mark). */
export function WarningTriangle({ className }: { className?: string }) {
  return (
    <TriangleAlert
      aria-hidden="true"
      strokeWidth={2.25}
      className={cn('shrink-0 fill-yellow-400 text-yellow-950', className)}
    />
  )
}

/**
 * Yellow triangle with the details of an alert: shown on mouse hover, toggled by click/tap
 * (touch has no hover) and by keyboard. Raised above the card's "open" overlay.
 */
export function AlertMarker({
  label,
  children,
  size = 'md',
  className,
}: {
  /** Short accessible name, e.g. "Avviso: prenotata più volte nello stesso giorno". */
  label: string
  children: ReactNode
  size?: 'sm' | 'md'
  className?: string
}) {
  const [open, setOpen] = useState(false)
  const [pinned, setPinned] = useState(false)
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (!next) setPinned(false)
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          data-testid="alert-marker"
          aria-label={label}
          onClick={(event) => {
            event.preventDefault()
            event.stopPropagation()
            setPinned(!pinned)
            setOpen(!pinned)
          }}
          onPointerEnter={(event) => {
            if (event.pointerType === 'mouse') setOpen(true)
          }}
          onPointerLeave={(event) => {
            if (event.pointerType === 'mouse' && !pinned) setOpen(false)
          }}
          className={cn(
            'relative z-20 grid shrink-0 place-items-center rounded-md outline-none before:absolute before:-inset-1.5 before:content-[""] focus-visible:ring-2 focus-visible:ring-ring',
            size === 'sm' ? 'size-4' : 'size-6',
            className,
          )}
        >
          <WarningTriangle className={size === 'sm' ? 'size-3.5' : 'size-[1.125rem]'} />
        </button>
      </PopoverTrigger>
      <PopoverContent
        data-testid="alert-details"
        side="top"
        onOpenAutoFocus={(event) => event.preventDefault()}
        onClick={(event) => event.stopPropagation()}
      >
        {children}
      </PopoverContent>
    </Popover>
  )
}

/** Title of a session (course, service) for the alert lines. */
function sessionTitle(
  session: DoubleBooking['sessions'][number],
  lookups: Pick<AgendaLookups, 'courseName' | 'agendaServiceName'>,
): string {
  return lookups.courseName(session.courseId) || lookups.agendaServiceName(session.serviceId)
}

/** "Anna Rossi ha 2 appuntamenti lunedì 14 dicembre" + one line per booking. */
export function DoubleBookingDetails({
  bookings,
  lookups,
  currentId,
}: {
  bookings: readonly DoubleBooking[]
  lookups: Pick<AgendaLookups, 'clientName' | 'courseName' | 'agendaServiceName'>
  /** The session the marker belongs to, marked as "questo". */
  currentId?: string
}) {
  const { t } = useTranslation('agenda')
  return (
    <div className="space-y-3">
      <p className="flex items-center gap-2 font-semibold">
        <WarningTriangle className="size-4" />
        {t('alerts.doubleBooking.short')}
      </p>
      {bookings.map((booking) => (
        <div key={`${booking.day}-${booking.clientId}`}>
          <p>
            {t('alerts.doubleBooking.title', {
              name: lookups.clientName(booking.clientId),
              count: booking.sessions.length,
              day: formatLongDay(booking.day).toLocaleLowerCase(),
            })}
          </p>
          <ul className="mt-1 space-y-0.5 text-muted-foreground">
            {booking.sessions.map((session) => (
              <li key={session.id} className="tabular">
                {[formatTime(session.start), sessionTitle(session, lookups)]
                  .filter(Boolean)
                  .join(' · ')}
                {session.id === currentId && (
                  <span className="font-medium text-foreground">
                    {` (${t('alerts.doubleBooking.current')})`}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  )
}

/** The marker of a session card: nothing when the session has no alert. */
export function SessionAlertMarker({
  sessionId,
  bookings,
  lookups,
  size,
  className,
}: {
  sessionId: string
  bookings: readonly DoubleBooking[]
  lookups: Pick<AgendaLookups, 'clientName' | 'courseName' | 'agendaServiceName'>
  size?: 'sm' | 'md'
  className?: string
}) {
  const { t } = useTranslation('agenda')
  if (bookings.length === 0) return null
  return (
    <AlertMarker
      label={t('alerts.label', { text: t('alerts.doubleBooking.short') })}
      size={size}
      className={className}
    >
      <DoubleBookingDetails bookings={bookings} lookups={lookups} currentId={sessionId} />
    </AlertMarker>
  )
}

/** Top bar / sidebar signal that alerts are waiting in "Oggi" (decorative: pair it with text). */
export function AlertSignal({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      data-testid="alert-signal"
      className={cn('inline-grid place-items-center rounded-full bg-background p-px', className)}
    >
      <WarningTriangle className="size-3.5" />
    </span>
  )
}
