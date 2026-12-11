import { AlertTriangle, Trash2 } from 'lucide-react'
import { useEffect, useId, useMemo, useState, type ReactNode, type SyntheticEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router'
import { toast } from 'sonner'
import { isApiRequestError, NetworkError } from '@/api/http'
import type { LessonPackage, PackageKind, PaymentMethod, TrainingService, Uuid } from '@/api/types'
import { ChoiceChips } from '@/components/app/ChoiceChips'
import { ClientCombobox } from '@/components/app/ClientCombobox'
import { ConfirmDialog } from '@/components/app/ConfirmDialog'
import { DurationStepper } from '@/components/app/DurationStepper'
import { ResponsiveSheet } from '@/components/app/ResponsiveSheet'
import { SegmentedControl } from '@/components/app/SegmentedControl'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import {
  DEFAULT_PAYMENT_METHOD,
  isPaymentMethod,
  PAYMENT_METHODS,
  paymentMethodLabel,
} from '@/features/agenda/domain/payment'
import { fullName } from '@/features/clients/domain/search'
import { Field, FormSection, FormSelect, SwitchRow } from '@/features/clients/form'
import { useAllClients } from '@/features/clients/useClients'
import { byServiceName } from '@/features/services/domain/search'
import { useServices } from '@/features/services/useServices'
import { useLocale } from '@/i18n'
import { cn } from '@/lib/cn'
import { formatDay } from '@/lib/dates'
import { tryParseMoney } from '@/lib/money'
import { useAmountFormatter } from '@/privacy/usePrivacy'
import { useIsDesktop } from '@/lib/useMediaQuery'
import { useSearchParamSheet } from '@/lib/useSearchParamSheet'
import {
  CAPACITY_SHORTCUTS,
  hasErrors,
  initialPackageValues,
  isTimeDuration,
  MAX_CAPACITY,
  MIN_CAPACITY,
  packageToValues,
  sameValues,
  TIME_DURATIONS,
  timeExpiryDay,
  toPurchaseDto,
  toUpdateDto,
  validatePackage,
  withAccounting,
  withPaymentMethod,
  type PackageErrors,
  type PackageField,
  type PackageFormValues,
} from './domain/draft'
import {
  useDeletePackage,
  usePackage,
  usePackageFilterSearch,
  usePurchasePackage,
  useUpdatePackage,
  CLIENT_PARAM,
  KIND_PARAM,
  kindSlugs,
  PACKAGE_PARAM,
} from './usePackages'

const FORM_ID = 'package-editor-form'

interface SheetState {
  sheet?: string
}

interface SubmitError {
  title: string
  message: string
}

interface PackageEditorProps {
  /**
   * Fixed client of a new package (client detail quick action): the client picker is locked
   * on it. Ignored when the client is archived (Swift: active clients only).
   */
  clientId?: Uuid
  /** After a successful purchase (the sheet is already closing). */
  onSaved?: (pkg: LessonPackage) => void
}

/**
 * Package editor sheet: Swift `PackageEditor`. `?pacchetto=new` (+ `tipo`, `cliente`)
 * registers a purchase after confirming its price and payment status;
 * `?pacchetto=edit` on `/pacchetti/:packageId` edits it (PUT) or deletes it (DELETE).
 */
export function PackageEditor({ clientId: fixedClientId, onSaved }: PackageEditorProps = {}) {
  const { t } = useTranslation(['packages', 'common'])
  const isDesktop = useIsDesktop()
  const sheet = useSearchParamSheet(PACKAGE_PARAM)
  const formatAmount = useAmountFormatter()
  const [params, setParams] = useSearchParams()
  const location = useLocation()
  const navigate = useNavigate()
  const { packageId } = useParams()
  const filterSearch = usePackageFilterSearch()
  const mode = sheet.current === 'edit' ? 'edit' : 'new'
  const detail = usePackage(mode === 'edit' ? packageId : undefined)
  const clients = useAllClients()
  const services = useServices()
  const purchase = usePurchasePackage()
  const update = useUpdatePackage()
  const remove = useDeletePackage()

  const [dirty, setDirty] = useState(false)
  const [submitError, setSubmitError] = useState<SubmitError | null>(null)
  const [confirming, setConfirming] = useState<PackageFormValues | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [session, setSession] = useState(sheet.session)
  if (session !== sheet.session) {
    setSession(sheet.session)
    setDirty(false)
    setSubmitError(null)
    setConfirming(null)
    setConfirmDelete(false)
  }

  // Keeps the package while the sheet animates out after a delete (the route has changed).
  const [retained, setRetained] = useState<LessonPackage | undefined>(detail.data)
  if (detail.data && detail.data !== retained) setRetained(detail.data)
  const closing = !sheet.isOpen
  const existing = mode === 'edit' ? (detail.data ?? (closing ? retained : undefined)) : undefined
  const unavailable = mode === 'edit' && !existing && (!packageId || detail.isError)
  const ready =
    clients.isSuccess && services.isSuccess && (mode === 'new' || (!!existing && !unavailable))
  const pending = purchase.isPending || update.isPending || remove.isPending

  const close = () => {
    if ((location.state as SheetState | null)?.sheet === PACKAGE_PARAM) {
      sheet.close()
      return
    }
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        next.delete(PACKAGE_PARAM)
        next.delete(KIND_PARAM)
        return next
      },
      { replace: true },
    )
  }

  const describe = (error: unknown): string => {
    if (error instanceof NetworkError) return t('common:errors.network')
    if (isApiRequestError(error) && error.isClientError) return error.message
    return t('common:errors.generic')
  }

  const register = async (values: PackageFormValues) => {
    setSubmitError(null)
    try {
      const saved = await purchase.mutateAsync(toPurchaseDto(values))
      setDirty(false)
      close()
      onSaved?.(saved)
    } catch (error) {
      setSubmitError({ title: t('editor.saveFailedTitle'), message: describe(error) })
    }
  }

  const save = async (values: PackageFormValues, pkg: LessonPackage) => {
    setSubmitError(null)
    try {
      await update.mutateAsync({ id: pkg.id, draft: toUpdateDto(values, pkg) })
      setDirty(false)
      close()
    } catch (error) {
      setSubmitError({ title: t('editor.saveFailedTitle'), message: describe(error) })
    }
  }

  const destroy = async (pkg: LessonPackage) => {
    setSubmitError(null)
    try {
      await remove.mutateAsync(pkg.id)
      setDirty(false)
      toast.success(t('editor.delete.done'))
      void navigate(`/pacchetti${filterSearch}`, { replace: true })
    } catch (error) {
      setSubmitError({ title: t('editor.deleteFailedTitle'), message: describe(error) })
    }
  }

  const kindParam: PackageKind = params.get(KIND_PARAM) === kindSlugs.TIME ? 'TIME' : 'LESSONS'
  const prefillClient = fixedClientId ?? params.get(CLIENT_PARAM)

  let content: ReactNode
  if (unavailable) {
    content = (
      <p role="alert" className="flex items-start gap-2 text-[0.9375rem] text-destructive">
        <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        {detail.isError && !(isApiRequestError(detail.error) && detail.error.status === 404)
          ? t('editor.loadError')
          : t('editor.unavailable')}
      </p>
    )
  } else if (clients.isError || services.isError) {
    content = (
      <p role="alert" className="flex items-start gap-2 text-[0.9375rem] text-destructive">
        <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        {t('editor.loadError')}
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
    const activeClients = clients.data.filter((client) => !client.archived)
    const activeClientIds = new Set(activeClients.map((client) => client.id))
    const preferredMethod = (id: Uuid | null) =>
      activeClients.find((client) => client.id === id)?.preferredPaymentMethod ??
      DEFAULT_PAYMENT_METHOD
    const initial = existing
      ? packageToValues(existing)
      : initialPackageValues({
          kind: kindParam,
          paymentMethod: preferredMethod(prefillClient ?? null),
          // Swift `onAppear`: a prefilled client must be active.
          clientId: prefillClient && activeClientIds.has(prefillClient) ? prefillClient : null,
        })
    const client = existing ? clients.data.find((item) => item.id === existing.clientId) : undefined
    content = (
      <PackageEditorForm
        key={`${sheet.current}-${sheet.session}`}
        initial={initial}
        pkg={existing}
        clientName={client ? fullName(client) : t('row.unknownClient')}
        services={services.data}
        activeClientIds={activeClientIds}
        preferredMethod={preferredMethod}
        clientLocked={!existing && !!fixedClientId && activeClientIds.has(fixedClientId)}
        submitError={submitError}
        deleting={remove.isPending}
        onDirtyChange={setDirty}
        onSubmit={(values) => {
          if (existing) void save(values, existing)
          else setConfirming(values)
        }}
        onDelete={() => {
          setConfirmDelete(true)
        }}
      />
    )
  }

  const confirmCents = confirming ? tryParseMoney(confirming.price) : null

  return (
    <ResponsiveSheet
      reveal={mode !== 'edit'}
      open={sheet.isOpen}
      onOpenChange={(next) => {
        if (!next) close()
      }}
      title={mode === 'edit' ? t('editor.editTitle') : t('editor.newTitle')}
      description={t('editor.description')}
      dirty={dirty}
      action={
        <Button
          type="submit"
          form={FORM_ID}
          disabled={pending || !ready || unavailable}
          variant={isDesktop ? 'default' : 'ghost'}
          className={cn(!isDesktop && 'px-3 font-semibold text-link')}
        >
          {mode === 'edit'
            ? update.isPending
              ? t('common:actions.saving')
              : t('common:actions.save')
            : purchase.isPending
              ? t('editor.registering')
              : t('editor.register')}
        </Button>
      }
    >
      {content}
      {/* Inside the sheet: a sibling dialog would count as an outside interaction. */}
      <ConfirmDialog
        open={confirming !== null}
        onOpenChange={(open) => {
          if (!open) setConfirming(null)
        }}
        title={t(confirming?.paid ? 'editor.confirmIncome.title' : 'editor.confirmUnpaid.title')}
        description={t(
          confirming?.paid ? 'editor.confirmIncome.body' : 'editor.confirmUnpaid.body',
          {
            price: formatAmount(confirmCents ?? 0),
          },
        )}
        confirmLabel={t(
          confirming?.paid ? 'editor.confirmIncome.confirm' : 'editor.confirmUnpaid.confirm',
        )}
        onConfirm={() => {
          if (confirming) void register(confirming)
          setConfirming(null)
        }}
      />
      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={t('editor.delete.title')}
        description={t('editor.delete.body')}
        confirmLabel={t('editor.delete.action')}
        destructive
        onConfirm={() => {
          setConfirmDelete(false)
          if (existing) void destroy(existing)
        }}
      />
    </ResponsiveSheet>
  )
}

interface PackageEditorFormProps {
  initial: PackageFormValues
  /** Edit: the stored package (client, kind and service are read-only). */
  pkg: LessonPackage | undefined
  clientName: string
  services: TrainingService[]
  activeClientIds: ReadonlySet<Uuid>
  preferredMethod: (id: Uuid | null) => PaymentMethod
  /** New package for a fixed client: the picker shows the client without "Cambia". */
  clientLocked: boolean
  submitError: SubmitError | null
  deleting: boolean
  onDirtyChange: (dirty: boolean) => void
  onSubmit: (values: PackageFormValues) => void
  onDelete: () => void
}

/** Read-only row of the grouped form (edit: client, kind, service). */
function ReadOnlyRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex min-h-12 items-baseline justify-between gap-4 px-4 py-3">
      <span className="shrink-0 text-[0.9375rem] text-muted-foreground">{label}</span>
      <span className="min-w-0 text-right text-[0.9375rem] font-medium break-words">{value}</span>
    </div>
  )
}

const FIELD_ORDER: PackageField[] = [
  'clientId',
  'serviceId',
  'capacity',
  'purchaseDay',
  'expiryDay',
  'price',
]

function PackageEditorForm({
  initial,
  pkg,
  clientName,
  services,
  activeClientIds,
  preferredMethod,
  clientLocked,
  submitError,
  deleting,
  onDirtyChange,
  onSubmit,
  onDelete,
}: PackageEditorFormProps) {
  const { t } = useTranslation(['packages', 'common'])
  const locale = useLocale()
  const id = useId()
  const ids = {
    clientId: `${id}-client`,
    serviceId: `${id}-service`,
    capacity: `${id}-capacity`,
    purchaseDay: `${id}-purchase`,
    expiryDay: `${id}-expiry`,
    price: `${id}-price`,
    kind: `${id}-kind`,
    duration: `${id}-duration`,
    quick: `${id}-quick`,
    method: `${id}-method`,
    accounting: `${id}-accounting`,
    notes: `${id}-notes`,
  }
  const errorId = (field: PackageField) => `${ids[field]}-error`
  const [values, setValues] = useState(initial)
  const [errors, setErrors] = useState<PackageErrors>({})
  const editing = !!pkg
  const usedCredits = pkg?.usedCredits ?? 0

  const dirty = !sameValues(initial, values)
  useEffect(() => {
    onDirtyChange(dirty)
  }, [dirty, onDirtyChange])

  const activeServices = useMemo(
    () =>
      services
        .filter((service) => !service.archived && !service.importedPackagesOnly)
        .sort(byServiceName),
    [services],
  )
  const service = pkg ? services.find((item) => item.id === pkg.serviceId) : undefined

  const change = (next: PackageFormValues, ...touched: PackageField[]) => {
    setValues(next)
    if (touched.length > 0) {
      setErrors((prev) => {
        const updated = { ...prev }
        for (const field of touched) updated[field] = undefined
        return updated
      })
    }
  }

  const handleSubmit = (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault()
    const next = validatePackage(values, { activeClientIds, usedCredits, editing })
    setErrors(next)
    if (hasErrors(next)) {
      const first = FIELD_ORDER.find((field) => next[field])
      if (first) document.getElementById(ids[first])?.focus()
      return
    }
    onSubmit(values)
  }

  const describedBy = (field: PackageField, hint?: string) =>
    errors[field] ? errorId(field) : hint

  const kindOptions = [
    { value: 'LESSONS', label: t('common:packageKinds.LESSONS') },
    { value: 'TIME', label: t('common:packageKinds.TIME') },
  ] as const satisfies readonly { value: PackageKind; label: string }[]
  const durationOptions = TIME_DURATIONS.map((months) => ({
    value: String(months),
    label: t('editor.months', { count: months }),
  }))
  const accountingOptions = [
    { value: 'white', label: t('common:accounting.white') },
    { value: 'black', label: t('common:accounting.black') },
  ] as const
  const capacityChips = CAPACITY_SHORTCUTS.map((count) => ({
    value: count,
    label: String(count),
    ariaLabel: t('editor.capacityChip', { count }),
    disabled: count < usedCredits,
  }))
  const computedExpiry =
    values.durationMonths === null ? null : timeExpiryDay(values.purchaseDay, values.durationMonths)

  const expiryInput = (
    <Field
      label={t('editor.fields.expiry')}
      htmlFor={ids.expiryDay}
      error={errors.expiryDay}
      errorId={errorId('expiryDay')}
      hint={values.kind === 'TIME' ? t('editor.hints.time') : undefined}
    >
      <Input
        id={ids.expiryDay}
        type="date"
        value={values.expiryDay}
        min={values.purchaseDay || undefined}
        required
        aria-invalid={!!errors.expiryDay}
        aria-describedby={describedBy('expiryDay')}
        onChange={(event) => {
          change({ ...values, expiryDay: event.target.value }, 'expiryDay')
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
            <p className="font-semibold">{submitError.title}</p>
            <p className="text-muted-foreground">{submitError.message}</p>
          </div>
        </div>
      )}

      <FormSection title={t('editor.sections.package')}>
        {editing ? (
          <>
            <ReadOnlyRow label={t('editor.fields.clientReadOnly')} value={clientName} />
            <ReadOnlyRow
              label={t('editor.fields.kind')}
              value={t(`common:packageKinds.${values.kind}`)}
            />
            <ReadOnlyRow
              label={t('editor.fields.service')}
              value={
                service
                  ? service.archived
                    ? t('row.archivedService', { name: service.name })
                    : service.name
                  : t('row.unknownService')
              }
            />
            <p className="px-4 py-3 text-sm text-muted-foreground">
              {t('editor.hints.serviceLocked')}
            </p>
          </>
        ) : (
          <>
            <Field
              label={t('editor.fields.client')}
              htmlFor={ids.clientId}
              error={errors.clientId}
              errorId={errorId('clientId')}
              hint={
                activeClientIds.size === 0 ? (
                  <span className="text-warning">{t('editor.hints.noActiveClients')}</span>
                ) : undefined
              }
            >
              <ClientCombobox
                id={ids.clientId}
                value={values.clientId}
                disabled={clientLocked}
                invalid={!!errors.clientId}
                aria-describedby={describedBy('clientId')}
                onChange={(clientId) => {
                  change(
                    withPaymentMethod({ ...values, clientId }, preferredMethod(clientId)),
                    'clientId',
                  )
                }}
              />
            </Field>
            <div className="space-y-2 px-4 py-3">
              <p id={ids.kind} className="text-sm leading-snug font-medium">
                {t('editor.fields.kind')}
              </p>
              <SegmentedControl
                value={values.kind}
                onValueChange={(kind) => {
                  change({ ...values, kind }, 'capacity', 'expiryDay')
                }}
                options={kindOptions}
                aria-labelledby={ids.kind}
              />
            </div>
            <Field
              label={t('editor.fields.service')}
              htmlFor={ids.serviceId}
              error={errors.serviceId}
              errorId={errorId('serviceId')}
              hint={
                activeServices.length === 0 ? (
                  <span className="text-warning">{t('editor.hints.noActiveServices')}</span>
                ) : (
                  <span id={`${ids.serviceId}-hint`}>{t('editor.hints.service')}</span>
                )
              }
            >
              <FormSelect
                id={ids.serviceId}
                value={values.serviceId ?? ''}
                aria-invalid={!!errors.serviceId}
                aria-describedby={describedBy('serviceId', `${ids.serviceId}-hint`)}
                onChange={(event) => {
                  change({ ...values, serviceId: event.target.value || null }, 'serviceId')
                }}
              >
                <option value="" disabled>
                  {t('editor.fields.servicePlaceholder')}
                </option>
                {activeServices.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </FormSelect>
            </Field>
          </>
        )}
      </FormSection>

      <FormSection title={t('editor.sections.validity')}>
        {values.kind === 'LESSONS' && (
          <>
            <Field
              label={t('editor.fields.capacity')}
              htmlFor={ids.capacity}
              error={errors.capacity}
              errorId={errorId('capacity')}
              hint={
                editing && usedCredits > 0 ? (
                  <span id={`${ids.capacity}-hint`}>
                    {t('editor.hints.usedMinimum', { count: usedCredits })}
                  </span>
                ) : undefined
              }
            >
              <DurationStepper
                id={ids.capacity}
                value={values.capacity}
                min={Math.max(MIN_CAPACITY, usedCredits)}
                max={MAX_CAPACITY}
                step={1}
                suffix={t('editor.stepper.suffix')}
                decreaseLabel={t('editor.stepper.decrease')}
                increaseLabel={t('editor.stepper.increase')}
                invalid={!!errors.capacity}
                describedBy={describedBy(
                  'capacity',
                  editing && usedCredits > 0 ? `${ids.capacity}-hint` : undefined,
                )}
                onChange={(capacity) => {
                  change({ ...values, capacity }, 'capacity')
                }}
              />
            </Field>
            <div className="space-y-2 px-4 py-3">
              <p id={ids.quick} className="text-sm leading-snug font-medium">
                {t('editor.fields.quickCapacity')}
              </p>
              <ChoiceChips
                options={capacityChips}
                value={
                  (CAPACITY_SHORTCUTS as readonly number[]).includes(values.capacity)
                    ? values.capacity
                    : null
                }
                onChange={(capacity) => {
                  change({ ...values, capacity }, 'capacity')
                }}
                aria-labelledby={ids.quick}
                className="max-w-60"
              />
            </div>
          </>
        )}
        <Field
          label={
            values.kind === 'TIME' ? t('editor.fields.startedOn') : t('editor.fields.purchasedOn')
          }
          htmlFor={ids.purchaseDay}
          error={errors.purchaseDay}
          errorId={errorId('purchaseDay')}
        >
          <Input
            id={ids.purchaseDay}
            type="date"
            value={values.purchaseDay}
            required
            aria-invalid={!!errors.purchaseDay}
            aria-describedby={describedBy('purchaseDay')}
            onChange={(event) => {
              change({ ...values, purchaseDay: event.target.value }, 'purchaseDay')
            }}
          />
        </Field>
        {values.kind === 'LESSONS' && (
          <>
            <SwitchRow
              label={t('editor.fields.hasExpiry')}
              checked={values.hasExpiry}
              onCheckedChange={(hasExpiry) => {
                change({ ...values, hasExpiry }, 'expiryDay')
              }}
            />
            {values.hasExpiry && expiryInput}
          </>
        )}
        {values.kind === 'TIME' &&
          (values.durationMonths === null ? (
            expiryInput
          ) : (
            <>
              <div className="space-y-2 px-4 py-3">
                <p id={ids.duration} className="text-sm leading-snug font-medium">
                  {t('editor.fields.duration')}
                </p>
                <SegmentedControl
                  value={String(values.durationMonths)}
                  onValueChange={(months) => {
                    const parsed = Number(months)
                    if (isTimeDuration(parsed)) change({ ...values, durationMonths: parsed })
                  }}
                  options={durationOptions}
                  aria-labelledby={ids.duration}
                />
              </div>
              <div className="px-4 py-3">
                <div className="flex items-baseline justify-between gap-4">
                  <span className="text-[0.9375rem] text-muted-foreground">
                    {t('editor.fields.computedExpiry')}
                  </span>
                  <span className="tabular text-[0.9375rem] font-medium" data-testid="time-expiry">
                    {computedExpiry ? formatDay(computedExpiry, locale) : '—'}
                  </span>
                </div>
                <p className="mt-1.5 text-sm text-muted-foreground">{t('editor.hints.time')}</p>
              </div>
            </>
          ))}
      </FormSection>

      <FormSection
        title={t('editor.sections.payment')}
        footer={
          editing ? (
            t('editor.footers.edit')
          ) : (
            <>
              <span className="block">{t('editor.footers.purchase')}</span>
              <span className="mt-1 block">{t('editor.footers.consumption')}</span>
            </>
          )
        }
      >
        <Field
          label={t('editor.fields.price')}
          htmlFor={ids.price}
          error={errors.price}
          errorId={errorId('price')}
        >
          <Input
            id={ids.price}
            value={values.price}
            inputMode="decimal"
            autoComplete="off"
            enterKeyHint="done"
            placeholder={t('editor.pricePlaceholder')}
            className="tabular"
            aria-invalid={!!errors.price}
            aria-describedby={describedBy('price')}
            onChange={(event) => {
              change({ ...values, price: event.target.value }, 'price')
            }}
          />
        </Field>
        <SwitchRow
          label={t('editor.fields.paid')}
          checked={values.paid}
          onCheckedChange={(paid) => {
            change({ ...values, paid })
          }}
        />
        <Field label={t('editor.fields.paymentMethod')} htmlFor={ids.method}>
          <FormSelect
            id={ids.method}
            value={values.paymentMethod}
            onChange={(event) => {
              const method: unknown = event.target.value
              if (isPaymentMethod(method)) change(withPaymentMethod(values, method))
            }}
          >
            {PAYMENT_METHODS.map((method: PaymentMethod) => (
              <option key={method} value={method}>
                {paymentMethodLabel(method)}
              </option>
            ))}
          </FormSelect>
        </Field>
        <div className="space-y-2 px-4 py-3">
          <p id={ids.accounting} className="text-sm leading-snug font-medium">
            {t('editor.fields.accounting')}
          </p>
          <SegmentedControl
            value={values.black ? 'black' : 'white'}
            onValueChange={(choice) => {
              change(withAccounting(values, choice === 'black'))
            }}
            options={accountingOptions}
            aria-labelledby={ids.accounting}
          />
        </div>
      </FormSection>

      <FormSection title={t('editor.sections.notes')}>
        <Field label={t('editor.fields.notes')} htmlFor={ids.notes}>
          <Textarea
            id={ids.notes}
            rows={3}
            value={values.notes}
            className="max-h-40 min-h-[4.5rem] resize-none"
            onChange={(event) => {
              change({ ...values, notes: event.target.value })
            }}
          />
        </Field>
      </FormSection>

      {editing && (
        <section className="space-y-2">
          <Button
            type="button"
            variant="outline"
            className="w-full border-destructive/40 text-destructive hover:bg-destructive/5 hover:text-destructive sm:w-auto"
            disabled={usedCredits > 0 || deleting}
            aria-describedby={`${id}-delete-footer`}
            onClick={onDelete}
          >
            <Trash2 aria-hidden="true" />
            {t('editor.delete.action')}
          </Button>
          <p id={`${id}-delete-footer`} className="px-1 text-sm leading-snug text-muted-foreground">
            {usedCredits > 0 ? t('editor.footers.deleteUsed') : t('editor.footers.delete')}
          </p>
        </section>
      )}
    </form>
  )
}
