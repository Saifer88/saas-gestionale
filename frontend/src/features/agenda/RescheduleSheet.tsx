import { AlertTriangle, Loader2 } from 'lucide-react'
import { useId, useState, type SyntheticEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { isApiRequestError } from '@/api/http'
import type { LocalDateTime, SessionDetail } from '@/api/types'
import { ResponsiveSheet } from '@/components/app/ResponsiveSheet'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Field, FormSection } from '@/features/clients/form'
import { useLocale } from '@/i18n'
import { cn } from '@/lib/cn'
import { addDays, formatDateTime, parseLocalDate, startOfWeekMonday } from '@/lib/dates'
import { useIsDesktop } from '@/lib/useMediaQuery'
import { useSearchParamSheet } from '@/lib/useSearchParamSheet'
import { splitStart, startOf } from './domain/draft'
import { canReschedule } from './domain/status'
import { plusMinutesLocal } from './domain/suggestions'
import { OverlapWarnings } from './OverlapWarnings'
import { QuickChoices } from './QuickChoices'
import {
  MOVE_PARAM,
  useAgendaErrorMessage,
  useAgendaLookups,
  useBusySlots,
  useRescheduleSession,
  useSessionDetail,
} from './useAgenda'

const FORM_ID = 'reschedule-form'

/**
 * Reschedule sheet `?sposta=<id>` (Swift quick choices on the session duration + manual date
 * and time) → `POST /api/agenda/sessions/{id}/reschedule`. PLANNED/PROVISIONAL only; a 409 is
 * shown with the server message (no swap: deviation).
 */
export function RescheduleSheet() {
  const { t } = useTranslation(['agenda', 'common'])
  const isDesktop = useIsDesktop()
  const sheet = useSearchParamSheet(MOVE_PARAM)
  const detail = useSessionDetail(sheet.current, sheet.isOpen)
  const reschedule = useRescheduleSession()
  const session = detail.data
  const movable = !!session && canReschedule(session.status)

  return (
    <ResponsiveSheet
      open={sheet.isOpen}
      onOpenChange={(next) => {
        if (!next) sheet.close()
      }}
      title={t('reschedule.title')}
      description={t('reschedule.description')}
      action={
        movable ? (
          <Button
            type="submit"
            form={FORM_ID}
            disabled={reschedule.isPending}
            variant={isDesktop ? 'default' : 'ghost'}
            className={cn(!isDesktop && 'px-3 font-semibold text-link')}
          >
            {reschedule.isPending && (
              <Loader2 className="motion-safe:animate-spin" aria-hidden="true" />
            )}
            {reschedule.isPending ? t('reschedule.moving') : t('reschedule.submit')}
          </Button>
        ) : undefined
      }
    >
      {detail.isPending ? (
        <div role="status" aria-live="polite">
          <span className="sr-only">{t('common:status.loading')}</span>
          <Skeleton className="h-72 w-full rounded-2xl" />
        </div>
      ) : detail.isError ? (
        <p role="alert" className="flex items-start gap-2 text-[0.9375rem] text-destructive">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          {isApiRequestError(detail.error) && detail.error.status === 404
            ? t('detail.notFound')
            : t('detail.loadError')}
        </p>
      ) : (
        <RescheduleForm
          key={`${detail.data.id}-${String(sheet.session)}`}
          session={detail.data}
          pending={reschedule.isPending}
          onSubmit={async (startDate) => {
            await reschedule.mutateAsync({
              id: detail.data.id,
              draft: { startDate, durationMinutes: detail.data.durationMinutes },
            })
            toast.success(t('reschedule.done'))
            sheet.close()
          }}
        />
      )}
    </ResponsiveSheet>
  )
}

function RescheduleForm({
  session,
  pending,
  onSubmit,
}: {
  session: SessionDetail
  pending: boolean
  onSubmit: (start: LocalDateTime) => Promise<void>
}) {
  const { t } = useTranslation(['agenda', 'common'])
  const locale = useLocale()
  const id = useId()
  const lookups = useAgendaLookups()
  const errorMessage = useAgendaErrorMessage()
  const [values, setValues] = useState(() => splitStart(session.startDate))
  const [error, setError] = useState<string | null>(null)
  const [fieldError, setFieldError] = useState<'day' | 'time' | null>(null)
  const start = startOf(values)
  const day = parseLocalDate(values.day)
  const now = new Date()
  const busy = useBusySlots([now, addDays(startOfWeekMonday(now), 7), ...(day ? [day] : [])])
  const movable = canReschedule(session.status)
  const title =
    lookups.courseName(session.courseId) ||
    lookups.serviceName(session.serviceId) ||
    t('detail.fallbackTitle')
  const names = session.participants
    .map((p) => lookups.clientName(p.clientId))
    .sort((a, b) => a.localeCompare(b, 'it'))
    .join(', ')

  const handleSubmit = (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!movable || pending) return
    setError(null)
    if (!day) {
      setFieldError('day')
      document.getElementById(`${id}-day`)?.focus()
      return
    }
    if (!start) {
      setFieldError('time')
      document.getElementById(`${id}-time`)?.focus()
      return
    }
    if (start === session.startDate) {
      setError(t('reschedule.unchanged'))
      return
    }
    onSubmit(start).catch((failure: unknown) => {
      setError(errorMessage(failure))
    })
  }

  const end = start ? plusMinutesLocal(start, session.durationMinutes) : null

  return (
    <form id={FORM_ID} noValidate onSubmit={handleSubmit} className="space-y-6">
      {(error !== null || !movable) && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-2xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-[0.9375rem]"
        >
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden="true" />
          <div>
            <p className="font-semibold">{t('reschedule.failedTitle')}</p>
            <p className="text-muted-foreground">{error ?? t('reschedule.notMovable')}</p>
          </div>
        </div>
      )}
      <FormSection title={t('reschedule.sections.appointment')}>
        <dl className="divide-y">
          <div className="flex min-h-12 items-baseline justify-between gap-4 px-4 py-3">
            <dt className="shrink-0 text-[0.9375rem] text-muted-foreground">{title}</dt>
            <dd className="min-w-0 text-right text-[0.9375rem] font-medium break-words">
              {names === '' ? t('card.noClient') : names}
            </dd>
          </div>
          <div className="flex min-h-12 items-baseline justify-between gap-4 px-4 py-3">
            <dt className="shrink-0 text-[0.9375rem] text-muted-foreground">
              {t('reschedule.current')}
            </dt>
            <dd className="tabular text-right text-[0.9375rem]" data-testid="current-start">
              {formatDateTime(session.startDate, locale)}
            </dd>
          </div>
        </dl>
      </FormSection>

      {movable && (
        <>
          <FormSection title={t('editor.sections.quick')}>
            <QuickChoices
              start={start}
              durationMinutes={session.durationMinutes}
              busy={busy.slots}
              excludingId={session.id}
              onChange={(next) => {
                setValues(splitStart(next))
                setFieldError(null)
                setError(null)
              }}
            />
          </FormSection>
          <FormSection title={t('reschedule.sections.target')}>
            <div className="flex">
              <Field
                label={t('editor.fields.day')}
                htmlFor={`${id}-day`}
                error={fieldError === 'day' ? t('unavailability.validation.invalidDate') : null}
                errorId={`${id}-day-error`}
                className="min-w-0 flex-1"
              >
                <Input
                  id={`${id}-day`}
                  type="date"
                  value={values.day}
                  required
                  aria-invalid={fieldError === 'day'}
                  aria-describedby={fieldError === 'day' ? `${id}-day-error` : undefined}
                  onChange={(event) => {
                    setValues((prev) => ({ ...prev, day: event.target.value }))
                    setFieldError(null)
                  }}
                />
              </Field>
              <Field
                label={t('editor.fields.time')}
                htmlFor={`${id}-time`}
                error={fieldError === 'time' ? t('unavailability.validation.invalidTime') : null}
                errorId={`${id}-time-error`}
                className="min-w-0 flex-1"
              >
                <Input
                  id={`${id}-time`}
                  type="time"
                  step={300}
                  value={values.time}
                  required
                  aria-invalid={fieldError === 'time'}
                  aria-describedby={fieldError === 'time' ? `${id}-time-error` : undefined}
                  onChange={(event) => {
                    setValues((prev) => ({ ...prev, time: event.target.value }))
                    setFieldError(null)
                  }}
                />
              </Field>
            </div>
            <div className="flex min-h-12 items-baseline justify-between gap-4 px-4 py-3">
              <span className="text-[0.9375rem] text-muted-foreground">
                {t('editor.fields.end')}
              </span>
              <span className="tabular text-[0.9375rem] font-medium">
                {end ? formatDateTime(end, locale) : '—'}
              </span>
            </div>
          </FormSection>
          <OverlapWarnings
            start={start}
            durationMinutes={session.durationMinutes}
            busy={busy.slots}
            excludingId={session.id}
            lookups={lookups}
            footer={t('editor.hints.conflictsFooter')}
          />
        </>
      )}
    </form>
  )
}
