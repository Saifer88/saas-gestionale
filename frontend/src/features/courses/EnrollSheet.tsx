import { AlertTriangle } from 'lucide-react'
import { useId, useMemo, useState, type ReactNode, type SyntheticEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useParams } from 'react-router'
import { toast } from 'sonner'
import { isApiRequestError, NetworkError } from '@/api/http'
import type { ClientSummary, CourseDetail, LessonPackage, Uuid } from '@/api/types'
import { ClientCombobox } from '@/components/app/ClientCombobox'
import { ResponsiveSheet } from '@/components/app/ResponsiveSheet'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Field, FormSection, NativeSelect } from '@/features/clients/form'
import { packageLabel } from '@/features/packages/domain/status'
import { useAmountFormatter } from '@/privacy/usePrivacy'
import { cn } from '@/lib/cn'
import { useIsDesktop } from '@/lib/useMediaQuery'
import { useSearchParamSheet } from '@/lib/useSearchParamSheet'
import { eligibleClients, enrollmentPackages } from './domain/enrollment'
import { ENROLL_PARAM, useCourse, useCourseLookups, useEnrollClient } from './useCourses'

const FORM_ID = 'course-enroll-form'
const NO_CLIENTS: ClientSummary[] = []
const NO_PACKAGES: LessonPackage[] = []

interface SubmitError {
  title: string
  message: string
}

/**
 * "Iscrivi cliente" (`?iscrizione=new` on `/corsi/:courseId`): only active clients with a
 * package of the course service valid today are offered; their TIME package is preselected
 * (Swift `CourseEditor` participant row).
 */
export function EnrollSheet() {
  const { t } = useTranslation(['courses', 'common'])
  const isDesktop = useIsDesktop()
  const sheet = useSearchParamSheet(ENROLL_PARAM)
  const { courseId } = useParams()
  const detail = useCourse(sheet.isOpen ? courseId : undefined)
  const lookups = useCourseLookups()
  const enroll = useEnrollClient()
  const [submitError, setSubmitError] = useState<SubmitError | null>(null)
  const [dirty, setDirty] = useState(false)
  const [session, setSession] = useState(sheet.session)
  if (session !== sheet.session) {
    setSession(sheet.session)
    setSubmitError(null)
    setDirty(false)
  }
  const [retained, setRetained] = useState<CourseDetail | undefined>(detail.data)
  if (detail.data && detail.data !== retained) setRetained(detail.data)
  const course = detail.data ?? retained
  const failed =
    detail.isError ||
    lookups.clients.isError ||
    lookups.packages.isError ||
    lookups.services.isError
  const ready =
    !!course &&
    lookups.clients.isSuccess &&
    lookups.packages.isSuccess &&
    lookups.services.isSuccess

  const submit = async (clientId: Uuid, packageId: Uuid) => {
    if (!course) return
    setSubmitError(null)
    try {
      await enroll.mutateAsync({ id: course.id, draft: { clientId, packageId } })
      setDirty(false)
      toast.success(t('enroll.done', { name: lookups.clientName(clientId) }))
      sheet.close()
    } catch (error) {
      setSubmitError({
        title: t('enroll.failedTitle'),
        message:
          error instanceof NetworkError
            ? t('common:errors.network')
            : isApiRequestError(error) && error.isClientError
              ? error.message
              : t('common:errors.generic'),
      })
    }
  }

  let content: ReactNode
  if (failed) {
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
        <Skeleton className="h-48 w-full rounded-2xl" />
      </div>
    )
  } else {
    content = (
      <EnrollForm
        key={sheet.session}
        course={course}
        serviceName={lookups.serviceName(course.serviceId)}
        submitError={submitError}
        onDirtyChange={setDirty}
        onSubmit={(clientId, packageId) => void submit(clientId, packageId)}
      />
    )
  }

  return (
    <ResponsiveSheet
      open={sheet.isOpen}
      onOpenChange={(next) => {
        if (!next) sheet.close()
      }}
      title={t('enroll.title')}
      description={t('enroll.description')}
      dirty={dirty}
      action={
        <Button
          type="submit"
          form={FORM_ID}
          disabled={enroll.isPending || !ready}
          variant={isDesktop ? 'default' : 'ghost'}
          className={cn(!isDesktop && 'px-3 font-semibold text-link')}
        >
          {enroll.isPending ? t('enroll.submitting') : t('enroll.submit')}
        </Button>
      }
    >
      {content}
    </ResponsiveSheet>
  )
}

interface EnrollFormProps {
  course: CourseDetail
  serviceName: string
  submitError: SubmitError | null
  onDirtyChange: (dirty: boolean) => void
  onSubmit: (clientId: Uuid, packageId: Uuid) => void
}

function EnrollForm({
  course,
  serviceName,
  submitError,
  onDirtyChange,
  onSubmit,
}: EnrollFormProps) {
  const { t } = useTranslation('courses')
  const formatAmount = useAmountFormatter()
  const id = useId()
  const ids = { client: `${id}-client`, package: `${id}-package` }
  const lookups = useCourseLookups()
  const [now] = useState(() => new Date())
  const [clientId, setClientId] = useState<Uuid | null>(null)
  const [packageId, setPackageId] = useState<Uuid | null>(null)
  const [errors, setErrors] = useState<{ client?: string; package?: string }>({})

  const allClients = lookups.clients.data ?? NO_CLIENTS
  const allPackages = lookups.packages.data ?? NO_PACKAGES
  const eligible = useMemo(
    () =>
      eligibleClients({
        clients: allClients,
        packages: allPackages,
        serviceId: course.serviceId,
        enrolledClientIds: course.participants.map((p) => p.clientId),
        now,
      }),
    [allClients, allPackages, course, now],
  )
  // The combobox lists every active client minus `exclude`: hide the ineligible ones.
  const excluded = useMemo(() => {
    const allowed = new Set(eligible.map((client) => client.id))
    return allClients.filter((client) => !allowed.has(client.id)).map((client) => client.id)
  }, [allClients, eligible])
  const options = enrollmentPackages(allPackages, clientId, course.serviceId, now)

  const handleSubmit = (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault()
    const next = {
      client: clientId ? undefined : t('enroll.errors.client'),
      package: clientId && !packageId ? t('enroll.errors.package') : undefined,
    }
    setErrors(next)
    if (next.client) {
      document.getElementById(ids.client)?.focus()
      return
    }
    if (next.package || !clientId || !packageId) {
      document.getElementById(ids.package)?.focus()
      return
    }
    onSubmit(clientId, packageId)
  }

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
      <FormSection footer={t('enroll.footer', { service: serviceName })}>
        <Field
          label={t('enroll.client')}
          htmlFor={ids.client}
          error={errors.client}
          errorId={`${ids.client}-error`}
          hint={
            eligible.length === 0 ? (
              <span className="text-warning" data-testid="enroll-no-eligible">
                {t('enroll.noEligible', { service: serviceName })}
              </span>
            ) : undefined
          }
        >
          <ClientCombobox
            id={ids.client}
            value={clientId}
            exclude={excluded}
            disabled={eligible.length === 0}
            invalid={!!errors.client}
            aria-describedby={errors.client ? `${ids.client}-error` : undefined}
            onChange={(next) => {
              setClientId(next)
              // TIME first (Swift preselects the client's active TIME package).
              setPackageId(
                enrollmentPackages(allPackages, next, course.serviceId, now)[0]?.id ?? null,
              )
              setErrors({})
              onDirtyChange(true)
            }}
          />
        </Field>
        {clientId && (
          <Field
            label={t('enroll.package')}
            htmlFor={ids.package}
            error={errors.package}
            errorId={`${ids.package}-error`}
          >
            <NativeSelect
              id={ids.package}
              value={packageId ?? ''}
              aria-invalid={!!errors.package}
              aria-describedby={errors.package ? `${ids.package}-error` : undefined}
              onChange={(event) => {
                setPackageId(event.target.value || null)
                setErrors((prev) => ({ ...prev, package: undefined }))
              }}
            >
              {options.map((pkg) => (
                <option key={pkg.id} value={pkg.id}>
                  {packageLabel(pkg, formatAmount)}
                </option>
              ))}
            </NativeSelect>
          </Field>
        )}
      </FormSection>
    </form>
  )
}
