import {
  AlertTriangle,
  CalendarCheck,
  CheckCircle2,
  ChevronRight,
  Lock,
  MoveRight,
  RotateCcw,
  Trash2,
  UserX,
  XCircle,
} from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { WhatsAppButton } from '@/features/clients/WhatsApp'
import { clientReminder, remindable } from './domain/reminder'
import { ReminderButton } from './Reminder'
import { toast } from 'sonner'
import { isApiRequestError } from '@/api/http'
import type { SessionDetail, SessionStatus } from '@/api/types'
import { ConfirmDialog } from '@/components/app/ConfirmDialog'
import { MoneyText } from '@/components/app/MoneyText'
import { ResponsiveSheet } from '@/components/app/ResponsiveSheet'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { FormSection } from '@/features/clients/form'
import { useLocale } from '@/i18n'
import { cn } from '@/lib/cn'
import { formatDay, formatDateTime, parseLocalDateTime } from '@/lib/dates'
import { useIsDesktop } from '@/lib/useMediaQuery'
import { useSearchParamSheet } from '@/lib/useSearchParamSheet'
import { completionEffects, completionProblem } from './domain/completion'
import { overlapsOf } from './domain/conflicts'
import { canReschedule, EDIT_LOCKED, sessionStatusLabel } from './domain/status'
import { sessionEnd, timeRange } from './format'
import { useMovedMessage } from './feedback'
import { AccountingLabel, PackageBadge, PaidToggle } from './SessionCard'
import {
  APPOINTMENT_PARAM,
  MOVE_PARAM,
  SESSION_PARAM,
  useAgendaLookups,
  useCalendar,
  useOpenAgendaSheet,
  useSessionActions,
  useSessionDetail,
} from './useAgenda'

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-h-12 items-baseline justify-between gap-4 px-4 py-3">
      <dt className="shrink-0 text-[0.9375rem] text-muted-foreground">{label}</dt>
      <dd className="tabular min-w-0 text-right text-[0.9375rem] break-words">{children}</dd>
    </div>
  )
}

export function StatusBadge({ status }: { status: SessionStatus }) {
  return (
    <span
      data-testid="session-status"
      className={cn(
        'inline-flex items-center rounded-full bg-card px-2.5 py-0.5 text-sm font-semibold ring-1 ring-inset',
        status === 'PLANNED' && 'text-link ring-link/35',
        status === 'COMPLETED' && 'text-success ring-success/40',
        status === 'PROVISIONAL' && 'text-warning ring-warning/45',
        (status === 'CANCELLED' || status === 'NO_SHOW') && 'text-muted-foreground ring-border',
      )}
    >
      {sessionStatusLabel(status)}
    </span>
  )
}

/** A full-width action row of the status section (Swift Form buttons). */
function ActionRow({
  icon: Icon,
  label,
  onClick,
  destructive,
  disabled,
}: {
  icon: typeof CheckCircle2
  label: string
  onClick: () => void
  destructive?: boolean
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        'flex min-h-12 w-full items-center gap-3 px-4 py-3 text-left text-[0.9375rem] font-medium outline-none transition-colors duration-150 first:rounded-t-2xl last:rounded-b-2xl hover:bg-accent/60 focus-visible:bg-accent disabled:opacity-50',
        destructive ? 'text-destructive' : 'text-link',
      )}
    >
      <Icon className="size-5 shrink-0" aria-hidden="true" />
      {label}
    </button>
  )
}

type PendingStatus = Exclude<SessionStatus, 'PROVISIONAL'>

/**
 * Session detail sheet `?sessione=<id>` (Swift `SessionDetailView`): status, times, service,
 * course, participants with links, notes, overlaps, status actions with the Swift confirmation
 * texts, Modifica / Sposta (FEAT-004 sheets) and delete.
 */
export function SessionDetailSheet({ notice }: { notice?: ReactNode }) {
  const { t } = useTranslation(['agenda', 'common'])
  const isDesktop = useIsDesktop()
  const sheet = useSearchParamSheet(SESSION_PARAM)
  const openSheet = useOpenAgendaSheet()
  const id = sheet.current
  const detail = useSessionDetail(id, sheet.isOpen)
  const lookups = useAgendaLookups()
  const session = detail.data
  const title = session
    ? lookups.courseName(session.courseId) ||
      lookups.serviceName(session.serviceId) ||
      t('detail.fallbackTitle')
    : t('detail.fallbackTitle')

  return (
    <ResponsiveSheet
      open={sheet.isOpen}
      onOpenChange={(next) => {
        if (!next) sheet.close()
      }}
      title={title}
      description={isDesktop ? t('detail.description') : undefined}
      cancelLabel={t('detail.close')}
      action={
        session && !EDIT_LOCKED.has(session.status) ? (
          <Button
            type="button"
            variant={isDesktop ? 'outline' : 'ghost'}
            className={cn(!isDesktop && 'px-3 font-semibold text-link')}
            onClick={() => {
              openSheet(APPOINTMENT_PARAM, session.id)
            }}
          >
            {t('common:actions.edit')}
          </Button>
        ) : undefined
      }
    >
      {notice}
      {detail.isPending ? (
        <div role="status" aria-live="polite" className="space-y-4">
          <span className="sr-only">{t('common:status.loading')}</span>
          <Skeleton className="h-40 rounded-2xl" />
          <Skeleton className="h-28 rounded-2xl" />
        </div>
      ) : detail.isError ? (
        <div role="alert" className="space-y-4 py-6 text-center">
          <p className="text-[0.9375rem] text-muted-foreground">
            {isApiRequestError(detail.error) && detail.error.status === 404
              ? t('detail.notFound')
              : t('detail.loadError')}
          </p>
          {!(isApiRequestError(detail.error) && detail.error.status === 404) && (
            <Button variant="outline" onClick={() => void detail.refetch()}>
              {t('common:actions.retry')}
            </Button>
          )}
        </div>
      ) : (
        <SessionDetailBody
          key={`${session?.id ?? ''}-${String(sheet.session)}`}
          session={detail.data}
          onClose={sheet.close}
          onMove={() => {
            openSheet(MOVE_PARAM, detail.data.id)
          }}
        />
      )}
    </ResponsiveSheet>
  )
}

function SessionDetailBody({
  session,
  onClose,
  onMove,
}: {
  session: SessionDetail
  onClose: () => void
  onMove: () => void
}) {
  const { t } = useTranslation(['agenda', 'common'])
  const locale = useLocale()
  const isDesktop = useIsDesktop()
  const lookups = useAgendaLookups()
  const [error, setError] = useState<string | null>(null)
  const actions = useSessionActions({ onError: setError })
  const moved = useMovedMessage(session.id, session.startDate)
  const removal = useSessionActions()
  const [pendingStatus, setPendingStatus] = useState<PendingStatus | null>(null)
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const start = parseLocalDateTime(session.startDate) ?? new Date()
  const week = useCalendar('settimana', start)
  const end = sessionEnd(session)
  const status = session.status
  const busy = actions.isPending
  const serviceName = lookups.serviceName(session.serviceId)
  const courseName = lookups.courseName(session.courseId)
  const canRemind = remindable(session, new Date())
  const completionEffect = completionEffects(session.participants, lookups.packages)

  const slots = week.data ?? []
  const overlaps = overlapsOf(
    { id: session.id, start: session.startDate, end, status },
    slots.filter((s) => s.type === 'SESSION'),
    slots.filter((s) => s.type === 'UNAVAILABILITY'),
  )
  const conflictTexts = [
    ...overlaps.sessions.map((other) =>
      t('detail.conflictSession', {
        service:
          lookups.courseName(other.courseId) ||
          lookups.serviceName(other.serviceId) ||
          t('detail.fallbackTitle'),
        date: formatDateTime(other.start, locale),
      }),
    ),
    ...overlaps.blocks.map((block) =>
      t('detail.conflictBlock', {
        reason: [block.reason, t('block.unavailable')].find(Boolean) ?? '',
      }),
    ),
  ]

  const run = (action: Parameters<typeof actions.run>[0]) => {
    setError(null)
    void actions.run(action)
  }
  const askComplete = () => {
    setError(null)
    const problem = completionProblem(
      session.participants,
      lookups.packages,
      session.startDate,
      lookups.clientName,
    )
    if (problem) setError(problem)
    else setPendingStatus('COMPLETED')
  }
  const confirmStatus = () => {
    const next = pendingStatus
    setPendingStatus(null)
    if (!next) return
    if (next === 'COMPLETED') {
      run({
        type: 'complete',
        id: session.id,
        start: session.startDate,
        participants: session.participants,
      })
    } else {
      run({ type: 'status', id: session.id, status: next })
    }
  }

  const plannedActions = (
    <>
      <ActionRow
        icon={CheckCircle2}
        label={t('detail.actions.complete')}
        onClick={askComplete}
        disabled={busy}
      />
      <ActionRow
        icon={MoveRight}
        label={t('detail.actions.move')}
        onClick={onMove}
        disabled={busy}
      />
      <ActionRow
        icon={XCircle}
        label={t('detail.actions.cancel')}
        destructive
        disabled={busy}
        onClick={() => {
          setPendingStatus('CANCELLED')
        }}
      />
    </>
  )

  return (
    <div className="space-y-3 lg:space-y-6" data-testid="session-detail" data-status={status}>
      <div role="status" className="empty:hidden">{(actions.feedback || moved) && <p className="agenda-result text-sm">{actions.feedback || moved}</p>}</div>
      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-2xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-[0.9375rem]"
        >
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden="true" />
          <p>{error}</p>
        </div>
      )}

      {isDesktop ? (
        <FormSection title={t('detail.sections.appointment')}>
          <dl className="divide-y">
            <Row label={t('detail.rows.status')}>
              <StatusBadge status={status} />
            </Row>
            <Row label={t('detail.rows.start')}>{formatDateTime(session.startDate, locale)}</Row>
            <Row label={t('detail.rows.end')}>{formatDateTime(end, locale)}</Row>
            <Row label={t('detail.rows.duration')}>
              {t('detail.rows.durationValue', { count: session.durationMinutes })}
            </Row>
            <Row label={t('detail.rows.service')}>{serviceName || t('detail.rows.noService')}</Row>
            {session.courseId && (
              <Row label={t('detail.rows.course')}>
                <Link
                  to={`/corsi/${encodeURIComponent(session.courseId)}`}
                  className="font-medium text-link underline-offset-4 outline-none hover:underline focus-visible:underline"
                >
                  {courseName || t('card.course')}
                </Link>
              </Row>
            )}
          </dl>
        </FormSection>
      ) : (
        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
          <div>
            <p className="tabular text-xl font-semibold">{timeRange(session.startDate, end)}</p>
            <p className="text-sm text-muted-foreground">
              {formatDay(start, locale)}
              {session.startDate.slice(0, 10) !== end.slice(0, 10) &&
                ` – ${formatDay(end, locale)}`}
              {' · '}
              {t('detail.rows.durationValue', { count: session.durationMinutes })}
            </p>
          </div>
          <StatusBadge status={status} />
        </div>
      )}

      <FormSection
        title={
          session.participants.length > 1
            ? t('detail.sections.participants')
            : t('detail.sections.client')
        }
      >
        {session.participants.length === 0 ? (
          <p className="flex items-center gap-2 px-4 py-3 text-[0.9375rem] text-warning">
            <AlertTriangle className="size-4" aria-hidden="true" />
            {t('card.noClient')}
          </p>
        ) : (
          <ul className="divide-y" data-testid="session-participants">
            {session.participants.map((participant) => {
              const client = lookups.client(participant.clientId)
              const name = lookups.clientName(participant.clientId)
              return (
                <li
                  key={participant.id}
                  className="flex flex-wrap items-center justify-between gap-x-3 px-3 py-1.5 lg:px-4 lg:py-3"
                >
                  <div className="flex min-w-0 items-center gap-1">
                    <Link
                      to={`/clienti/${encodeURIComponent(participant.clientId)}`}
                      className="flex min-h-11 items-center gap-1 break-words text-[0.9375rem] font-semibold outline-none hover:underline focus-visible:underline"
                    >
                      {client?.archived ? t('detail.archivedClient', { name }) : name}
                      <ChevronRight
                        className="size-4 text-muted-foreground/70"
                        aria-hidden="true"
                      />
                    </Link>
                    {client && (
                      <WhatsAppButton
                        appearance="icon"
                        clientId={participant.clientId}
                        name={name}
                        phone={client.phone}
                      />
                    )}
                    {client && canRemind && (
                      <ReminderButton
                        size="sm"
                        label={t('reminderPrompt.detail')}
                        reminder={clientReminder('new', participant.clientId, [session], lookups)}
                        className="ml-1"
                      />
                    )}
                  </div>
                  {participant.packageId ? (
                    <Link
                      to={`/pacchetti/${encodeURIComponent(participant.packageId)}`}
                      className="flex min-h-11 min-w-0 items-center text-link underline-offset-4 outline-none hover:underline focus-visible:underline"
                    >
                      <PackageBadge label={lookups.packageLabel(participant.packageId)} />
                    </Link>
                  ) : (
                    <div className="flex min-h-11 items-center gap-3 text-sm">
                      <span className="sr-only">{t('detail.agreedPrice')}</span>
                      <MoneyText cents={participant.priceCents} className="font-medium" />
                      <AccountingLabel black={participant.black} showLabel={isDesktop} />
                      <PaidToggle
                        participant={participant}
                        name={name}
                        disabled={busy}
                        onToggle={() => {
                          run({ type: 'paid', id: session.id, participant })
                        }}
                      />
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </FormSection>

      {canReschedule(status) && (
        <FormSection
          title={t('detail.sections.actions')}
          footer={`${t(`detail.footers.${status === 'PROVISIONAL' ? 'provisional' : 'planned'}`)} ${completionEffect}`}
        >
          {status === 'PROVISIONAL' && (
            <ActionRow
              icon={CalendarCheck}
              label={t('detail.actions.confirm')}
              disabled={busy}
              onClick={() => run({ type: 'status', id: session.id, status: 'PLANNED' })}
            />
          )}
          <div className="grid grid-cols-2 lg:grid-cols-3">{plannedActions}</div>
        </FormSection>
      )}
      {!isDesktop && session.courseId && (
        <p className="text-sm text-muted-foreground">
          {serviceName || t('detail.rows.noService')} ·{' '}
          <Link
            className="text-link underline"
            to={`/corsi/${encodeURIComponent(session.courseId)}`}
          >
            {courseName || t('card.course')}
          </Link>
        </p>
      )}

      {session.notes && (
        <FormSection title={t('detail.sections.notes')}>
          <p className="px-4 py-3 text-[0.9375rem] leading-relaxed break-words whitespace-pre-line select-text">
            {session.notes}
          </p>
        </FormSection>
      )}

      {conflictTexts.length > 0 && (
        <FormSection title={t('detail.sections.conflicts')} footer={t('detail.conflictsFooter')}>
          <ul className="divide-y" data-testid="session-conflicts">
            {conflictTexts.map((text) => (
              <li
                key={text}
                className="flex items-start gap-2 px-4 py-3 text-[0.9375rem] text-warning"
              >
                <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                {text}
              </li>
            ))}
          </ul>
        </FormSection>
      )}

      {status === 'COMPLETED' && (
        <FormSection footer={t('detail.footers.completedCaption')}>
          <p className="flex items-start gap-3 px-4 py-3 text-[0.9375rem]">
            <Lock className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            {t('detail.footers.completedLock')}
          </p>
        </FormSection>
      )}
      {(status === 'CANCELLED' || status === 'NO_SHOW') && (
        <FormSection title={t('detail.sections.actions')}>
          <p className="px-4 py-3 text-[0.9375rem] text-muted-foreground">
            {t('detail.footers.inactive')}
          </p>
          <ActionRow
            icon={RotateCcw}
            label={t('detail.actions.restore')}
            disabled={busy}
            onClick={() => {
              setPendingStatus('PLANNED')
            }}
          />
        </FormSection>
      )}

      <FormSection
        footer={
          status === 'COMPLETED'
            ? t('detail.footers.deleteCompleted')
            : t('detail.footers.deleteOther')
        }
      >
        {canReschedule(status) && (
          <ActionRow
            icon={UserX}
            label={t('detail.actions.noShow')}
            onClick={() => setPendingStatus('NO_SHOW')}
            disabled={busy}
          />
        )}
        <ActionRow
          icon={Trash2}
          label={t('detail.actions.delete')}
          destructive
          disabled={busy}
          onClick={() => {
            setConfirmingDelete(true)
          }}
        />
      </FormSection>

      <ConfirmDialog
        open={pendingStatus !== null}
        onOpenChange={(open) => {
          if (!open) setPendingStatus(null)
        }}
        title={pendingStatus ? t(`detail.confirm.${pendingStatus}.title`) : ''}
        description={
          pendingStatus === 'COMPLETED'
            ? `${t('detail.confirm.completedMessage')} ${completionEffect}`
            : t('detail.confirm.otherMessage')
        }
        confirmLabel={pendingStatus ? t(`detail.confirm.${pendingStatus}.action`) : undefined}
        cancelLabel={t('detail.confirm.back')}
        destructive={pendingStatus === 'CANCELLED' || pendingStatus === 'NO_SHOW'}
        onConfirm={confirmStatus}
      />
      <ConfirmDialog
        open={confirmingDelete}
        onOpenChange={setConfirmingDelete}
        title={t('detail.delete.title')}
        description={
          status === 'COMPLETED'
            ? t('detail.delete.completedMessage')
            : t('detail.delete.otherMessage')
        }
        confirmLabel={t('detail.delete.confirm')}
        destructive
        onConfirm={() => {
          setConfirmingDelete(false)
          // Close first: the deleted session must not be refetched (404) while the sheet exits.
          onClose()
          void removal.run({ type: 'delete', id: session.id }).then((ok) => {
            if (ok) toast.success(t('detail.delete.done'))
          })
        }}
      />
    </div>
  )
}
