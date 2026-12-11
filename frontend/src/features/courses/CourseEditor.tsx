import { AlertTriangle } from 'lucide-react'
import { useEffect, useId, useMemo, useState, type ReactNode, type SyntheticEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate, useParams } from 'react-router'
import { toast } from 'sonner'
import { isApiRequestError, NetworkError } from '@/api/http'
import type { CourseDetail, TrainingService } from '@/api/types'
import { DurationStepper } from '@/components/app/DurationStepper'
import { ResponsiveSheet } from '@/components/app/ResponsiveSheet'
import { SegmentedControl } from '@/components/app/SegmentedControl'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { Field, FormSection, FormSelect } from '@/features/clients/form'
import { byServiceName } from '@/features/services/domain/search'
import { useServices } from '@/features/services/useServices'
import { cn } from '@/lib/cn'
import { useIsDesktop } from '@/lib/useMediaQuery'
import { useSearchParamSheet } from '@/lib/useSearchParamSheet'
import {
  courseToValues,
  DURATION_STEP,
  hasErrors,
  initialCourseValues,
  MAX_CAPACITY,
  MAX_DURATION,
  MIN_CAPACITY,
  MIN_DURATION,
  sameValues,
  toCourseDraftDto,
  validateCourse,
  type CourseErrors,
  type CourseField,
  type CourseFormValues,
} from './domain/draft'
import { isWeekday, weekdayLabel, weekdayNarrow, WEEKDAYS } from './domain/format'
import { COURSE_PARAM, useCourse, useCreateCourse, useUpdateCourse } from './useCourses'

const FORM_ID = 'course-editor-form'

interface SubmitError {
  title: string
  message: string
}

/**
 * Course editor sheet (Swift `CourseEditor`): `?corso=new` creates a course and opens its
 * detail, `?corso=edit` on `/corsi/:courseId` edits it. Enrollments live in the detail.
 */
export function CourseEditor() {
  const { t } = useTranslation(['courses', 'common'])
  const isDesktop = useIsDesktop()
  const sheet = useSearchParamSheet(COURSE_PARAM)
  const navigate = useNavigate()
  const { courseId } = useParams()
  const mode = sheet.current === 'edit' ? 'edit' : 'new'
  const detail = useCourse(mode === 'edit' && sheet.isOpen ? courseId : undefined)
  const services = useServices()
  const create = useCreateCourse()
  const update = useUpdateCourse()
  const [dirty, setDirty] = useState(false)
  const [submitError, setSubmitError] = useState<SubmitError | null>(null)
  const [session, setSession] = useState(sheet.session)
  if (session !== sheet.session) {
    setSession(sheet.session)
    setDirty(false)
    setSubmitError(null)
  }
  // Keeps the course while the sheet animates out.
  const [retained, setRetained] = useState<CourseDetail | undefined>(detail.data)
  if (detail.data && detail.data !== retained) setRetained(detail.data)
  const existing = mode === 'edit' ? (detail.data ?? retained) : undefined
  const unavailable = mode === 'edit' && !existing && (!courseId || detail.isError)
  const ready = services.isSuccess && (mode === 'new' || !!existing)
  const pending = create.isPending || update.isPending

  const describe = (error: unknown): string => {
    if (error instanceof NetworkError) return t('common:errors.network')
    if (isApiRequestError(error) && error.isClientError) return error.message
    return t('common:errors.generic')
  }

  const submit = async (values: CourseFormValues) => {
    setSubmitError(null)
    const draft = toCourseDraftDto(values)
    try {
      if (existing) {
        await update.mutateAsync({ id: existing.id, draft })
        setDirty(false)
        sheet.close()
      } else {
        const course = await create.mutateAsync(draft)
        setDirty(false)
        toast.success(t('editor.created'))
        // Replaces the `?corso=new` entry: back from the new detail returns to the list.
        void navigate(`/corsi/${encodeURIComponent(course.id)}`, { replace: true })
      }
    } catch (error) {
      setSubmitError({ title: t('editor.saveFailedTitle'), message: describe(error) })
    }
  }

  let content: ReactNode
  if (unavailable || services.isError) {
    content = (
      <p role="alert" className="flex items-start gap-2 text-[0.9375rem] text-destructive">
        <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        {unavailable && isApiRequestError(detail.error) && detail.error.status === 404
          ? t('editor.unavailable')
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
    content = (
      <CourseEditorForm
        key={`${sheet.current}-${String(sheet.session)}`}
        initial={existing ? courseToValues(existing) : initialCourseValues()}
        enrolled={existing?.participants.length ?? 0}
        services={services.data}
        submitError={submitError}
        onDirtyChange={setDirty}
        onSubmit={(values) => void submit(values)}
      />
    )
  }

  return (
    <ResponsiveSheet
      reveal={mode !== 'edit'}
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
          disabled={pending || !ready || unavailable}
          variant={isDesktop ? 'default' : 'ghost'}
          className={cn(!isDesktop && 'px-3 font-semibold text-link')}
        >
          {pending ? t('common:actions.saving') : t('common:actions.save')}
        </Button>
      }
    >
      {content}
    </ResponsiveSheet>
  )
}

interface CourseEditorFormProps {
  initial: CourseFormValues
  /** Active enrollments: capacity minimum, service locked when > 0. */
  enrolled: number
  services: TrainingService[]
  submitError: SubmitError | null
  onDirtyChange: (dirty: boolean) => void
  onSubmit: (values: CourseFormValues) => void
}

const FIELD_ORDER: CourseField[] = ['name', 'startTime', 'serviceId', 'maxCapacity']

function CourseEditorForm({
  initial,
  enrolled,
  services,
  submitError,
  onDirtyChange,
  onSubmit,
}: CourseEditorFormProps) {
  const { t } = useTranslation(['courses', 'common'])
  const id = useId()
  const ids = {
    name: `${id}-name`,
    weekday: `${id}-weekday`,
    startTime: `${id}-time`,
    duration: `${id}-duration`,
    serviceId: `${id}-service`,
    maxCapacity: `${id}-capacity`,
    location: `${id}-location`,
    notes: `${id}-notes`,
  }
  const errorId = (field: CourseField) => `${ids[field]}-error`
  const [values, setValues] = useState(initial)
  const [errors, setErrors] = useState<CourseErrors>({})
  const dirty = !sameValues(initial, values)
  useEffect(() => {
    onDirtyChange(dirty)
  }, [dirty, onDirtyChange])

  const serviceLocked = enrolled > 0
  // Active services, plus the current one when archived (kept on edit).
  const options = useMemo(
    () =>
      services
        .filter(
          (service) =>
            (!service.archived && !service.importedPackagesOnly) ||
            service.id === initial.serviceId,
        )
        .sort(byServiceName),
    [services, initial.serviceId],
  )
  const hasActive = services.some((service) => !service.archived && !service.importedPackagesOnly)

  const change = (next: CourseFormValues, touched?: CourseField) => {
    setValues(next)
    if (touched) setErrors((prev) => ({ ...prev, [touched]: undefined }))
  }
  const handleSubmit = (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault()
    const next = validateCourse(values, { enrolled })
    setErrors(next)
    if (hasErrors(next)) {
      const first = FIELD_ORDER.find((field) => next[field])
      if (first) document.getElementById(ids[first])?.focus()
      return
    }
    onSubmit(values)
  }
  const describedBy = (field: CourseField, hint?: string) => (errors[field] ? errorId(field) : hint)

  const weekdayOptions = WEEKDAYS.map((weekday) => ({
    value: String(weekday),
    label: weekdayNarrow(weekday),
    ariaLabel: weekdayLabel(weekday),
  }))
  const serviceHintId = `${ids.serviceId}-hint`
  const capacityHintId = `${ids.maxCapacity}-hint`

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
      <FormSection title={t('editor.sections.course')}>
        <Field
          label={t('editor.fields.name')}
          htmlFor={ids.name}
          error={errors.name}
          errorId={errorId('name')}
        >
          <Input
            id={ids.name}
            value={values.name}
            autoComplete="off"
            placeholder={t('editor.fields.namePlaceholder')}
            aria-invalid={!!errors.name}
            aria-describedby={describedBy('name')}
            onChange={(event) => {
              change({ ...values, name: event.target.value }, 'name')
            }}
          />
        </Field>
        <Field label={t('editor.fields.location')} htmlFor={ids.location}>
          <Input
            id={ids.location}
            value={values.location}
            autoComplete="off"
            placeholder={t('editor.fields.locationPlaceholder')}
            onChange={(event) => {
              change({ ...values, location: event.target.value })
            }}
          />
        </Field>
      </FormSection>

      <FormSection title={t('editor.sections.schedule')} footer={t('editor.hints.schedule')}>
        <div className="space-y-2 px-4 py-3">
          <p id={ids.weekday} className="text-sm leading-snug font-medium">
            {t('editor.fields.weekday')}
            <span className="font-normal text-muted-foreground">
              {' · '}
              {weekdayLabel(values.weekday)}
            </span>
          </p>
          <SegmentedControl
            value={String(values.weekday)}
            onValueChange={(next) => {
              const weekday = Number(next)
              if (isWeekday(weekday)) change({ ...values, weekday })
            }}
            options={weekdayOptions}
            aria-labelledby={ids.weekday}
            className="[&_button]:px-0"
          />
        </div>
        <Field
          label={t('editor.fields.startTime')}
          htmlFor={ids.startTime}
          error={errors.startTime}
          errorId={errorId('startTime')}
        >
          <Input
            id={ids.startTime}
            type="time"
            step={300}
            value={values.startTime}
            required
            className="tabular"
            aria-invalid={!!errors.startTime}
            aria-describedby={describedBy('startTime')}
            onChange={(event) => {
              change({ ...values, startTime: event.target.value }, 'startTime')
            }}
          />
        </Field>
        <Field label={t('editor.fields.duration')} htmlFor={ids.duration}>
          <DurationStepper
            id={ids.duration}
            value={values.durationMinutes}
            min={MIN_DURATION}
            max={MAX_DURATION}
            step={DURATION_STEP}
            suffix={t('editor.durationStepper.suffix')}
            decreaseLabel={t('editor.durationStepper.decrease')}
            increaseLabel={t('editor.durationStepper.increase')}
            onChange={(durationMinutes) => {
              change({ ...values, durationMinutes })
            }}
          />
        </Field>
      </FormSection>

      <FormSection title={t('editor.sections.service')}>
        <Field
          label={t('editor.fields.service')}
          htmlFor={ids.serviceId}
          error={errors.serviceId}
          errorId={errorId('serviceId')}
          hint={
            !hasActive && !initial.serviceId ? (
              <span className="text-warning">{t('editor.hints.noActiveServices')}</span>
            ) : (
              <span id={serviceHintId}>
                {serviceLocked ? t('editor.hints.serviceLocked') : t('editor.hints.service')}
              </span>
            )
          }
        >
          <FormSelect
            id={ids.serviceId}
            value={values.serviceId ?? ''}
            disabled={serviceLocked}
            aria-invalid={!!errors.serviceId}
            aria-describedby={describedBy('serviceId', serviceHintId)}
            onChange={(event) => {
              change({ ...values, serviceId: event.target.value || null }, 'serviceId')
            }}
          >
            <option value="" disabled>
              {t('editor.fields.servicePlaceholder')}
            </option>
            {options.map((service) => (
              <option key={service.id} value={service.id}>
                {service.archived ? t('archivedService', { name: service.name }) : service.name}
              </option>
            ))}
          </FormSelect>
        </Field>
        <Field
          label={t('editor.fields.capacity')}
          htmlFor={ids.maxCapacity}
          error={errors.maxCapacity}
          errorId={errorId('maxCapacity')}
          hint={
            enrolled > 0 ? (
              <span id={capacityHintId}>
                {t('editor.hints.capacityMinimum', { count: enrolled })}
              </span>
            ) : undefined
          }
        >
          <DurationStepper
            id={ids.maxCapacity}
            value={values.maxCapacity}
            min={Math.max(MIN_CAPACITY, enrolled)}
            max={MAX_CAPACITY}
            step={1}
            suffix={t('editor.capacityStepper.suffix')}
            decreaseLabel={t('editor.capacityStepper.decrease')}
            increaseLabel={t('editor.capacityStepper.increase')}
            invalid={!!errors.maxCapacity}
            describedBy={describedBy('maxCapacity', enrolled > 0 ? capacityHintId : undefined)}
            onChange={(maxCapacity) => {
              change({ ...values, maxCapacity }, 'maxCapacity')
            }}
          />
        </Field>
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
    </form>
  )
}
