import { AlertTriangle, Trash2 } from 'lucide-react'
import { useEffect, useId, useState, type ReactNode, type SyntheticEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { isApiRequestError, NetworkError } from '@/api/http'
import type { Unavailability } from '@/api/types'
import { ConfirmDialog } from '@/components/app/ConfirmDialog'
import { ResponsiveSheet } from '@/components/app/ResponsiveSheet'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { Field, FormSection, SwitchRow } from '@/features/clients/form'
import { cn } from '@/lib/cn'
import { useIsDesktop } from '@/lib/useMediaQuery'
import { useSearchParamSheet } from '@/lib/useSearchParamSheet'
import {
  newUnavailabilityValues,
  sameUnavailabilityValues,
  toUnavailabilityDraft,
  unavailabilityToValues,
  type UnavailabilityErrors,
  type UnavailabilityValues,
} from './domain/unavailability'
import {
  UNAVAILABILITY_PARAM,
  useAgendaParams,
  useDeleteUnavailability,
  useSaveUnavailability,
  useUnavailability,
} from './useAgenda'

const FORM_ID = 'unavailability-editor-form'

function errorText(error: unknown, messages: { network: string; generic: string }) {
  if (isApiRequestError(error) && error.message) return error.message
  return error instanceof NetworkError ? messages.network : messages.generic
}

/**
 * Unavailability editor `?indisponibilita=new|<id>` (web addition; Swift shows the blocks
 * only): reason, "Tutto il giorno" (dates only), start/end, notes; delete with confirmation.
 */
export function UnavailabilityEditor() {
  const { t } = useTranslation(['agenda', 'common'])
  const isDesktop = useIsDesktop()
  const sheet = useSearchParamSheet(UNAVAILABILITY_PARAM)
  const { date } = useAgendaParams()
  const target = sheet.current
  const editing = target !== null && target !== 'new'
  const existing = useUnavailability(editing ? target : null, sheet.isOpen)
  const save = useSaveUnavailability()
  const remove = useDeleteUnavailability()
  const [dirty, setDirty] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const messages = { network: t('common:errors.network'), generic: t('common:errors.generic') }
  const [session, setSession] = useState(sheet.session)
  if (session !== sheet.session) {
    setSession(sheet.session)
    setDirty(false)
    setSubmitError(null)
  }

  const submit = (values: UnavailabilityValues) => {
    const result = toUnavailabilityDraft(values)
    if (!result.draft) return result.errors
    setSubmitError(null)
    save.mutate(
      { id: editing ? target : null, draft: result.draft },
      {
        onSuccess: () => {
          setDirty(false)
          sheet.close()
        },
        onError: (error) => {
          setSubmitError(errorText(error, messages))
        },
      },
    )
    return {}
  }

  let content
  if (editing && existing.isPending) {
    content = (
      <div role="status" aria-live="polite">
        <span className="sr-only">{t('common:status.loading')}</span>
        <Skeleton className="h-72 w-full rounded-2xl" />
      </div>
    )
  } else if (editing && existing.isError) {
    content = (
      <p role="alert" className="flex items-start gap-2 text-[0.9375rem] text-destructive">
        <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        {isApiRequestError(existing.error) && existing.error.status === 404
          ? t('unavailability.notFound')
          : t('unavailability.loadError')}
      </p>
    )
  } else {
    content = (
      <UnavailabilityForm
        key={`${target ?? ''}-${String(sheet.session)}`}
        block={editing ? existing.data : undefined}
        day={date}
        submitError={submitError}
        onDirtyChange={setDirty}
        onSubmit={submit}
        onDelete={
          editing
            ? () => {
                setConfirmingDelete(true)
              }
            : undefined
        }
        deleting={remove.isPending}
      >
        <ConfirmDialog
          open={confirmingDelete}
          onOpenChange={setConfirmingDelete}
          title={t('unavailability.delete.title')}
          description={t('unavailability.delete.message')}
          confirmLabel={t('common:actions.delete')}
          destructive
          onConfirm={() => {
            setConfirmingDelete(false)
            if (!editing) return
            remove.mutate(target, {
              onSuccess: () => {
                setDirty(false)
                toast.success(t('unavailability.delete.done'))
                sheet.close()
              },
              onError: (error) => {
                setSubmitError(errorText(error, messages))
              },
            })
          }}
        />
      </UnavailabilityForm>
    )
  }

  const ready = !editing || existing.isSuccess
  return (
    <ResponsiveSheet
      reveal={!editing}
      open={sheet.isOpen}
      onOpenChange={(next) => {
        if (!next) sheet.close()
      }}
      title={editing ? t('unavailability.editTitle') : t('unavailability.newTitle')}
      description={t('unavailability.description')}
      dirty={dirty}
      action={
        <Button
          type="submit"
          form={FORM_ID}
          disabled={save.isPending || !ready}
          variant={isDesktop ? 'default' : 'ghost'}
          className={cn(!isDesktop && 'px-3 font-semibold text-link')}
        >
          {save.isPending ? t('common:actions.saving') : t('common:actions.save')}
        </Button>
      }
    >
      {content}
    </ResponsiveSheet>
  )
}

interface UnavailabilityFormProps {
  block: Unavailability | undefined
  day: Date
  submitError: string | null
  onDirtyChange: (dirty: boolean) => void
  /** Returns the field errors (empty when the request was sent). */
  onSubmit: (values: UnavailabilityValues) => UnavailabilityErrors
  onDelete?: () => void
  deleting: boolean
  children?: ReactNode
}

function UnavailabilityForm({
  block,
  day,
  submitError,
  onDirtyChange,
  onSubmit,
  onDelete,
  deleting,
  children,
}: UnavailabilityFormProps) {
  const { t } = useTranslation(['agenda', 'common'])
  const id = useId()
  const [initial] = useState(() =>
    block ? unavailabilityToValues(block) : newUnavailabilityValues(day),
  )
  const [values, setValues] = useState(initial)
  const [errors, setErrors] = useState<UnavailabilityErrors>({})
  const dirty = !sameUnavailabilityValues(initial, values)
  useEffect(() => {
    onDirtyChange(dirty)
  }, [dirty, onDirtyChange])

  const set = <K extends keyof UnavailabilityValues>(key: K, value: UnavailabilityValues[K]) => {
    setValues((prev) => {
      const next = { ...prev, [key]: value }
      // Keep the end on/after the start day while editing the start.
      if (key === 'startDay' && typeof value === 'string' && next.endDay < value)
        next.endDay = value
      return next
    })
    setErrors({})
  }
  const handleSubmit = (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault()
    const found = onSubmit(values)
    setErrors(found)
    const first = (['startDay', 'startTime', 'endDay', 'endTime'] as const).find(
      (key) => found[key],
    )
    if (first) document.getElementById(`${id}-${first}`)?.focus()
  }
  const field = (key: keyof UnavailabilityErrors, label: string, type: 'date' | 'time') => (
    <Field
      label={label}
      htmlFor={`${id}-${key}`}
      error={errors[key]}
      errorId={`${id}-${key}-error`}
      className="min-w-0 flex-1"
    >
      <Input
        id={`${id}-${key}`}
        type={type}
        step={type === 'time' ? 300 : undefined}
        value={values[key]}
        required
        aria-invalid={!!errors[key]}
        aria-describedby={errors[key] ? `${id}-${key}-error` : undefined}
        onChange={(event) => {
          set(key, event.target.value)
        }}
      />
    </Field>
  )

  return (
    <form id={FORM_ID} noValidate onSubmit={handleSubmit} className="space-y-6">
      {submitError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-2xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-[0.9375rem]"
        >
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden="true" />
          <div>
            <p className="font-semibold">{t('unavailability.saveFailedTitle')}</p>
            <p className="text-muted-foreground">{submitError}</p>
          </div>
        </div>
      )}
      <FormSection>
        <Field label={t('unavailability.fields.reason')} htmlFor={`${id}-reason`}>
          <Input
            id={`${id}-reason`}
            value={values.reason}
            placeholder={t('unavailability.fields.reasonPlaceholder')}
            autoComplete="off"
            onChange={(event) => {
              set('reason', event.target.value)
            }}
          />
        </Field>
      </FormSection>
      <FormSection
        footer={
          values.allDay ? t('unavailability.footers.allDay') : t('unavailability.footers.period')
        }
      >
        <SwitchRow
          label={t('unavailability.fields.allDay')}
          checked={values.allDay}
          onCheckedChange={(allDay) => {
            set('allDay', allDay)
          }}
        />
        {values.allDay ? (
          <div className="flex flex-col sm:flex-row sm:divide-x">
            {field('startDay', t('unavailability.fields.firstDay'), 'date')}
            {field('endDay', t('unavailability.fields.lastDay'), 'date')}
          </div>
        ) : (
          <>
            <div className="flex">
              {field('startDay', t('unavailability.fields.startDay'), 'date')}
              {field('startTime', t('unavailability.fields.startTime'), 'time')}
            </div>
            <div className="flex">
              {field('endDay', t('unavailability.fields.endDay'), 'date')}
              {field('endTime', t('unavailability.fields.endTime'), 'time')}
            </div>
          </>
        )}
      </FormSection>
      <FormSection>
        <Field label={t('unavailability.fields.notes')} htmlFor={`${id}-notes`}>
          <Textarea
            id={`${id}-notes`}
            value={values.notes}
            rows={3}
            onChange={(event) => {
              set('notes', event.target.value)
            }}
          />
        </Field>
      </FormSection>
      {onDelete && (
        <Button
          type="button"
          variant="outline"
          className="w-full text-destructive hover:text-destructive"
          disabled={deleting}
          onClick={onDelete}
        >
          <Trash2 aria-hidden="true" />
          {t('unavailability.delete.button')}
        </Button>
      )}
      {children}
    </form>
  )
}
