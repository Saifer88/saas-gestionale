import { useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, CalendarPlus, Info, Loader2, Lock, UserPlus } from 'lucide-react'
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
  type SyntheticEvent,
} from 'react'
import { useTranslation } from 'react-i18next'
import { useLocation, useSearchParams } from 'react-router'
import { clientKeys, getClient } from '@/api/clients'
import { isApiRequestError } from '@/api/http'
import type {
  ClientDetail,
  LessonPackage,
  LocalDateTime,
  PaymentMethod,
  SessionDetail,
  SessionDraft,
  SessionStatus,
  TrainingService,
  Uuid,
} from '@/api/types'
import { ClientCombobox } from '@/components/app/ClientCombobox'
import { ConfirmDialog } from '@/components/app/ConfirmDialog'
import { DurationStepper } from '@/components/app/DurationStepper'
import { ResponsiveSheet } from '@/components/app/ResponsiveSheet'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { Field, FormSection, FormSelect } from '@/features/clients/form'
import { useAllClients } from '@/features/clients/useClients'
import { usePackages } from '@/features/packages/usePackages'
import { compatiblePackages } from '@/features/packages/domain/status'
import { byServiceName } from '@/features/services/domain/search'
import { useServices } from '@/features/services/useServices'
import { useLocale } from '@/i18n'
import { useAmountFormatter } from '@/privacy/usePrivacy'
import {
  addDays,
  combineDateTime,
  formatDateTime,
  parseLocalDate,
  startOfWeekMonday,
} from '@/lib/dates'
import { useSearchParamSheet } from '@/lib/useSearchParamSheet'
import { useIsDesktop } from '@/lib/useMediaQuery'
import {
  dropIncompatiblePackages,
  draftToValues,
  emptyParticipant,
  hasSessionErrors,
  newSessionValues,
  rateOptions,
  sameSessionValues,
  serviceLabel,
  SESSION_DURATION_MAX,
  SESSION_DURATION_MIN,
  SESSION_DURATION_STEP,
  sessionToValues,
  splitStart,
  startOf,
  toSessionDraftDto,
  validateSession,
  withDefaults,
  type ParticipantValues,
  type SessionErrors,
  type SessionFormValues,
} from './domain/draft'
import { isPaymentMethod, PAYMENT_METHODS, paymentMethodLabel } from './domain/payment'
import { participantDefaults, proposeAppointment } from './domain/proposal'
import { EDIT_LOCKED } from './domain/status'
import { plusMinutesLocal } from './domain/suggestions'
import { OverlapWarnings } from './OverlapWarnings'
import { AdditionalParticipant, ParticipantBilling } from './ParticipantFields'
import { QuickChoices } from './QuickChoices'
import {
  APPOINTMENT_PARAM,
  CLIENT_PARAM,
  fetchBusySlots,
  START_PARAM,
  PREVIOUS_SERVICE_PARAM,
  useAgendaErrorMessage,
  useAgendaLookups,
  useBusySlots,
  useSaveSession,
  useSessionDetail,
  type AgendaLookups,
} from './useAgenda'

const FORM_ID = 'session-editor-form'
const DRAFT_FORM_ID = 'session-draft-form'

/**
 * The session form for an appointment not saved yet (Panoramica "Prossimo appuntamento"):
 * "Applica" returns the edited draft, the caller saves it.
 */
export function SessionDraftEditor({
  draft,
  onApply,
  onClose,
}: {
  /** `null` keeps the sheet closed. */
  draft: SessionDraft | null
  onApply: (draft: SessionDraft) => void
  onClose: () => void
}) {
  const { t } = useTranslation(['agenda', 'common'])
  const services = useServices()
  const packages = usePackages()
  const lookups = useAgendaLookups()
  const errorMessage = useAgendaErrorMessage()
  const statusRef = useRef<SessionStatus>('PLANNED')
  const [dirty, setDirty] = useState(false)
  const ready = services.isSuccess && packages.isSuccess
  return (
    <ResponsiveSheet
      open={draft !== null}
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      title={t('editor.draftTitle')}
      dirty={dirty}
      footer={
        ready && (
          <Button type="submit" form={DRAFT_FORM_ID}>
            {t('editor.apply')}
          </Button>
        )
      }
    >
      {services.isError || packages.isError ? (
        <p role="alert" className="flex items-start gap-2 text-[0.9375rem] text-destructive">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          {t('editor.loadError')}
        </p>
      ) : !ready || !draft ? (
        <div role="status" aria-live="polite">
          <span className="sr-only">{t('common:status.loading')}</span>
          <Skeleton className="h-80 w-full rounded-2xl" />
        </div>
      ) : (
        <SessionForm
          formId={DRAFT_FORM_ID}
          initialValues={draftToValues(draft, services.data)}
          stored={undefined}
          initialClient={null}
          clientLocked
          presetStart={draft.startDate}
          fallbackServiceId={null}
          services={services.data}
          packages={packages.data}
          lookups={lookups}
          readOnly={false}
          submitted={false}
          submitError={null}
          errorMessage={errorMessage}
          statusRef={statusRef}
          onDirtyChange={setDirty}
          onSubmit={(values) => {
            setDirty(false)
            onApply(toSessionDraftDto(values, 'PLANNED'))
          }}
        />
      )}
    </ResponsiveSheet>
  )
}

interface SheetState {
  sheet?: string
}

/** `inizio=YYYY-MM-DDTHH:mm` → `LocalDateTime`, `null` when absent or malformed. */
function presetStartOf(value: string | null): LocalDateTime | null {
  if (!value) return null
  const [day = '', time = ''] = value.split('T')
  return parseLocalDate(day) ? combineDateTime(day, time.slice(0, 5)) : null
}

/** The days whose weeks feed the quick choices and the proposal: today and next Monday. */
function proposalDays(now: Date): Date[] {
  return [now, addDays(startOfWeekMonday(now), 7)]
}

interface SessionEditorProps {
  /**
   * Fixed client of a new appointment (client detail quick action): the client picker is
   * locked and the proposal is applied on opening.
   */
  clientId?: Uuid
  /** After a successful save (the sheet is already closing). */
  /** `previousStart`/`previousStatus`: values before an edit (undefined for a new booking). */
  onSaved?: (session: SessionDetail, previousStart?: string, previousStatus?: SessionStatus) => void
  onPlanMultiple?: (draft: SessionDraft) => void
}

/**
 * Session editor `?appuntamento=new|<id>` (+ `inizio`, `cliente`): Swift `SessionEditor`.
 * Client first; then service, package or rate and price, other participants, quick days and
 * hours (new only), manual date/time and duration, notes, live overlaps. "Provvisorio" saves
 * PROVISIONAL, "Programma" PLANNED; a 409 on "Programma" offers "Salva come provvisorio".
 * Route-agnostic: it only reads its search params.
 */
export function SessionEditor({ clientId: fixedClientId, onSaved, onPlanMultiple }: SessionEditorProps) {
  const { t } = useTranslation(['agenda', 'common'])
  const sheet = useSearchParamSheet(APPOINTMENT_PARAM)
  const [params, setParams] = useSearchParams()
  const location = useLocation()
  const target = sheet.current
  const editing = target !== null && target !== 'new'
  const existing = useSessionDetail(editing ? target : null, sheet.isOpen)
  const clients = useAllClients()
  const services = useServices()
  const packages = usePackages()
  const lookups = useAgendaLookups()
  const save = useSaveSession()
  const errorMessage = useAgendaErrorMessage()
  /** Which footer button submitted the form (they live outside it, in the sheet footer). */
  const statusRef = useRef<SessionStatus>('PLANNED')

  const [dirty, setDirty] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [overlap, setOverlap] = useState<{ message: string; values: SessionFormValues } | null>(
    null,
  )
  // From "Programma" on, the refetched packages already count this booking: no renewal offer.
  const [submitted, setSubmitted] = useState(false)
  const [session, setSession] = useState(sheet.session)
  if (session !== sheet.session) {
    setSession(sheet.session)
    setSubmitted(false)
    setDirty(false)
    setSubmitError(null)
    setOverlap(null)
  }

  const close = () => {
    if ((location.state as SheetState | null)?.sheet === APPOINTMENT_PARAM) {
      sheet.close()
      return
    }
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        next.delete(APPOINTMENT_PARAM)
        next.delete(START_PARAM)
        next.delete(CLIENT_PARAM)
        next.delete(PREVIOUS_SERVICE_PARAM)
        return next
      },
      { replace: true },
    )
  }

  const stored = editing ? existing.data : undefined
  const readOnly = stored !== undefined && EDIT_LOCKED.has(stored.status)

  const submit = async (values: SessionFormValues, status: SessionStatus) => {
    setSubmitError(null)
    setSubmitted(true)
    try {
      const saved = await save.mutateAsync({
        id: editing ? target : null,
        draft: toSessionDraftDto(values, status, stored),
      })
      setDirty(false)
      close()
      onSaved?.(saved, stored?.startDate, stored?.status)
    } catch (error) {
      setSubmitted(false)
      if (status === 'PLANNED' && isApiRequestError(error) && error.status === 409) {
        setOverlap({ message: errorMessage(error), values })
      } else {
        setSubmitError(errorMessage(error))
      }
    }
  }

  const ready =
    clients.isSuccess &&
    services.isSuccess &&
    packages.isSuccess &&
    (!editing || existing.isSuccess)
  const loadFailed =
    clients.isError || services.isError || packages.isError || (editing && existing.isError)

  let content: ReactNode
  if (loadFailed) {
    content = (
      <p role="alert" className="flex items-start gap-2 text-[0.9375rem] text-destructive">
        <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        {editing && isApiRequestError(existing.error) && existing.error.status === 404
          ? t('editor.notFound')
          : t('editor.loadError')}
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
    const activeIds = new Set(clients.data.filter((c) => !c.archived).map((c) => c.id))
    const prefill = fixedClientId ?? params.get(CLIENT_PARAM)
    const initialClient = !editing && prefill && activeIds.has(prefill) ? prefill : null
    const presetStart = editing ? null : presetStartOf(params.get(START_PARAM))
    content = (
      <SessionForm
        key={`${target ?? ''}-${String(sheet.session)}`}
        stored={stored}
        initialClient={initialClient}
        clientLocked={!!fixedClientId && !editing}
        presetStart={presetStart}
        fallbackServiceId={initialClient ? params.get(PREVIOUS_SERVICE_PARAM) : null}
        services={services.data}
        packages={packages.data}
        lookups={lookups}
        readOnly={readOnly}
        submitted={submitted}
        submitError={submitError}
        errorMessage={errorMessage}
        statusRef={statusRef}
        onDirtyChange={setDirty}
        onSubmit={(values, status) => void submit(values, status)}
        onPlanMultiple={!editing && onPlanMultiple
          ? (values) => onPlanMultiple(toSessionDraftDto(values, 'PLANNED'))
          : undefined}
      />
    )
  }

  const footer =
    ready && !readOnly ? (
      <>
        <Button
          type="submit"
          form={FORM_ID}
          variant="outline"
          disabled={save.isPending}
          onClick={() => {
            statusRef.current = 'PROVISIONAL'
          }}
          className="border-warning/60 text-warning hover:bg-warning/10 hover:text-warning"
          data-testid="save-provisional"
        >
          {t('editor.provisional')}
        </Button>
        <Button
          type="submit"
          form={FORM_ID}
          disabled={save.isPending}
          onClick={() => {
            statusRef.current = 'PLANNED'
          }}
          data-testid="save-planned"
        >
          {save.isPending && <Loader2 className="motion-safe:animate-spin" aria-hidden="true" />}
          {save.isPending ? t('editor.saving') : t('editor.schedule')}
        </Button>
      </>
    ) : undefined

  return (
    <ResponsiveSheet
      reveal={!editing}
      open={sheet.isOpen}
      onOpenChange={(next) => {
        if (!next) close()
      }}
      title={editing ? t('editor.editTitle') : t('editor.newTitle')}
      cancelLabel={readOnly ? t('editor.close') : undefined}
      dirty={dirty}
      footer={footer}
    >
      {content}
      {/* Inside the sheet: a sibling dialog would count as an outside interaction. */}
      <ConfirmDialog
        open={overlap !== null}
        onOpenChange={(open) => {
          if (!open) setOverlap(null)
        }}
        title={t('editor.overlap.title')}
        description={
          <>
            <span className="block">{overlap?.message}</span>
            <span className="mt-2 block">{t('editor.overlap.hint')}</span>
          </>
        }
        confirmLabel={t('editor.overlap.provisional')}
        cancelLabel={t('editor.overlap.back')}
        onConfirm={() => {
          const values = overlap?.values
          setOverlap(null)
          if (values) void submit(values, 'PROVISIONAL')
        }}
      />
    </ResponsiveSheet>
  )
}

interface SessionFormProps {
  /** Defaults to the agenda editor form. */
  formId?: string
  /** A new appointment already drafted elsewhere (no proposal on opening). */
  initialValues?: SessionFormValues
  stored: SessionDetail | undefined
  initialClient: Uuid | null
  clientLocked: boolean
  presetStart: LocalDateTime | null
  fallbackServiceId: Uuid | null
  services: TrainingService[]
  packages: LessonPackage[]
  lookups: AgendaLookups
  readOnly: boolean
  /** Saving or saved: the renewal offer is hidden. */
  submitted: boolean
  submitError: string | null
  errorMessage: (error: unknown) => string
  statusRef: RefObject<SessionStatus>
  onDirtyChange: (dirty: boolean) => void
  onSubmit: (values: SessionFormValues, status: SessionStatus) => void
  onPlanMultiple?: (values: SessionFormValues) => void
}

function SessionForm({
  formId = FORM_ID,
  initialValues,
  stored,
  initialClient,
  clientLocked,
  presetStart,
  fallbackServiceId,
  services,
  packages,
  lookups,
  readOnly,
  submitted,
  submitError,
  errorMessage,
  statusRef,
  onDirtyChange,
  onSubmit,
  onPlanMultiple,
}: SessionFormProps) {
  const { t } = useTranslation(['agenda', 'common'])
  const locale = useLocale()
  const formatAmount = useAmountFormatter()
  const queryClient = useQueryClient()
  const id = useId()
  const editing = !!stored
  const isDesktop = useIsDesktop()
  const compactBilling = !editing && !isDesktop
  const [initial] = useState(() =>
    stored
      ? sessionToValues(stored, services)
      : initialValues ?? newSessionValues(presetStart, initialClient, new Date()),
  )
  const [values, setValues] = useState(initial)
  const [touched, setTouched] = useState(false)
  // Renewal offer for used-up packages; the edited booking is already counted in `bookedCredits`.
  const ownBookings = useMemo(
    () =>
      stored && (stored.status === 'PLANNED' || stored.status === 'PROVISIONAL')
        ? stored.participants.flatMap((p) => (p.packageId ? [p.packageId] : []))
        : [],
    [stored],
  )
  const renewalNames = readOnly || submitted
    ? undefined
    : { client: lookups.clientName, service: (serviceId: Uuid) => lookups.agendaServiceName(serviceId) }
  const [errors, setErrors] = useState<SessionErrors>({})
  const [notices, setNotices] = useState<string[]>([])
  const [serviceNotice, setServiceNotice] = useState<string | null>(null)
  const [proposing, setProposing] = useState(false)
  const [details, setDetails] = useState<Record<Uuid, ClientDetail>>({})
  const proposalToken = useRef(0)
  const bannerRef = useRef<HTMLDivElement>(null)

  const dirty = touched && !sameSessionValues(initial, values)
  useEffect(() => {
    onDirtyChange(dirty)
  }, [dirty, onDirtyChange])

  const start = startOf(values)
  const startDay = parseLocalDate(values.day)
  const busy = useBusySlots([...proposalDays(new Date()), ...(startDay ? [startDay] : [])])
  const rates = rateOptions(services, values.serviceId)
  const [main, ...others] = values.participants
  const originalClients = useMemo(
    () => (stored ? stored.participants.map((p) => p.clientId) : []),
    [stored],
  )
  const selectableServices = useMemo(
    () =>
      services
        .filter(
          (service) =>
            service.id === stored?.serviceId ||
            (!service.archived &&
              (!service.importedPackagesOnly ||
                values.participants.some(
                  (p) =>
                    compatiblePackages({
                      packages,
                      clientId: p.clientId,
                      serviceId: service.id,
                      at: start ?? values.day,
                    }).length > 0,
                ))),
        )
        .sort(byServiceName),
    [services, stored, values.participants, values.day, start, packages],
  )

  const update = (change: (prev: SessionFormValues) => SessionFormValues) => {
    setTouched(true)
    setValues(change)
  }
  const updateParticipant = (key: string, next: ParticipantValues) => {
    update((prev) => ({
      ...prev,
      participants: prev.participants.map((p) => (p.key === key ? next : p)),
    }))
    setErrors((prev) => ({ ...prev, prices: undefined, form: undefined }))
  }

  const loadClient = useCallback(
    (clientId: Uuid) =>
      queryClient.query({
        queryKey: clientKeys.detail(clientId),
        queryFn: ({ signal }) => getClient(clientId, signal),
      }),
    [queryClient],
  )

  /** Swift client picker of a new appointment: apply `AppointmentSelection.propose`. */
  const proposeFor = useCallback(
    async (clientId: Uuid) => {
      proposalToken.current += 1
      const token = proposalToken.current
      setProposing(true)
      setNotices([])
      try {
        const now = new Date()
        const [client, slots] = await Promise.all([
          loadClient(clientId),
          presetStart ? [] : fetchBusySlots(queryClient, proposalDays(now)),
        ])
        if (token !== proposalToken.current) return
        const proposal = proposeAppointment({
          client,
          services,
          packages,
          busy: slots,
          now,
          presetStart,
          fallbackServiceId: client.id === initialClient ? fallbackServiceId : null,
        })
        setDetails((prev) => ({ ...prev, [client.id]: client }))
        const service = services.find((item) => item.id === proposal.serviceId) ?? null
        setValues((prev) => ({
          ...prev,
          serviceId: proposal.serviceId,
          paymentMethod: client.preferredPaymentMethod,
          durationMinutes: proposal.durationMinutes,
          ...splitStart(proposal.start),
          participants: prev.participants.map((participant, index) =>
            index === 0
              ? withDefaults(participant, {
                  rateId: proposal.rateId,
                  priceCents: proposal.priceCents,
                  packageId: proposal.packageId,
                })
              : participant.clientId
                ? withDefaults(
                    participant,
                    participantDefaults({
                      client: details[participant.clientId] ?? null,
                      service,
                      packages,
                      at: proposal.start,
                      updatePackage: true,
                      preferAvailablePackage: true,
                    }),
                  )
                : participant,
          ),
        }))
        setNotices(proposal.notices)
        setServiceNotice(null)
      } catch (error) {
        if (token === proposalToken.current) setNotices([errorMessage(error)])
      } finally {
        if (token === proposalToken.current) setProposing(false)
      }
    },
    [details, errorMessage, fallbackServiceId, initialClient, loadClient, packages, presetStart, queryClient, services],
  )

  // A prefilled client (`cliente=` or the fixed client) gets the proposal on opening.
  const proposedInitial = useRef(false)
  useEffect(() => {
    if (proposedInitial.current || editing || !initialClient) return
    proposedInitial.current = true
    void proposeFor(initialClient)
  }, [editing, initialClient, proposeFor])

  const pickMainClient = (clientId: Uuid) => {
    const changed = clientId !== main?.clientId
    update((prev) => ({
      ...prev,
      participants: prev.participants.map((participant, index) =>
        index === 0
          ? {
              ...participant,
              clientId,
              ...(editing && changed ? { packageId: null, paid: false, black: null } : {}),
            }
          : participant,
      ),
    }))
    setErrors({})
    if (!editing) void proposeFor(clientId)
    else if (changed) setNotices([t('editor.clientChanged')])
  }

  const pickOtherClient = (key: string, clientId: Uuid) => {
    update((prev) => ({
      ...prev,
      participants: prev.participants.map((p) =>
        p.key === key ? { ...p, clientId, packageId: null } : p,
      ),
    }))
    setErrors((prev) => ({ ...prev, form: undefined }))
    void loadClient(clientId)
      .then((client) => {
        setDetails((prev) => ({ ...prev, [client.id]: client }))
        setValues((prev) => {
          const service = services.find((item) => item.id === prev.serviceId) ?? null
          const at = startOf(prev) ?? `${prev.day}T00:00:00`
          return {
            ...prev,
            participants: prev.participants.map((p) =>
              p.key === key && p.clientId === clientId
                ? withDefaults(
                    p,
                    participantDefaults({
                      client, service, packages, at, updatePackage: true,
                      preferAvailablePackage: !editing,
                    }),
                  )
                : p,
            ),
          }
        })
      })
      .catch(() => undefined)
  }

  /** Swift `selectService` + plan rule: incompatible packages are dropped with a notice. */
  const selectService = (serviceId: Uuid | null, selectedPackage?: LessonPackage) => {
    const service = services.find((item) => item.id === serviceId) ?? null
    const at = start ?? `${values.day}T00:00:00`
    // A package just created (renewal) may not be in the loaded list yet.
    const known = selectedPackage && !packages.some((p) => p.id === selectedPackage.id)
      ? [...packages, selectedPackage]
      : packages
    const configured = values.participants.map((current, index) => {
      const participant = index === 0 && selectedPackage
        ? { ...current, packageId: selectedPackage.id }
        : current
      if (!service) return participant
      if (service.importedPackagesOnly) {
        const eligible = compatiblePackages({
          packages: known,
          clientId: participant.clientId,
          serviceId,
          at,
        })
        return {
          ...participant,
          packageId:
            eligible.find((p) => p.id === participant.packageId)?.id ?? eligible[0]?.id ?? null,
        }
      }
      if (index === 0) {
        const rate = rateOptions(services, service.id)[0]
        return withDefaults(participant, {
          rateId: rate?.id ?? null,
          priceCents: rate?.priceCents ?? 0,
        })
      }
      return withDefaults(
        participant,
        participantDefaults({
          client: participant.clientId ? (details[participant.clientId] ?? null) : null,
          service,
          packages: known,
          at,
          updatePackage: false,
        }),
      )
    })
    const dropped = dropIncompatiblePackages(configured, serviceId, known)
    setTouched(true)
    setValues({
      ...values,
      serviceId,
      durationMinutes: service?.durationMinutes ?? values.durationMinutes,
      participants: dropped.participants,
    })
    setServiceNotice(dropped.removed ? t('editor.packageRemoved') : null)
    setErrors((prev) => ({ ...prev, form: undefined, prices: undefined }))
  }

  const setStart = (next: LocalDateTime) => {
    update((prev) => ({ ...prev, ...splitStart(next) }))
    setErrors((prev) => ({ ...prev, day: undefined, time: undefined }))
  }

  const addParticipant = () => {
    const rate = rates[0]
    update((prev) => ({
      ...prev,
      participants: [
        ...prev.participants,
        withDefaults(emptyParticipant(), {
          rateId: rate?.id ?? null,
          priceCents: rate?.priceCents ?? 0,
        }),
      ],
    }))
  }

  const handleSubmit = (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault()
    const submitter = event.nativeEvent instanceof SubmitEvent ? event.nativeEvent.submitter : null
    const status = statusRef.current
    statusRef.current = 'PLANNED'
    if (readOnly) return
    const found = validateSession(values)
    if (
      services.some((s) => s.id === values.serviceId && s.importedPackagesOnly) &&
      (!values.participants.some((p) => p.packageId) ||
        values.participants.some(
          (p) =>
            !p.packageId &&
            !(
              stored?.serviceId === values.serviceId &&
              stored.participants.some((old) => old.clientId === p.clientId && !old.packageId)
            ),
        ))
    ) {
      found.form = t('editor.importedPackageRequired')
    }
    setErrors(found)
    if (hasSessionErrors(found)) {
      if (found.day) document.getElementById(`${id}-day`)?.focus()
      else if (found.time) document.getElementById(`${id}-time`)?.focus()
      return
    }
    if (submitter?.id === `${id}-plan-multiple` && onPlanMultiple) onPlanMultiple(values)
    else onSubmit(values, status)
  }

  const directPayers = values.participants.some((p) => p.packageId === null)
  const paymentField = directPayers && (
    <Field
      label={t('editor.fields.paymentMethod')}
      htmlFor={`${id}-method`}
      className={compactBilling ? 'min-w-0' : undefined}
    >
      <FormSelect
        id={`${id}-method`}
        value={values.paymentMethod}
        onChange={(event) => {
          const method: unknown = event.target.value
          if (isPaymentMethod(method)) update((prev) => ({ ...prev, paymentMethod: method }))
        }}
      >
        {PAYMENT_METHODS.map((method: PaymentMethod) => (
          <option key={method} value={method}>
            {paymentMethodLabel(method)}
          </option>
        ))}
      </FormSelect>
    </Field>
  )
  const pairPayment = compactBilling && main?.packageId === null
  const serviceField = (
    <Field
      label={t('editor.fields.service')}
      htmlFor={`${id}-service`}
      hint={
        selectableServices.length === 0 ? (
          <span className="text-warning">{t('editor.hints.noServices')}</span>
        ) : serviceNotice ? (
          <span role="status" className="text-warning" data-testid="service-notice">
            {serviceNotice}
          </span>
        ) : undefined
      }
    >
      <FormSelect
        id={`${id}-service`}
        value={values.serviceId ?? ''}
        onChange={(event) => selectService(event.target.value || null)}
      >
        <option value="">{t('editor.fields.servicePlaceholder')}</option>
        {selectableServices.map((service) => (
          <option key={service.id} value={service.id}>
            {serviceLabel(service, formatAmount)}
          </option>
        ))}
      </FormSelect>
    </Field>
  )
  const end = start ? plusMinutesLocal(start, values.durationMinutes) : null
  const banner = errors.form ?? submitError
  useEffect(() => {
    if (banner) bannerRef.current?.scrollIntoView({ block: 'nearest' })
  }, [banner])

  return (
    <form id={formId} noValidate onSubmit={handleSubmit} className="space-y-6">
      {/*
        Default button of the form (first submit button in tree order): Enter in a field
        submits as "Programma" (Swift default action), not as the first footer button.
      */}
      <button type="submit" hidden tabIndex={-1} aria-hidden="true" />
      {banner && (
        <div
          ref={bannerRef}
          role="alert"
          className="flex items-start gap-2.5 rounded-2xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-[0.9375rem]"
        >
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden="true" />
          <div>
            <p className="font-semibold">{t('editor.saveFailedTitle')}</p>
            <p className="text-muted-foreground">{banner}</p>
          </div>
        </div>
      )}

      <FormSection title={t('editor.sections.client')}>
        <Field label={t('editor.fields.client')} htmlFor={`${id}-client`}>
          <ClientCombobox
            id={`${id}-client`}
            value={main?.clientId ?? null}
            exclude={others.flatMap((p) => (p.clientId ? [p.clientId] : []))}
            includeArchived={originalClients}
            disabled={readOnly || clientLocked}
            onChange={pickMainClient}
          />
        </Field>
      </FormSection>

      {!main?.clientId ? (
        <p
          className="px-1 text-[0.9375rem] text-muted-foreground"
          data-testid="select-client-first"
        >
          {t('editor.selectClientFirst')}
        </p>
      ) : (
        <>
          {readOnly && (
            <p className="flex items-start gap-3 rounded-2xl border bg-card px-4 py-3 text-[0.9375rem] shadow-card">
              <Lock className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              {t('editor.readOnly')}
            </p>
          )}
          {(proposing || notices.length > 0) && (
            <FormSection title={t('editor.sections.notices')}>
              <ul className="divide-y" aria-live="polite" data-testid="editor-notices">
                {proposing ? (
                  <li className="flex items-center gap-2 px-4 py-3 text-sm text-muted-foreground">
                    <Loader2 className="size-4 motion-safe:animate-spin" aria-hidden="true" />
                    {t('editor.proposing')}
                  </li>
                ) : (
                  notices.map((text) => (
                    <li
                      key={text}
                      className="flex items-start gap-2 px-4 py-3 text-sm text-muted-foreground"
                    >
                      <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                      {text}
                    </li>
                  ))
                )}
              </ul>
            </FormSection>
          )}

          <fieldset disabled={readOnly} className="min-w-0 space-y-6">
            <FormSection
              title={t('editor.sections.billing')}
            >
              {editing && serviceField}
              <ParticipantBilling
                participant={main}
                onChange={(next) => {
                  updateParticipant(main.key, next)
                }}
                serviceId={values.serviceId}
                rates={rates}
                packages={packages}
                start={start}
                paymentMethod={values.paymentMethod}
                priceError={errors.prices?.[main.key]}
                disabled={readOnly}
                compact={compactBilling}
                ownBookings={ownBookings}
                names={renewalNames}
                paymentField={pairPayment ? paymentField : undefined}
                packageFirst={!editing ? {
                  services: selectableServices,
                  serviceField,
                  onSelect: (pkg) => selectService(pkg.serviceId, pkg),
                } : undefined}
              />
              {!pairPayment && paymentField}
            </FormSection>

            {others.map((participant, index) => (
              <AdditionalParticipant
                key={participant.key}
                number={index + 2}
                participant={participant}
                exclude={values.participants.flatMap((p) =>
                  p.key !== participant.key && p.clientId ? [p.clientId] : [],
                )}
                includeArchived={originalClients}
                serviceId={values.serviceId}
                rates={rates}
                packages={packages}
                start={start}
                paymentMethod={values.paymentMethod}
                priceError={errors.prices?.[participant.key]}
                disabled={readOnly}
                compact={compactBilling}
                ownBookings={ownBookings}
                names={renewalNames}
                onChange={(next) => {
                  updateParticipant(participant.key, next)
                }}
                onClientChange={(clientId) => {
                  pickOtherClient(participant.key, clientId)
                }}
                onRemove={() => {
                  update((prev) => ({
                    ...prev,
                    participants: prev.participants.filter((p) => p.key !== participant.key),
                  }))
                  setErrors((prev) => ({ ...prev, form: undefined }))
                }}
              />
            ))}
            {!readOnly && (
              <div className="flex flex-col items-start gap-2">
                <Button
                  type="button"
                  variant="outline"
                  className="w-full justify-center gap-2 sm:w-auto"
                  onClick={addParticipant}
                >
                  <UserPlus aria-hidden="true" />
                  {t('editor.addParticipant')}
                </Button>
                {onPlanMultiple && (
                  <>
                    <Button
                      id={`${id}-plan-multiple`}
                      type="submit"
                      variant="outline"
                      disabled={proposing}
                      className="w-full sm:w-auto"
                    >
                      <CalendarPlus aria-hidden="true" />
                      {t('batch.start')}
                    </Button>
                    <p className="text-sm text-muted-foreground">{t('batch.startHint')}</p>
                  </>
                )}
              </div>
            )}

            {!editing && (
              <FormSection title={t('editor.sections.quick')}>
                <QuickChoices
                  start={start}
                  durationMinutes={values.durationMinutes}
                  busy={busy.slots}
                  onChange={setStart}
                />
              </FormSection>
            )}

            <FormSection title={t('editor.sections.schedule')}>
              <div className="flex">
                <Field
                  label={t('editor.fields.day')}
                  htmlFor={`${id}-day`}
                  error={errors.day}
                  errorId={`${id}-day-error`}
                  className="min-w-0 flex-1"
                >
                  <Input
                    id={`${id}-day`}
                    type="date"
                    value={values.day}
                    required
                    aria-invalid={!!errors.day}
                    aria-describedby={errors.day ? `${id}-day-error` : undefined}
                    onChange={(event) => {
                      update((prev) => ({ ...prev, day: event.target.value }))
                      setErrors((prev) => ({ ...prev, day: undefined }))
                    }}
                  />
                </Field>
                <Field
                  label={t('editor.fields.time')}
                  htmlFor={`${id}-time`}
                  error={errors.time}
                  errorId={`${id}-time-error`}
                  className="min-w-0 flex-1"
                >
                  <Input
                    id={`${id}-time`}
                    type="time"
                    step={300}
                    value={values.time}
                    required
                    aria-invalid={!!errors.time}
                    aria-describedby={errors.time ? `${id}-time-error` : undefined}
                    onChange={(event) => {
                      update((prev) => ({ ...prev, time: event.target.value }))
                      setErrors((prev) => ({ ...prev, time: undefined }))
                    }}
                  />
                </Field>
              </div>
              <Field label={t('editor.fields.duration')} htmlFor={`${id}-duration`}>
                <DurationStepper
                  id={`${id}-duration`}
                  value={values.durationMinutes}
                  min={SESSION_DURATION_MIN}
                  max={SESSION_DURATION_MAX}
                  step={SESSION_DURATION_STEP}
                  suffix={t('editor.hints.durationSuffix')}
                  decreaseLabel={t('editor.hints.durationDecrease')}
                  increaseLabel={t('editor.hints.durationIncrease')}
                  onChange={(durationMinutes) => {
                    update((prev) => ({ ...prev, durationMinutes }))
                  }}
                />
              </Field>
              <div className="flex min-h-12 items-baseline justify-between gap-4 px-4 py-3">
                <span className="text-[0.9375rem] text-muted-foreground">
                  {t('editor.fields.end')}
                </span>
                <span className="tabular text-[0.9375rem] font-medium" data-testid="session-end">
                  {end ? formatDateTime(end, locale) : '—'}
                </span>
              </div>
            </FormSection>

            <FormSection title={t('editor.sections.notes')}>
              <Field label={t('editor.fields.notes')} htmlFor={`${id}-notes`}>
                <Textarea
                  id={`${id}-notes`}
                  rows={3}
                  value={values.notes}
                  className="max-h-48 min-h-[4.5rem] resize-none"
                  onChange={(event) => {
                    update((prev) => ({ ...prev, notes: event.target.value }))
                  }}
                />
              </Field>
            </FormSection>
          </fieldset>

          <OverlapWarnings
            start={start}
            durationMinutes={values.durationMinutes}
            busy={busy.slots}
            excludingId={stored?.id ?? null}
            lookups={lookups}
            footer={readOnly ? undefined : t('editor.hints.conflictsFooter')}
          />
        </>
      )}
    </form>
  )
}
