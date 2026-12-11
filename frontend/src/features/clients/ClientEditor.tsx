import { zodResolver } from '@hookform/resolvers/zod'
import { useQueryClient } from '@tanstack/react-query'
import { AlertTriangle } from 'lucide-react'
import { useEffect, useId, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { useLocation, useNavigate, useParams } from 'react-router'
import { toast } from 'sonner'
import { ApiRequestError, NetworkError } from '@/api/http'
import type { ClientDetail, ClientSummary, TrainingService } from '@/api/types'
import { ConfirmDialog } from '@/components/app/ConfirmDialog'
import { ResponsiveSheet } from '@/components/app/ResponsiveSheet'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { useLocale } from '@/i18n'
import { useAmountFormatter } from '@/privacy/usePrivacy'
import { cn } from '@/lib/cn'
import { todayLocalDate } from '@/lib/dates'
import { useIsDesktop } from '@/lib/useMediaQuery'
import { useSearchParamSheet } from '@/lib/useSearchParamSheet'
import {
  clientDraftSchema,
  detailToDraft,
  emptyDraft,
  toDraftDto,
  type ClientDraftErrorCode,
  type ClientFormValues,
} from './domain/draft'
import { findDuplicates } from './domain/duplicates'
import { rateOptions } from './domain/preferences'
import { fullName } from './domain/search'
import { Field, FormSection, FormSelect, SwitchRow } from './form'
import {
  allClientsQuery,
  fetchAllClients,
  useClient,
  useFilterSearch,
  useSaveClient,
  useServices,
} from './useClients'

const FORM_ID = 'client-editor-form'

/** Error text for a failed save. */
function useSaveErrorMessage() {
  const { t } = useTranslation(['clients', 'common'])
  return (error: unknown): string => {
    if (error instanceof NetworkError) return t('common:errors.network')
    if (error instanceof ApiRequestError && error.status === 404)
      return t('common:errors.unavailable')
    if (error instanceof ApiRequestError && error.code === 'STALE_CLIENT') return t('staleClient')
    return t('common:errors.generic')
  }
}

/** `navigate('/clienti?editor=new', { state })`: fields of the new client known in advance. */
export interface NewClientState {
  prefill?: Partial<Pick<ClientFormValues, 'firstName' | 'lastName' | 'phone'>>
}

/**
 * Client editor sheet (`?editor=new` | `?editor=edit` on `/clienti/:id`): Swift `ClientEditor`.
 * Normalises and validates like `ClientDraft.validated()`, warns about possible duplicates,
 * then POSTs/PUTs the draft.
 */
export function ClientEditor() {
  const { t } = useTranslation(['clients', 'common'])
  const isDesktop = useIsDesktop()
  const sheet = useSearchParamSheet('editor')
  const location = useLocation()
  const { clientId } = useParams()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const filterSearch = useFilterSearch()
  const errorMessage = useSaveErrorMessage()

  const mode = sheet.current === 'edit' && clientId ? 'edit' : 'new'
  const open = sheet.value === 'new' || (sheet.value === 'edit' && !!clientId)
  const detail = useClient(mode === 'edit' ? clientId : undefined)
  const services = useServices(open)
  const save = useSaveClient()

  const [dirty, setDirty] = useState(false)
  const [busy, setBusy] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [duplicate, setDuplicate] = useState<{
    draft: ClientFormValues
    matches: ClientSummary[]
  } | null>(null)

  const [session, setSession] = useState(sheet.session)
  if (session !== sheet.session) {
    setSession(sheet.session)
    setDirty(false)
    setSubmitError(null)
    setDuplicate(null)
  }

  const editingId = mode === 'edit' ? (clientId ?? null) : null
  const [snapshot, setSnapshot] = useState<{ session: number; client: ClientDetail } | null>(null)
  const initialClient =
    snapshot?.session === sheet.session && snapshot.client.id === editingId ? snapshot.client : null
  if (open && editingId && !initialClient && detail.data) {
    setSnapshot({ session: sheet.session, client: detail.data })
  }
  const ready = mode === 'new' || initialClient !== null

  const submit = async (values: ClientFormValues, allowDuplicate = false) => {
    setBusy(true)
    setSubmitError(null)
    try {
      if (!allowDuplicate) {
        let all: ClientSummary[]
        try {
          all = await fetchAllClients(queryClient)
        } catch {
          all = queryClient.getQueryData<ClientSummary[]>(allClientsQuery.queryKey) ?? []
        }
        const matches = findDuplicates(values, all, editingId)
        if (matches.length > 0) {
          setDuplicate({ draft: values, matches })
          return
        }
      }
      const saved = await save.mutateAsync({ client: initialClient, draft: toDraftDto(values) })
      setDirty(false)
      if (editingId) {
        toast.success(t('editor.saved'))
        sheet.close()
      } else {
        toast.success(t('editor.created'))
        void navigate(`/clienti/${saved.id}${filterSearch}`, {
          replace: true,
          state: { fromList: true },
        })
      }
    } catch (error) {
      setSubmitError(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  let content
  if (mode === 'edit' && !initialClient && detail.isError) {
    content = (
      <p role="alert" className="flex items-start gap-2 text-[0.9375rem] text-destructive">
        <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        {t('editor.loadError')}
      </p>
    )
  } else if (!ready) {
    content = (
      <div className="space-y-6" role="status" aria-live="polite">
        <span className="sr-only">{t('common:status.loading')}</span>
        {[0, 1, 2].map((index) => (
          <Skeleton key={index} className="h-36 w-full rounded-2xl" />
        ))}
      </div>
    )
  } else {
    content = (
      <ClientEditorForm
        key={`${mode}-${sheet.session}`}
        initial={
          initialClient
            ? detailToDraft(initialClient)
            : { ...emptyDraft(), ...(location.state as NewClientState | null)?.prefill }
        }
        services={services.data}
        servicesError={services.isError}
        submitError={submitError}
        onDirtyChange={setDirty}
        onSubmit={(values) => void submit(values)}
      />
    )
  }

  return (
    <ResponsiveSheet
      reveal={mode !== 'edit'}
      open={open}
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
          disabled={busy || !ready}
          variant={isDesktop ? 'default' : 'ghost'}
          className={cn(!isDesktop && 'px-3 font-semibold text-link')}
        >
          {busy ? t('common:actions.saving') : t('common:actions.save')}
        </Button>
      }
    >
      {content}
      {/* Inside the sheet: a nested layer, so opening it is not an "outside" interaction. */}
      <ConfirmDialog
        open={duplicate !== null}
        onOpenChange={(next) => {
          if (!next) setDuplicate(null)
        }}
        title={t('editor.duplicateTitle')}
        description={
          <>
            {t('editor.duplicateBody')}
            {duplicate && (
              <span className="mt-2 block font-medium text-foreground">
                {t('editor.duplicateMatches', {
                  names: duplicate.matches.map((match) => fullName(match)).join(', '),
                })}
              </span>
            )}
          </>
        }
        confirmLabel={t('editor.saveAnyway')}
        cancelLabel={t('editor.backToForm')}
        onConfirm={() => {
          const draft = duplicate?.draft
          setDuplicate(null)
          if (draft) void submit(draft, true)
        }}
      />
    </ResponsiveSheet>
  )
}

interface ClientEditorFormProps {
  initial: ClientFormValues
  services: TrainingService[] | undefined
  servicesError: boolean
  submitError: string | null
  onDirtyChange: (dirty: boolean) => void
  onSubmit: (values: ClientFormValues) => void
}

function ClientEditorForm({
  initial,
  services,
  servicesError,
  submitError,
  onDirtyChange,
  onSubmit,
}: ClientEditorFormProps) {
  const { t } = useTranslation(['clients', 'common'])
  const formatAmount = useAmountFormatter()
  const locale = useLocale()
  const id = useId()
  const ids = {
    firstName: `${id}-first`,
    lastName: `${id}-last`,
    birthDate: `${id}-birth`,
    service: `${id}-service`,
    rate: `${id}-rate`,
    phone: `${id}-phone`,
    email: `${id}-email`,
    emailError: `${id}-email-error`,
    taxCode: `${id}-tax`,
    address: `${id}-address`,
    joinedOn: `${id}-joined`,
    joinedOnError: `${id}-joined-error`,
    notes: `${id}-notes`,
    physical: `${id}-physical`,
  }

  const {
    register,
    handleSubmit,
    control,
    setValue,
    formState: { errors, isDirty },
  } = useForm<ClientFormValues, unknown, ClientFormValues>({
    defaultValues: initial,
    resolver: zodResolver(clientDraftSchema),
  })

  useEffect(() => {
    onDirtyChange(isDirty)
  }, [isDirty, onDirtyChange])

  const message = (code: string | undefined) =>
    code ? t(`validation.${code as ClientDraftErrorCode}`) : null

  const birthDate = useWatch({ control, name: 'birthDate' })
  const serviceId = useWatch({ control, name: 'preferredServiceId' })
  const rateId = useWatch({ control, name: 'preferredRateId' })
  const selectedService = services?.find((service) => service.id === serviceId)
  const choosable = (services ?? [])
    .filter(
      (service) => !service.importedPackagesOnly && (!service.archived || service.id === serviceId),
    )
    .sort((a, b) => a.name.localeCompare(b.name, locale))
  const rates = rateOptions(selectedService)
  const noActiveServices =
    !!services && services.every((service) => service.archived || service.importedPackagesOnly)
  const nameError = message(errors.firstName?.message ?? errors.lastName?.message)

  return (
    <form
      id={FORM_ID}
      noValidate
      onSubmit={(event) => void handleSubmit(onSubmit)(event)}
      className="space-y-7"
    >
      {submitError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-2xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-[0.9375rem]"
        >
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden="true" />
          <div>
            <p className="font-semibold">{t('editor.saveFailedTitle')}</p>
            <p className="text-muted-foreground">{submitError}</p>
          </div>
        </div>
      )}

      <FormSection
        title={t('editor.sections.personal')}
        footer={t('editor.footers.personal')}
        error={nameError}
      >
        <Field label={t('editor.fields.firstName')} htmlFor={ids.firstName}>
          <Input
            id={ids.firstName}
            autoComplete="given-name"
            autoCapitalize="words"
            aria-invalid={!!errors.firstName}
            {...register('firstName')}
          />
        </Field>
        <Field label={t('editor.fields.lastName')} htmlFor={ids.lastName}>
          <Input
            id={ids.lastName}
            autoComplete="family-name"
            autoCapitalize="words"
            aria-invalid={!!errors.lastName}
            {...register('lastName')}
          />
        </Field>
        <SwitchRow
          label={t('editor.fields.hasBirthDate')}
          checked={birthDate !== null}
          onCheckedChange={(on) => {
            setValue('birthDate', on ? (birthDate ?? todayLocalDate()) : null, {
              shouldDirty: true,
            })
          }}
        />
        {birthDate !== null && (
          <Field
            label={t('editor.fields.birthDate')}
            htmlFor={ids.birthDate}
            className="animate-in duration-150 fade-in-0 motion-safe:slide-in-from-top-1"
          >
            <Input
              id={ids.birthDate}
              type="date"
              autoComplete="bday"
              value={birthDate}
              max={todayLocalDate()}
              onChange={(event) => {
                setValue('birthDate', event.target.value, { shouldDirty: true })
              }}
            />
          </Field>
        )}
      </FormSection>

      <FormSection
        title={t('editor.sections.preferences')}
        footer={t('editor.footers.preferences')}
        error={message(errors.preferredRateId?.message)}
      >
        {servicesError ? (
          <p className="flex items-start gap-2 px-4 py-3 text-[0.9375rem] text-warning">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            {t('editor.servicesError')}
          </p>
        ) : (
          <>
            <Field label={t('editor.fields.preferredService')} htmlFor={ids.service}>
              <FormSelect
                id={ids.service}
                value={serviceId ?? ''}
                disabled={!services}
                onChange={(event) => {
                  setValue('preferredServiceId', event.target.value || null, {
                    shouldDirty: true,
                  })
                  setValue('preferredRateId', null, { shouldDirty: true })
                }}
              >
                <option value="">{t('editor.noService')}</option>
                {choosable.map((service) => (
                  <option key={service.id} value={service.id}>
                    {service.archived
                      ? t('editor.serviceInactive', { name: service.name })
                      : service.name}
                  </option>
                ))}
                {serviceId && !selectedService && (
                  <option value={serviceId}>
                    {services ? t('editor.serviceUnavailable') : t('common:status.loading')}
                  </option>
                )}
              </FormSelect>
            </Field>
            {serviceId && (
              <Field label={t('editor.fields.preferredRate')} htmlFor={ids.rate}>
                <FormSelect
                  id={ids.rate}
                  value={rateId ?? ''}
                  disabled={!services}
                  aria-invalid={!!errors.preferredRateId}
                  onChange={(event) => {
                    setValue('preferredRateId', event.target.value || null, { shouldDirty: true })
                  }}
                >
                  <option value="">{t('editor.defaultRate')}</option>
                  {rates.map((rate) => (
                    <option key={rate.id} value={rate.id}>
                      {t('editor.rateOption', {
                        name: rate.name,
                        price: formatAmount(rate.priceCents),
                      })}
                    </option>
                  ))}
                  {rateId && !rates.some((rate) => rate.id === rateId) && (
                    <option value={rateId}>{t('editor.rateUnavailable')}</option>
                  )}
                </FormSelect>
              </Field>
            )}
            {noActiveServices && (
              <p className="px-4 py-3 text-sm text-muted-foreground">
                {t('editor.noActiveServices')}
              </p>
            )}
          </>
        )}
      </FormSection>

      <FormSection title={t('editor.sections.contacts')}>
        <Field label={t('editor.fields.phone')} htmlFor={ids.phone}>
          <Input
            id={ids.phone}
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            {...register('phone')}
          />
        </Field>
        <Field
          label={t('editor.fields.email')}
          htmlFor={ids.email}
          error={message(errors.email?.message)}
          errorId={ids.emailError}
        >
          <Input
            id={ids.email}
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            aria-invalid={!!errors.email}
            aria-describedby={errors.email ? ids.emailError : undefined}
            {...register('email')}
          />
        </Field>
      </FormSection>

      <FormSection title={t('editor.sections.billing')} footer={t('editor.footers.billing')}>
        <Field label={t('editor.fields.taxCode')} htmlFor={ids.taxCode}>
          <Input
            id={ids.taxCode}
            autoCapitalize="characters"
            autoCorrect="off"
            autoComplete="off"
            spellCheck={false}
            className="uppercase"
            {...register('taxCode')}
          />
        </Field>
        <Field label={t('editor.fields.billingAddress')} htmlFor={ids.address}>
          <Textarea
            id={ids.address}
            rows={2}
            autoComplete="street-address"
            className="max-h-[7.25rem] min-h-[4.5rem] resize-none"
            {...register('billingAddress')}
          />
        </Field>
      </FormSection>

      <FormSection title={t('editor.sections.relationship')}>
        <Field
          label={t('editor.fields.joinedOn')}
          htmlFor={ids.joinedOn}
          error={message(errors.joinedOn?.message)}
          errorId={ids.joinedOnError}
        >
          <Input
            id={ids.joinedOn}
            type="date"
            required
            aria-invalid={!!errors.joinedOn}
            aria-describedby={errors.joinedOn ? ids.joinedOnError : undefined}
            {...register('joinedOn')}
          />
        </Field>
      </FormSection>

      <FormSection title={t('editor.sections.notes')} footer={t('editor.footers.notes')}>
        <div className="p-3">
          <Textarea
            id={ids.notes}
            aria-label={t('editor.fields.notes')}
            className="min-h-[110px] border-transparent bg-transparent shadow-none dark:bg-transparent"
            {...register('notes')}
          />
        </div>
      </FormSection>

      <FormSection
        title={t('editor.sections.physicalAnalysis')}
        footer={t('editor.footers.physicalAnalysis')}
      >
        <div className="p-3">
          <Textarea
            id={ids.physical}
            aria-label={t('editor.fields.physicalAnalysis')}
            className="min-h-[110px] border-transparent bg-transparent shadow-none dark:bg-transparent"
            {...register('physicalAnalysis')}
          />
        </div>
      </FormSection>
    </form>
  )
}
