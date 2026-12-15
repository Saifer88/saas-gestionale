import {
  AlertTriangle,
  CalendarCheck,
  Check,
  CheckCircle2,
  Dumbbell,
  Euro,
  GripVertical,
  Layers,
  Loader2,
  XCircle,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useState, type PointerEvent } from 'react'
import type { CalendarSlot, ClientSummary, LessonPackage, SessionParticipant } from '@/api/types'
import { MoneyText } from '@/components/app/MoneyText'
import { ConfirmDialog } from '@/components/app/ConfirmDialog'
import { Hint } from '@/components/ui/tooltip'
import { creditState, lessonIndex, lessonUsageSummary } from '@/features/packages/domain/status'
import { usePackageSessions } from '@/features/packages/usePackages'
import { PackageUsageGrid } from '@/features/packages/PackageUsageGrid'
import { alertsOfClient, useSessionAlerts } from '@/features/alerts/alerts'
import { compactName } from '@/features/clients/domain/search'
import { SessionAlertMarker } from '@/features/alerts/AlertMarker'
import { cn } from '@/lib/cn'
import { canReschedule, sessionStatusLabel } from './domain/status'
import { completionEffects } from './domain/completion'
import { timeRange } from './format'
import { useMovedMessage } from './feedback'
import { slotTitle, statusTone } from './slot'
import { slotPeople, useSessionActions, type AgendaLookups } from './useAgenda'

interface SessionCardProps {
  slot: CalendarSlot
  lookups: AgendaLookups
  conflict: boolean
  onOpen: () => void
  onDragStart?: (event: PointerEvent<HTMLButtonElement>, slot: CalendarSlot) => void
  onMove?: () => void
  dragPending?: boolean
  didDrag?: () => boolean
}

export function SessionCard({
  slot,
  lookups,
  conflict,
  onOpen,
  onDragStart,
  onMove,
  dragPending,
  didDrag,
}: SessionCardProps) {
  const { t } = useTranslation('agenda')
  const actions = useSessionActions()
  const moved = useMovedMessage(slot.id, slot.start)
  const people = slotPeople(slot, lookups)
  const alerts = useSessionAlerts(slot.id)
  const title = slotTitle(slot, lookups)
  const time = timeRange(slot.start, slot.end)
  const status = slot.status ?? 'PLANNED'
  const busy = actions.isPending
  const completing = actions.pending?.type === 'complete'
  const effect = completionEffects(slot.participants ?? [], lookups.packages)
  const [confirmCancel, setConfirmCancel] = useState(false)
  const openDetails = [people.map((p) => p.name).join(', '), sessionStatusLabel(status)]
    .filter(Boolean)
    .join(' · ')

  return (
    <article
      data-testid="session-card"
      data-session-id={slot.id}
      data-status={status}
      aria-busy={busy || undefined}
      className={cn(
        'relative min-w-0 rounded-2xl border px-3 py-0.5 shadow-card transition-colors duration-150',
        statusTone(slot),
        moved && 'agenda-moved',
        slot.courseId && 'border-l-4 border-l-info-soft',
      )}
    >
      <div className="flex flex-wrap items-center gap-x-1">
        <button
          type="button"
          onClick={onOpen}
          className="min-w-[7rem] flex-1 text-left leading-tight outline-none after:absolute after:inset-0 after:rounded-2xl after:content-[''] focus-visible:after:ring-2 focus-visible:after:ring-ring"
        >
          <span className="tabular mr-1.5 inline-block text-base font-semibold">{time}</span>
          {slot.courseId && <Dumbbell className="mr-1 inline size-3.5 text-info-soft" aria-hidden="true" />}
          {/* Phones: the time and the client lead; the service stays for screen readers. */}
          {title && <span className="sr-only">{title}</span>}
          {status !== 'PLANNED' && status !== 'COMPLETED' && (
            <span aria-hidden="true" className="block text-xs font-semibold text-muted-foreground">
              {sessionStatusLabel(status)}
            </span>
          )}
          <span className="sr-only"> · {openDetails}</span>
        </button>
        <div className="ml-auto flex shrink-0 items-center">
          {status === 'PLANNED' &&
            (completing ? (
              <span role="status" className="grid size-10 place-items-center">
                <Loader2
                  className="size-5 text-muted-foreground motion-safe:animate-spin"
                  aria-hidden="true"
                />
                <span className="sr-only">{t('card.completing')}</span>
              </span>
            ) : (
              <Hint label={[t('card.complete'), effect].filter(Boolean).join(' · ')}>
                <button
                  type="button"
                  disabled={busy}
                  aria-label={t('card.complete')}
                  onClick={() => {
                    void actions.run({
                      type: 'complete',
                      id: slot.id,
                      start: slot.start,
                      participants: slot.participants,
                    })
                  }}
                  className={cn(ACTION, 'text-success')}
                >
                  <CheckCircle2 className="size-6" aria-hidden="true" />
                </button>
              </Hint>
            ))}
          {status === 'PROVISIONAL' && (
            <Hint label={t('card.confirmProvisionalHelp')}>
              <button
                type="button"
                disabled={busy}
                aria-label={t('card.confirmProvisional')}
                onClick={() => void actions.run({ type: 'status', id: slot.id, status: 'PLANNED' })}
                className={cn(ACTION, 'text-warning')}
              >
                <CalendarCheck className="size-6" aria-hidden="true" />
              </button>
            </Hint>
          )}
          {status === 'COMPLETED' && (
            <Hint label={t('card.completed')}>
              <span className="relative z-10 grid size-10 place-items-center">
                <CheckCircle2
                  className="size-6 fill-success text-card"
                  role="img"
                  aria-label={t('card.completed')}
                />
              </span>
            </Hint>
          )}
          {canReschedule(status) && (
            <Hint label={t('detail.actions.cancel')}>
              <button
                type="button"
                aria-label={t('detail.actions.cancel')}
                disabled={busy}
                onClick={() => setConfirmCancel(true)}
                className={cn(ACTION, 'text-destructive')}
              >
                <XCircle className="size-6" aria-hidden="true" />
              </button>
            </Hint>
          )}
          {onDragStart && onMove && canReschedule(status) && (
            <Hint label={t('drag.handle')}>
              <button
                type="button"
                data-testid="mobile-drag-handle"
                aria-label={t('drag.handle')}
                disabled={busy || dragPending}
                onPointerDown={(event) => onDragStart(event, slot)}
                onClick={(event) => {
                  if (event.detail === 0 || !didDrag?.()) onMove()
                }}
                className="relative z-10 ml-1 grid size-10 shrink-0 touch-none place-items-center rounded-lg text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
              >
                <GripVertical className="size-5" aria-hidden="true" />
              </button>
            </Hint>
          )}
        </div>
      </div>
      <div>
        <ul className="divide-y divide-border/60">
          {people.map((person) => {
            const participant = person.participant
            return (
              <li
                key={person.clientId}
                className={cn(
                  'flex min-h-8 flex-wrap gap-x-2 py-0.5',
                  // Package squares grow upwards: their last row sits on the name's line.
                  participant?.packageId ? 'items-end' : 'items-center',
                )}
              >
                <span className="mr-auto flex min-w-0 items-center gap-1.5">
                  <ClientNameLabel
                    name={person.name}
                    client={lookups.client(person.clientId)}
                    className={cn(
                      'min-w-0 break-words text-[0.9375rem] font-semibold',
                      status === 'NO_SHOW' && 'text-muted-foreground line-through decoration-1',
                    )}
                  />
                  <SessionAlertMarker
                    sessionId={slot.id}
                    alerts={alertsOfClient(alerts, person.clientId)}
                    lookups={lookups}
                  />
                </span>
                {participant?.packageId ? (
                  <PackageCell
                    balance={lookups.packageBalance(participant.packageId)}
                    sessionId={slot.id}
                  />
                ) : participant ? (
                  <>
                    <MoneyText
                      cents={participant.priceCents}
                      className="text-sm [&:is(button)]:z-10"
                    />
                    <AccountingLabel black={participant.black} size="sm" className="relative z-10" />
                    <PaidToggle
                      participant={participant}
                      name={person.name}
                      disabled={busy}
                      onToggle={() => {
                        void actions.run({ type: 'paid', id: slot.id, participant })
                      }}
                    />
                  </>
                ) : null}
              </li>
            )
          })}
        </ul>
        {people.length === 0 && (
          <p className="mt-1 flex items-center gap-1 text-sm font-medium text-warning">
            <AlertTriangle className="size-3.5" aria-hidden="true" />
            {t('card.noClient')}
          </p>
        )}
        {conflict && (
          <p
            data-testid="session-conflict"
            className="mt-1 flex items-center gap-1 text-sm font-medium text-warning"
          >
            <AlertTriangle className="size-3.5" aria-hidden="true" />
            {t('card.conflict')}
          </p>
        )}
        {slot.notes && (
          <p className="mt-1 line-clamp-2 text-sm leading-snug break-words whitespace-pre-line text-muted-foreground">
            {slot.notes}
          </p>
        )}
      </div>
      <div role="status">{(actions.feedback || moved) && <p className="agenda-result text-xs">{actions.feedback || moved}</p>}</div>
      {confirmCancel && (
        <ConfirmDialog
          open
          onOpenChange={setConfirmCancel}
          title={t('detail.confirm.CANCELLED.title')}
          description={t('detail.confirm.otherMessage')}
          confirmLabel={t('detail.confirm.CANCELLED.action')}
          cancelLabel={t('detail.confirm.back')}
          destructive
          onConfirm={() => {
            setConfirmCancel(false)
            void actions.run({ type: 'status', id: slot.id, status: 'CANCELLED' })
          }}
        />
      )}
    </article>
  )
}
const ACTION =
  'pressable relative z-10 grid size-10 place-items-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50'

/**
 * Icon controls: a 44px hit area (`before:` overlay, no layout cost) around a small visual.
 * Shape changes with the state (never colour alone); the accessible name is on the button.
 */
const HIT =
  'pressable relative z-10 grid shrink-0 place-items-center rounded-full outline-none before:absolute before:-inset-2 before:content-[""] focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50'
/**
 * Paid toggle of a direct payer, icon only: outlined circle with a euro sign when unpaid,
 * solid green circle with a check when paid. Name "Pagato: <name>" (WCAG 2.5.3), state in
 * `aria-pressed`.
 */
export function PaidToggle({
  participant,
  name,
  disabled,
  onToggle,
}: {
  participant: Pick<SessionParticipant, 'paid'>
  name: string
  disabled?: boolean
  onToggle: () => void
}) {
  const { t } = useTranslation('agenda')
  const paid = participant.paid
  return (
    <Hint label={paid ? t('card.paidHelpOn', { name }) : t('card.paidHelpOff', { name })}>
      <button
        type="button"
        aria-pressed={paid}
        aria-label={t('card.paid', { name })}
        disabled={disabled}
        onClick={onToggle}
        className={cn(HIT, 'size-7')}
      >
        <span
          aria-hidden="true"
          className={cn(
            'grid size-7 place-items-center rounded-full transition-colors duration-150 ease-out motion-reduce:transition-none',
            paid
              ? 'bg-success text-success-foreground'
              : 'border-2 border-warning bg-card text-warning',
          )}
        >
          {paid ? (
            <Check className="size-4" strokeWidth={3} />
          ) : (
            <Euro className="size-4" strokeWidth={2.25} />
          )}
        </span>
      </button>
    </Hint>
  )
}
/**
 * A participant's name on a card: initials for the first name when the full name is long, so
 * the package squares and prices stay on the same line. Screen readers get the full name.
 */
function ClientNameLabel({
  name,
  client,
  className,
}: {
  name: string
  client: Pick<ClientSummary, 'firstName' | 'lastName'> | undefined
  className?: string
}) {
  const short = client ? compactName(client) : name
  if (short === name) return <span className={className}>{name}</span>
  return (
    <span className={className}>
      <span aria-hidden="true">{short}</span>
      <span className="sr-only">{name}</span>
    </span>
  )
}

/**
 * Package of a participant on a card: one square per lesson, then the lessons left on the right
 * edge like the prices of direct payers. A completed package shows only its badge.
 */
function PackageCell({
  balance,
  sessionId,
}: {
  balance: ReturnType<AgendaLookups['packageBalance']>
  sessionId: string
}) {
  const pkg = balance.pkg
  const done = pkg !== null && creditState(pkg) === 'done'
  // Which square is this lesson: the package's own sessions, fetched only when squares show.
  const sessions = usePackageSessions(pkg?.kind === 'LESSONS' && !done ? pkg.id : undefined)
  const current = pkg && sessions.data ? lessonIndex(sessions.data, pkg.id, sessionId) : null
  return (
    <span className="ml-auto flex items-end gap-2">
      {!done && <PackageUsageGrid pkg={pkg} current={current} className="mb-1.5" />}
      <CompactPackageBadge {...balance} current={current} />
    </span>
  )
}
export function PackageBadge({ label }: { label: string }) {
  return (
    <span
      data-testid="session-package"
      className="inline-flex min-w-0 items-center gap-1 text-xs font-medium"
    >
      <Layers className="size-3.5 shrink-0" aria-hidden="true" />
      {label}
    </span>
  )
}
/**
 * Package of a participant, compact like a direct payer's price: lessons left ("6"; the card puts one
 * square per lesson before it, see `PackageUsageGrid`) on a pill, amber when it is time to renew (last lessons, or the rest all booked); just the package icon in lesson blue once every lesson is done (no count, no squares); "A tempo" for time packages. Only an unpaid package shows the orange € circle of an
 * unpaid lesson. The meaning is in the hint and for screen readers too, never in colour alone.
 */
export function CompactPackageBadge({
  text,
  payment,
  quantity,
  paid,
  pkg,
  current = null,
}: {
  text: string
  payment: string
  compact?: string
  quantity: string
  paid: boolean | null
  pkg: LessonPackage | null
  dense?: boolean
  /** Index of this session's lesson in the package (`lessonIndex`), told to screen readers. */
  current?: number | null
}) {
  const { t } = useTranslation('agenda')
  const state = pkg ? creditState(pkg) : null
  const note =
    state === 'low'
      ? t('card.packageLow')
      : state === 'booked'
        ? t('card.packageBooked')
        : state === 'done'
          ? t('card.packageDone')
          : ''
  const usage = pkg ? lessonUsageSummary(pkg) : null
  const position =
    pkg && current != null && current < pkg.capacity
      ? t('card.currentLesson', { number: current + 1, capacity: pkg.capacity })
      : ''
  const label = [text, position, usage, note, payment].filter(Boolean).join(' · ')
  return (
    <Hint label={label}>
      <span
        data-testid="session-package"
        data-state={state ?? undefined}
        data-paid={paid ?? undefined}
        className="tabular relative z-10 inline-flex min-w-0 items-center gap-1 text-xs font-medium whitespace-nowrap"
      >
        <span
          aria-hidden="true"
          className={cn(
            'inline-flex items-center gap-1 rounded-full px-1.5 py-px',
            state === 'low' || state === 'booked'
              ? 'bg-warning/15 text-warning'
              : state === 'done'
                ? 'bg-lesson-done/10 text-lesson-done'
                : 'bg-muted text-foreground',
          )}
        >
          {state === 'done' ? (
            <Layers data-testid="package-done" className="size-3.5 shrink-0" />
          ) : (
            <>
              <Layers className="size-3.5 shrink-0" />
              {pkg && state
                ? Math.max(0, pkg.capacity - pkg.usedCredits)
                : quantity || text}
            </>
          )}
        </span>
        {paid === false && (
          <span
            aria-hidden="true"
            data-testid="package-unpaid"
            className="grid size-4 shrink-0 place-items-center rounded-full border-[1.5px] border-warning text-warning"
          >
            <Euro className="size-2.5" strokeWidth={2.5} />
          </span>
        )}
        <span className="sr-only">{label}</span>
      </span>
    </Hint>
  )
}
/**
 * Accounting of a direct payer, read-only (it is chosen in the appointment editor). A small
 * rounded square, never a circle, so it cannot be read as a checkbox/radio: dark "N" = Nero,
 * light "B" = Bianco (letter + fill + border, never colour alone). `showLabel` adds the word.
 */
export function AccountingLabel({
  black,
  showLabel = false,
  size = 'md',
  className,
}: {
  black: boolean
  showLabel?: boolean
  size?: 'md' | 'sm'
  className?: string
}) {
  const { t } = useTranslation('agenda')
  return (
    <Hint label={showLabel ? undefined : black ? t('card.accountingBlack') : t('card.accountingWhite')}>
    <span
      role="img"
      data-testid="accounting-dot"
      data-black={black}
      aria-label={black ? t('card.accountingBlack') : t('card.accountingWhite')}
      className={cn('inline-flex shrink-0 items-center gap-1.5', className)}
    >
      <span
        aria-hidden="true"
        className={cn(
          'grid place-items-center border leading-none font-bold',
          size === 'sm'
            ? 'size-4 rounded-[0.25rem] text-[0.625rem]'
            : 'size-5 rounded-[0.3125rem] text-[0.6875rem]',
          black
            ? 'border-white/75 bg-[#111111] text-white'
            : 'border-[#111111]/70 bg-white text-[#111111]',
        )}
      >
        {black ? 'N' : 'B'}
      </span>
      {showLabel && (
        <span aria-hidden="true" className="text-sm font-medium">
          {black ? t('card.blackLabel') : t('card.whiteLabel')}
        </span>
      )}
    </span>
    </Hint>
  )
}
