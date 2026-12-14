import { TriangleAlert } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import type { AgendaLookups } from '@/features/agenda/useAgenda'
import { cn } from '@/lib/cn'
import { formatDay, formatLongDay, formatTime } from '@/lib/dates'
import { alertCount, alertSummary, type SessionAlerts } from './alerts'
import type { DoubleBooking } from './domain/doubleBooking'
import type { PackageAlert } from './domain/packageAlerts'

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

/** Why the package cannot cover the booking, plus the way out. */
export function PackageAlertDetails({
  alerts,
  lookups,
}: {
  alerts: readonly PackageAlert[]
  lookups: Pick<AgendaLookups, 'clientName' | 'courseName' | 'agendaServiceName'>
}) {
  const { t } = useTranslation('agenda')
  return (
    <div className="space-y-2">
      <p className="flex items-center gap-2 font-semibold">
        <WarningTriangle className="size-4" />
        {t('alerts.package.short')}
      </p>
      {alerts.map(({ session, clientId, pkg, reason }) => (
        <p key={`${session.id}-${pkg.id}`}>
          {reason === 'expired'
            ? t('alerts.package.expired', {
                name: lookups.clientName(clientId),
                date: formatDay(pkg.expiresOn ?? ''),
              })
            : t('alerts.package.exhausted', {
                name: lookups.clientName(clientId),
                used: pkg.usedCredits,
                booked: pkg.bookedCredits,
                capacity: pkg.capacity,
              })}
        </p>
      ))}
      <p className="text-muted-foreground">{t('alerts.package.hint')}</p>
    </div>
  )
}

/** The marker of a session card (or of one person in it): nothing without alerts. */
export function SessionAlertMarker({
  sessionId,
  alerts,
  lookups,
  size,
  className,
}: {
  sessionId: string
  alerts: SessionAlerts
  lookups: Pick<AgendaLookups, 'clientName' | 'courseName' | 'agendaServiceName'>
  size?: 'sm' | 'md'
  className?: string
}) {
  const { t } = useTranslation('agenda')
  if (alertCount(alerts) === 0) return null
  return (
    <AlertMarker
      label={t('alerts.label', { text: alertSummary(alerts, t) })}
      size={size}
      className={className}
    >
      <div className="space-y-4">
        {alerts.doubleBookings.length > 0 && (
          <DoubleBookingDetails
            bookings={alerts.doubleBookings}
            lookups={lookups}
            currentId={sessionId}
          />
        )}
        {alerts.packages.length > 0 && (
          <PackageAlertDetails alerts={alerts.packages} lookups={lookups} />
        )}
      </div>
    </AlertMarker>
  )
}

/**
 * Top bar / sidebar badge: how many alerts wait in "Oggi". A yellow pill with a warning mark,
 * the same shape as the red "da sistemare" badge (decorative: pair it with text).
 */
export function AlertSignal({ count, className }: { count: number; className?: string }) {
  return (
    <span
      aria-hidden="true"
      data-testid="alert-signal"
      className={cn(
        'inline-flex h-4 min-w-4 items-center justify-center gap-px rounded-full bg-yellow-400 px-1 text-[10px] leading-4 font-bold text-yellow-950 tabular-nums ring-2 ring-background',
        className,
      )}
    >
      <TriangleAlert className="size-2.5" strokeWidth={3} />
      {count}
    </span>
  )
}
