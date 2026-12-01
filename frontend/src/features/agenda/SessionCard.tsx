import {
  AlertTriangle,
  CalendarCheck,
  Check,
  CheckCircle2,
  Dumbbell,
  Euro,
  Layers,
  Loader2,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { CalendarSlot, SessionParticipant } from '@/api/types'
import { MoneyText } from '@/components/app/MoneyText'
import { cn } from '@/lib/cn'
import { sessionStatusLabel } from './domain/status'
import { timeRange } from './format'
import { directBlack, slotTitle, statusTone } from './slot'
import { slotPeople, useSessionActions, type AgendaLookups } from './useAgenda'

interface SessionCardProps {
  slot: CalendarSlot
  lookups: AgendaLookups
  conflict: boolean
  onOpen: () => void
}

/**
 * Mobile session card (Swift `itemRow` + `CalendarSessionRow`): complete button, time and
 * title, participants with what they pay (price + "Pagato" toggle chip, or "Pacchetto ·
 * Pagato" for package users), "Nero"/"Bianco" chip, provisional confirm, conflict warning,
 * notes. The whole card opens the detail; its controls sit above
 * the stretched open button.
 */
export function SessionCard({ slot, lookups, conflict, onOpen }: SessionCardProps) {
  const { t } = useTranslation('agenda')
  const actions = useSessionActions()
  const people = slotPeople(slot, lookups)
  const title = slotTitle(slot, lookups)
  const time = timeRange(slot.start, slot.end)
  const status = slot.status ?? 'PLANNED'
  const black = slot.participants ? directBlack(slot.participants) : null
  const busy = actions.isPending
  const completing = actions.pending?.type === 'complete'
  const openDetails = [title, people.map((p) => p.name).join(', '), sessionStatusLabel(status)]
    .filter(Boolean)
    .join(' · ')

  return (
    <article
      data-testid="session-card"
      data-session-id={slot.id}
      data-status={status}
      aria-busy={busy || undefined}
      className={cn(
        'relative flex gap-1 rounded-2xl border py-1.5 pr-1.5 pl-1 shadow-card transition-colors duration-150',
        statusTone(slot),
        slot.courseId && 'border-l-4 border-l-info-soft',
      )}
    >
      <div className="flex w-11 shrink-0 flex-col items-center pt-0.5">
        {status === 'PLANNED' &&
          (completing ? (
            <span role="status" className="grid size-11 place-items-center">
              <Loader2
                className="size-5 text-muted-foreground motion-safe:animate-spin"
                aria-hidden="true"
              />
              <span className="sr-only">{t('card.completing')}</span>
            </span>
          ) : (
            <button
              type="button"
              disabled={busy}
              title={t('card.complete')}
              aria-label={t('card.complete')}
              onClick={() => {
                void actions.run({
                  type: 'complete',
                  id: slot.id,
                  start: slot.start,
                  participants: slot.participants,
                })
              }}
              className="pressable group relative z-10 grid size-11 place-items-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
            >
              <span className="grid size-7 place-items-center rounded-full border-2 border-input bg-card text-transparent transition-colors duration-150 group-hover:border-success group-hover:text-success">
                <Check className="size-4" strokeWidth={3} aria-hidden="true" />
              </span>
            </button>
          ))}
        {status === 'COMPLETED' && (
          <span className="grid size-11 place-items-center">
            <CheckCircle2
              className="size-6 fill-success text-card"
              role="img"
              aria-label={t('card.completed')}
            />
          </span>
        )}
      </div>

      <div className="min-w-0 flex-1 py-1.5">
        <div className="flex items-start gap-1">
          <p className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <button
              type="button"
              onClick={onOpen}
              className="tabular text-[0.9375rem] font-semibold outline-none after:absolute after:inset-0 after:rounded-2xl after:content-[''] focus-visible:after:ring-2 focus-visible:after:ring-ring"
            >
              {time}
              <span className="sr-only"> · {openDetails}</span>
            </button>
            {title && (
              <span className="flex min-w-0 items-center gap-1 truncate text-sm text-muted-foreground">
                {slot.courseId && (
                  <Dumbbell className="size-3.5 shrink-0 text-info-soft" aria-hidden="true" />
                )}
                <span className="truncate">{title}</span>
              </span>
            )}
            {status !== 'PLANNED' && (
              <span
                className={cn(
                  'rounded-full px-2 py-0.5 text-xs font-semibold',
                  'bg-card ring-1 ring-inset',
                  status === 'COMPLETED' && 'text-success ring-success/40',
                  status === 'PROVISIONAL' && 'text-warning ring-warning/45',
                  status === 'NO_SHOW' && 'text-muted-foreground ring-border',
                )}
              >
                {sessionStatusLabel(status)}
              </span>
            )}
          </p>
          {black !== null && (
            <span className="-my-2.5 -mr-1 flex shrink-0">
              <AccountingDot
                black={black}
                disabled={busy}
                onToggle={() => {
                  void actions.run({
                    type: 'black',
                    id: slot.id,
                    participants: slot.participants ?? [],
                    black: !black,
                  })
                }}
              />
            </span>
          )}
        </div>
        <ul className="mt-1 space-y-0.5">
          {people.map((person) => {
            const participant = person.participant
            return (
              <li key={person.clientId} className="flex min-h-9 items-center gap-2">
                <span
                  className={cn(
                    'min-w-0 flex-1 truncate text-[0.9375rem] font-medium',
                    status === 'NO_SHOW' && 'text-muted-foreground line-through decoration-1',
                  )}
                >
                  {person.name}
                </span>
                {participant?.packageId ? (
                  <PackagePaidBadge />
                ) : participant ? (
                  <>
                    <MoneyText cents={participant.priceCents} tone="muted" className="text-sm" />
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
          <p className="mt-1 text-sm leading-snug break-words whitespace-pre-line text-muted-foreground">
            {slot.notes}
          </p>
        )}
      </div>

      {status === 'PROVISIONAL' && (
        <div className="flex w-11 shrink-0 flex-col items-center">
          <button
            type="button"
            disabled={busy}
            title={t('card.confirmProvisionalHelp')}
            aria-label={t('card.confirmProvisional')}
            onClick={() => {
              void actions.run({ type: 'status', id: slot.id, status: 'PLANNED' })
            }}
            className="pressable relative z-10 grid size-11 place-items-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
          >
            <span className="grid size-8 place-items-center rounded-full bg-warning/15 text-warning">
              <CalendarCheck className="size-4" aria-hidden="true" />
            </span>
          </button>
        </div>
      )}
    </article>
  )
}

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
  participant: SessionParticipant
  name: string
  disabled?: boolean
  onToggle: () => void
}) {
  const { t } = useTranslation('agenda')
  const paid = participant.paid
  return (
    <button
      type="button"
      aria-pressed={paid}
      aria-label={t('card.paid', { name })}
      title={paid ? t('card.paidHelpOn', { name }) : t('card.paidHelpOff', { name })}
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
            : 'border-2 border-muted-foreground bg-card text-muted-foreground',
        )}
      >
        {paid ? (
          <Check className="size-4" strokeWidth={3} />
        ) : (
          <Euro className="size-4" strokeWidth={2.25} />
        )}
      </span>
    </button>
  )
}
/**
 * Package user: paid automatically by the package, nothing to toggle. Icon only
 * (`role="img"` "Pagato con pacchetto"); `label` adds a visible text beside it (detail sheet).
 */
export function PackagePaidBadge({ label }: { label?: string }) {
  const { t } = useTranslation('agenda')
  const circle = (
    <span
      {...(label
        ? { 'aria-hidden': true }
        : { role: 'img', 'aria-label': t('card.packagePaidIcon') })}
      className="grid size-7 shrink-0 place-items-center rounded-full bg-success/15 text-success"
    >
      <Layers className="size-4" strokeWidth={2.25} aria-hidden="true" />
    </span>
  )
  return label ? (
    <span
      data-testid="package-paid"
      title={t('card.package')}
      className="inline-flex shrink-0 items-center gap-2 text-sm font-medium text-success"
    >
      {circle}
      {label}
    </span>
  ) : (
    <span data-testid="package-paid" title={t('card.package')} className="inline-flex shrink-0">
      {circle}
    </span>
  )
}
/**
 * Accounting of the direct payers, icon only: white disc = Bianco, black disc = Nero (the Swift
 * dot); tap switches it. `showLabel` adds the word beside the disc (detail sheet).
 */
export function AccountingDot({
  black,
  disabled,
  onToggle,
  showLabel = false,
}: {
  black: boolean
  disabled?: boolean
  onToggle: () => void
  showLabel?: boolean
}) {
  const { t } = useTranslation('agenda')
  return (
    <button
      type="button"
      data-testid="accounting-dot"
      data-black={black}
      disabled={disabled}
      aria-label={black ? t('card.accountingBlack') : t('card.accountingWhite')}
      title={black ? t('card.accountingHelpBlack') : t('card.accountingHelpWhite')}
      onClick={onToggle}
      className={cn(HIT, showLabel ? 'h-11 gap-2 rounded-xl px-2' : 'size-11')}
    >
      <span
        aria-hidden="true"
        className={cn(
          'size-[1.125rem] shrink-0 rounded-full border-2 transition-colors duration-150 ease-out motion-reduce:transition-none',
          black ? 'border-white/75 bg-[#111111]' : 'border-[#111111]/70 bg-white',
        )}
      />
      {showLabel && (
        <span aria-hidden="true" className="text-sm font-medium">
          {black ? t('card.blackLabel') : t('card.whiteLabel')}
        </span>
      )}
    </button>
  )
}
