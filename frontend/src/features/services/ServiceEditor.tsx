import { AlertTriangle, Archive, ArchiveRestore, Info, MinusCircle, Plus } from 'lucide-react'
import { useEffect, useId, useRef, useState, type ReactNode, type SyntheticEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { NetworkError } from '@/api/http'
import type { TrainingService } from '@/api/types'
import { ConfirmDialog } from '@/components/app/ConfirmDialog'
import { DurationStepper } from '@/components/app/DurationStepper'
import { MoneyText } from '@/components/app/MoneyText'
import { ResponsiveSheet } from '@/components/app/ResponsiveSheet'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Field, FormSection } from '@/features/clients/form'
import { cn } from '@/lib/cn'
import { tryParseMoney } from '@/lib/money'
import { useIsDesktop } from '@/lib/useMediaQuery'
import { useSearchParamSheet } from '@/lib/useSearchParamSheet'
import {
  DURATION_MAX,
  DURATION_MIN,
  DURATION_STEP,
  formValues,
  newRate,
  removeRate,
  restoreRate,
  sameValues,
  validateService,
  withServiceDuration,
  type RateErrorCode,
  type RateFormValue,
  type ServiceFormValues,
} from './domain/draft'
import { emptyProgress, useRestoreService, useSaveService, useServices } from './useServices'

const FORM_ID = 'service-editor-form'

/** Search param of the editor: `?servizio=new` or `?servizio=<id>`. */
export const SERVICE_PARAM = 'servizio'

interface ServiceEditorProps {
  /** Archives the service (with the undo toast); the editor closes first. */
  onArchive: (service: TrainingService) => void
}

/**
 * Service editor sheet (`?servizio=new` | `?servizio=<id>`): Swift `ServiceEditor`. Name,
 * duration, per-person rates (the first is the default); removing a saved rate archives it,
 * and "Archivia servizio" replaces the Swift delete (nothing is physically deleted).
 */
export function ServiceEditor({ onArchive }: ServiceEditorProps) {
  const { t } = useTranslation(['services', 'common'])
  const isDesktop = useIsDesktop()
  const sheet = useSearchParamSheet(SERVICE_PARAM)
  const services = useServices()
  const save = useSaveService()
  const restore = useRestoreService()
  const [dirty, setDirty] = useState(false)
  const [submitError, setSubmitError] = useState<{ message: string; partial: boolean } | null>(null)
  const progress = useRef(emptyProgress())
  const [session, setSession] = useState(sheet.session)
  if (session !== sheet.session) {
    setSession(sheet.session)
    setDirty(false)
    setSubmitError(null)
  }
  useEffect(() => {
    progress.current = emptyProgress()
  }, [sheet.session])

  const target = sheet.current
  const mode = target === 'new' ? 'new' : 'edit'
  const existing = mode === 'edit' ? services.data?.find((s) => s.id === target) : undefined
  const unavailable = mode === 'edit' && (services.isError || (services.isSuccess && !existing))
  const ready = mode === 'new' || !!existing

  const submit = async (values: ServiceFormValues, cents: Record<string, number>) => {
    setSubmitError(null)
    try {
      await save.mutateAsync({ original: existing, values, cents, progress: progress.current })
      setDirty(false)
      // No success toast (Swift has none): the card appearing/updating is the feedback.
      sheet.close()
    } catch (error) {
      setSubmitError({
        message:
          error instanceof NetworkError ? t('common:errors.network') : t('common:errors.generic'),
        partial: progress.current.completed > 0,
      })
    }
  }

  const archive = () => {
    if (!existing) return
    setDirty(false)
    sheet.close()
    onArchive(existing)
  }

  let content: ReactNode
  if (unavailable) {
    content = (
      <p role="alert" className="flex items-start gap-2 text-[0.9375rem] text-destructive">
        <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        {t('editor.unavailable')}
      </p>
    )
  } else if (!ready) {
    content = (
      <div role="status" aria-live="polite">
        <span className="sr-only">{t('common:status.loading')}</span>
        <Skeleton className="h-80 w-full rounded-2xl" />
      </div>
    )
  } else {
    content = (
      <ServiceEditorForm
        key={`${target}-${String(sheet.session)}`}
        service={existing}
        submitError={submitError}
        restoring={restore.isPending}
        onDirtyChange={setDirty}
        onSubmit={(values, cents) => void submit(values, cents)}
        onArchive={archive}
        onRestore={() => {
          if (existing) restore.mutate(existing)
        }}
      />
    )
  }

  return (
    <ResponsiveSheet
      open={sheet.isOpen}
      onOpenChange={(next) => {
        if (!next) sheet.close()
      }}
      title={mode === 'edit' ? t('editor.editTitle') : t('editor.newTitle')}
      description={t('editor.description')}
      dirty={dirty}
      action={
        <Button
          type="submit"
          form={FORM_ID}
          disabled={save.isPending || !ready || unavailable}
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

interface ServiceEditorFormProps {
  service: TrainingService | undefined
  submitError: { message: string; partial: boolean } | null
  restoring: boolean
  onDirtyChange: (dirty: boolean) => void
  onSubmit: (values: ServiceFormValues, cents: Record<string, number>) => void
  onArchive: () => void
  onRestore: () => void
}

function ServiceEditorForm({
  service,
  submitError,
  restoring,
  onDirtyChange,
  onSubmit,
  onArchive,
  onRestore,
}: ServiceEditorFormProps) {
  const { t } = useTranslation(['services', 'common'])
  const id = useId()
  const formRef = useRef<HTMLFormElement>(null)
  const [initial] = useState(() => formValues(service, t('editor.defaultRateName')))
  const [values, setValues] = useState(initial)
  const [submitted, setSubmitted] = useState(false)
  const [confirmingArchive, setConfirmingArchive] = useState(false)
  /** Rate whose name gets the focus after the next render ("Aggiungi tariffa"). */
  const focusRate = useRef<string | null>(null)

  const dirty = !sameValues(initial, values)
  useEffect(() => {
    onDirtyChange(dirty)
  }, [dirty, onDirtyChange])

  /** Focus the first invalid field after the render that shows the errors. */
  const focusInvalid = useRef(false)
  useEffect(() => {
    if (focusInvalid.current) {
      focusInvalid.current = false
      formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
    }
    if (focusRate.current) {
      document.getElementById(`${id}-rate-${focusRate.current}-name`)?.focus()
      focusRate.current = null
    }
  })

  const validation = validateService(values)
  const errors = submitted ? validation : null

  const updateRate = (rateKey: string, change: Partial<RateFormValue>) => {
    setValues((prev) => ({
      ...prev,
      rates: prev.rates.map((rate) => (rate.key === rateKey ? { ...rate, ...change } : rate)),
    }))
  }

  const handleSubmit = (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault()
    setSubmitted(true)
    if (!validation.valid) {
      focusInvalid.current = true
      return
    }
    onSubmit(values, validation.cents)
  }

  const nameId = `${id}-name`
  const nameErrorId = `${id}-name-error`
  const durationId = `${id}-duration`
  const durationErrorId = `${id}-duration-error`
  const nameError = errors?.name ? t(`editor.validation.${errors.name}`) : undefined
  const durationError = errors?.duration ? t(`editor.validation.${errors.duration}`) : undefined

  return (
    <form id={FORM_ID} ref={formRef} noValidate onSubmit={handleSubmit} className="space-y-6">
      {submitError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-2xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-[0.9375rem]"
        >
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden="true" />
          <div>
            <p className="font-semibold">{t('editor.saveFailedTitle')}</p>
            <p className="text-muted-foreground">{submitError.message}</p>
            {submitError.partial && (
              <p className="mt-1 text-muted-foreground">{t('editor.partialSave')}</p>
            )}
          </div>
        </div>
      )}

      {service?.archived && (
        <div
          data-testid="service-archived-banner"
          className="flex items-start gap-2.5 rounded-2xl border bg-muted px-4 py-3 text-[0.9375rem]"
        >
          <Info className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <div>
            <p className="font-semibold">{t('editor.archivedBanner')}</p>
            <p className="text-muted-foreground">{t('editor.footers.restore')}</p>
          </div>
        </div>
      )}

      <FormSection title={t('editor.sections.service')}>
        <Field
          label={t('editor.fields.name')}
          htmlFor={nameId}
          error={nameError}
          errorId={nameErrorId}
        >
          <Input
            id={nameId}
            value={values.name}
            autoComplete="off"
            autoCapitalize="sentences"
            enterKeyHint="next"
            aria-invalid={!!nameError}
            aria-describedby={nameError ? nameErrorId : undefined}
            onChange={(event) => {
              setValues((prev) => ({ ...prev, name: event.target.value }))
            }}
          />
        </Field>
        <Field
          label={t('editor.fields.duration')}
          htmlFor={durationId}
          error={durationError}
          errorId={durationErrorId}
        >
          <DurationStepper
            id={durationId}
            value={values.durationMinutes}
            min={DURATION_MIN}
            max={DURATION_MAX}
            step={DURATION_STEP}
            suffix={t('editor.stepper.suffix')}
            decreaseLabel={t('editor.stepper.decrease', { n: DURATION_STEP })}
            increaseLabel={t('editor.stepper.increase', { n: DURATION_STEP })}
            onChange={(minutes) => {
              setValues((prev) => withServiceDuration(prev, minutes))
            }}
          />
        </Field>
      </FormSection>

      <FormSection
        title={t('editor.sections.rates')}
        footer={t('editor.footers.rates')}
        error={errors?.form ? t(`editor.validation.${errors.form}`) : null}
      >
        {values.rates.map((rate, index) => (
          <RateFields
            key={rate.key}
            idPrefix={`${id}-rate-${rate.key}`}
            rate={rate}
            index={index}
            removable={values.rates.length > 1}
            errors={errors?.rates[rate.key]}
            onChange={(change) => {
              updateRate(rate.key, change)
            }}
            onRemove={() => {
              setValues((prev) => removeRate(prev, rate.key))
            }}
          />
        ))}
        <button
          type="button"
          onClick={() => {
            const added = newRate('', values.durationMinutes)
            setValues((prev) => ({ ...prev, rates: [...prev.rates, added] }))
            focusRate.current = added.key
          }}
          className="flex min-h-12 w-full items-center gap-2 rounded-b-2xl px-4 text-left text-[0.9375rem] font-medium text-link outline-none transition-colors duration-150 hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset active:bg-accent"
        >
          <Plus className="size-[1.125rem]" aria-hidden="true" />
          {t('editor.addRate')}
        </button>
      </FormSection>

      {values.archivedRates.length > 0 && (
        <FormSection
          title={t('editor.sections.archivedRates')}
          footer={t('editor.footers.archivedRates')}
        >
          {values.archivedRates.map((rate) => (
            <div
              key={rate.key}
              data-testid="archived-rate"
              className="flex min-h-14 items-center gap-3 px-4 py-2"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-[0.9375rem] font-medium">{rate.name}</p>
                <p className="tabular text-sm text-muted-foreground">
                  <ArchivedPrice price={rate.price} />
                  {` · ${t('list.rateDuration', { n: rate.durationMinutes })}`}
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-10 shrink-0"
                aria-label={t('editor.restoreRateLabel', { name: rate.name })}
                onClick={() => {
                  setValues((prev) => restoreRate(prev, rate.key))
                }}
              >
                <ArchiveRestore aria-hidden="true" />
                {t('editor.restoreRate')}
              </Button>
            </div>
          ))}
        </FormSection>
      )}

      {service && (
        <FormSection footer={service.archived ? undefined : t('editor.footers.archive')}>
          {service.archived ? (
            <button
              type="button"
              disabled={restoring}
              onClick={onRestore}
              className="flex min-h-12 w-full items-center gap-2 rounded-2xl px-4 text-left text-[0.9375rem] font-medium text-link outline-none transition-colors duration-150 hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset active:bg-accent disabled:opacity-50"
            >
              <ArchiveRestore className="size-[1.125rem]" aria-hidden="true" />
              {t('editor.restoreService')}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                if (dirty) setConfirmingArchive(true)
                else onArchive()
              }}
              className="flex min-h-12 w-full items-center gap-2 rounded-2xl px-4 text-left text-[0.9375rem] font-medium outline-none transition-colors duration-150 hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset active:bg-accent"
            >
              <Archive className="size-[1.125rem] text-muted-foreground" aria-hidden="true" />
              {t('editor.archiveService')}
            </button>
          )}
        </FormSection>
      )}

      {/* Inside the sheet: a sibling dialog would count as an outside interaction. */}
      <ConfirmDialog
        open={confirmingArchive}
        onOpenChange={setConfirmingArchive}
        title={t('archive.confirmTitle')}
        description={t('archive.confirmDirty')}
        confirmLabel={t('editor.archiveService')}
        onConfirm={() => {
          setConfirmingArchive(false)
          onArchive()
        }}
      />
    </form>
  )
}

/** The price of an archived rate as it was saved (`editableMoney` text). */
function ArchivedPrice({ price }: { price: string }) {
  const cents = tryParseMoney(price)
  return cents === null ? <span>{price}</span> : <MoneyText cents={cents} />
}

interface RateFieldsProps {
  idPrefix: string
  rate: RateFormValue
  index: number
  removable: boolean
  errors: { name?: RateErrorCode; price?: RateErrorCode } | undefined
  onChange: (change: Partial<RateFormValue>) => void
  onRemove: () => void
}

/** One rate: "Tariffa N" (+ "Predefinita" on the first), name, price, duration, remove. */
function RateFields({
  idPrefix,
  rate,
  index,
  removable,
  errors,
  onChange,
  onRemove,
}: RateFieldsProps) {
  const { t } = useTranslation('services')
  const ids = {
    title: `${idPrefix}-title`,
    name: `${idPrefix}-name`,
    nameError: `${idPrefix}-name-error`,
    price: `${idPrefix}-price`,
    priceError: `${idPrefix}-price-error`,
    duration: `${idPrefix}-duration`,
  }
  const nameError = errors?.name ? t(`editor.validation.${errors.name}`) : undefined
  const priceError = errors?.price ? t(`editor.validation.${errors.price}`) : undefined

  return (
    <div
      role="group"
      aria-labelledby={ids.title}
      data-testid="rate-fields"
      className="min-w-0 animate-in pb-1 duration-200 fade-in-0 slide-in-from-top-1 motion-reduce:animate-none"
    >
      <div className="flex min-h-12 items-center gap-2 pt-1 pr-1 pl-4">
        <span id={ids.title} className="text-sm font-semibold text-muted-foreground">
          {t('editor.rateTitle', { n: index + 1 })}
        </span>
        {index === 0 && (
          <span className="rounded-full bg-success/10 px-2 py-0.5 text-xs font-semibold text-success">
            {t('editor.defaultRate')}
          </span>
        )}
        {removable && (
          <button
            type="button"
            onClick={onRemove}
            aria-label={t('editor.removeRate')}
            title={t('editor.removeRate')}
            className="pressable ml-auto grid size-11 place-items-center rounded-full text-destructive outline-none hover:bg-destructive/10 focus-visible:ring-2 focus-visible:ring-ring"
          >
            <MinusCircle className="size-[1.125rem]" aria-hidden="true" />
          </button>
        )}
      </div>
      <div>
        <Field
          label={t('editor.fields.rateName')}
          htmlFor={ids.name}
          error={nameError}
          errorId={ids.nameError}
          className="pt-1"
        >
          <Input
            id={ids.name}
            value={rate.name}
            autoComplete="off"
            autoCapitalize="sentences"
            aria-invalid={!!nameError}
            aria-describedby={nameError ? ids.nameError : undefined}
            onChange={(event) => {
              onChange({ name: event.target.value })
            }}
          />
        </Field>
        <div className="grid sm:grid-cols-2">
          <Field
            label={t('editor.fields.ratePrice')}
            htmlFor={ids.price}
            error={priceError}
            errorId={ids.priceError}
            className="pt-1"
          >
            <Input
              id={ids.price}
              value={rate.price}
              inputMode="decimal"
              autoComplete="off"
              enterKeyHint="done"
              placeholder={t('editor.pricePlaceholder')}
              className="tabular"
              aria-invalid={!!priceError}
              aria-describedby={priceError ? ids.priceError : undefined}
              onChange={(event) => {
                onChange({ price: event.target.value })
              }}
            />
          </Field>
          <Field label={t('editor.fields.rateDuration')} htmlFor={ids.duration} className="pt-1">
            <DurationStepper
              id={ids.duration}
              value={rate.durationMinutes}
              min={DURATION_MIN}
              max={DURATION_MAX}
              step={DURATION_STEP}
              suffix={t('editor.stepper.suffix')}
              decreaseLabel={t('editor.stepper.decrease', { n: DURATION_STEP })}
              increaseLabel={t('editor.stepper.increase', { n: DURATION_STEP })}
              onChange={(durationMinutes) => {
                onChange({ durationMinutes })
              }}
            />
          </Field>
        </div>
      </div>
    </div>
  )
}
