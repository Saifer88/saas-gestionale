import { AlertTriangle, CalendarCheck, CalendarX } from 'lucide-react'
import { useId, useState, type ReactNode, type SyntheticEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useParams } from 'react-router'
import { isApiRequestError, NetworkError } from '@/api/http'
import type { CourseDetail, CourseOccurrences } from '@/api/types'
import { ResponsiveSheet } from '@/components/app/ResponsiveSheet'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Field, FormSection } from '@/features/clients/form'
import { useLocale } from '@/i18n'
import { cn } from '@/lib/cn'
import { formatLongDay, formatTime } from '@/lib/dates'
import { useIsDesktop } from '@/lib/useMediaQuery'
import { useSearchParamSheet } from '@/lib/useSearchParamSheet'
import {
  defaultGenerationRange,
  hasErrors,
  toGenerationDto,
  validateGeneration,
  type GenerationErrors,
  type GenerationValues,
} from './domain/draft'
import { courseTime, skipReasonLabel, weekdayLabel } from './domain/format'
import { GENERATE_PARAM, useCourse, useGenerateOccurrences } from './useCourses'

const FORM_ID = 'course-generate-form'

/**
 * "Genera lezioni" (`?genera=1` on `/corsi/:courseId`): `POST /api/courses/{id}/occurrences`
 * from today to 4 weeks later by default (≤ 26 weeks, checked before the request), then the
 * result: lessons created and dates skipped with their reason.
 */
export function GenerateOccurrencesSheet() {
  const { t } = useTranslation(['courses', 'common'])
  const isDesktop = useIsDesktop()
  const sheet = useSearchParamSheet(GENERATE_PARAM)
  const { courseId } = useParams()
  const detail = useCourse(sheet.isOpen ? courseId : undefined)
  const generate = useGenerateOccurrences()
  const [result, setResult] = useState<CourseOccurrences | null>(null)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [session, setSession] = useState(sheet.session)
  if (session !== sheet.session) {
    setSession(sheet.session)
    setResult(null)
    setSubmitError(null)
  }
  const [retained, setRetained] = useState<CourseDetail | undefined>(detail.data)
  if (detail.data && detail.data !== retained) setRetained(detail.data)
  const course = detail.data ?? retained

  const submit = async (values: GenerationValues) => {
    if (!course) return
    setSubmitError(null)
    try {
      setResult(await generate.mutateAsync({ id: course.id, draft: toGenerationDto(values) }))
    } catch (error) {
      setSubmitError(
        error instanceof NetworkError
          ? t('common:errors.network')
          : isApiRequestError(error) && error.isClientError
            ? error.message
            : t('common:errors.generic'),
      )
    }
  }

  let content: ReactNode
  if (detail.isError && !course) {
    content = (
      <p role="alert" className="flex items-start gap-2 text-[0.9375rem] text-destructive">
        <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        {t('editor.loadError')}
      </p>
    )
  } else if (!course) {
    content = (
      <div role="status" aria-live="polite">
        <span className="sr-only">{t('common:status.loading')}</span>
        <Skeleton className="h-40 w-full rounded-2xl" />
      </div>
    )
  } else if (result) {
    content = <GenerationResult result={result} />
  } else {
    content = (
      <GenerationForm
        key={sheet.session}
        course={course}
        submitError={submitError}
        onSubmit={(values) => void submit(values)}
      />
    )
  }

  return (
    <ResponsiveSheet
      open={sheet.isOpen}
      onOpenChange={(next) => {
        if (!next) sheet.close()
      }}
      title={t('generate.title')}
      description={t('generate.description')}
      cancelLabel={result ? t('common:actions.close') : undefined}
      action={
        result ? (
          <Button
            type="button"
            variant={isDesktop ? 'default' : 'ghost'}
            className={cn(!isDesktop && 'px-3 font-semibold text-link')}
            onClick={sheet.close}
          >
            {t('generate.done')}
          </Button>
        ) : (
          <Button
            type="submit"
            form={FORM_ID}
            disabled={generate.isPending || !course?.active}
            variant={isDesktop ? 'default' : 'ghost'}
            className={cn(!isDesktop && 'px-3 font-semibold text-link')}
          >
            {generate.isPending ? t('generate.submitting') : t('generate.submit')}
          </Button>
        )
      }
    >
      {content}
    </ResponsiveSheet>
  )
}

function GenerationForm({
  course,
  submitError,
  onSubmit,
}: {
  course: CourseDetail
  submitError: string | null
  onSubmit: (values: GenerationValues) => void
}) {
  const { t } = useTranslation('courses')
  const id = useId()
  const ids = { from: `${id}-from`, to: `${id}-to` }
  const [values, setValues] = useState(() => defaultGenerationRange())
  const [errors, setErrors] = useState<GenerationErrors>({})

  const handleSubmit = (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault()
    const next = validateGeneration(values)
    setErrors(next)
    if (hasErrors(next)) {
      document.getElementById(next.from ? ids.from : ids.to)?.focus()
      return
    }
    onSubmit(values)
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
            <p className="font-semibold">{t('generate.failedTitle')}</p>
            <p className="text-muted-foreground">{submitError}</p>
          </div>
        </div>
      )}
      <FormSection
        footer={t('generate.footer', {
          weekday: weekdayLabel(course.weekday).toLowerCase(),
          time: courseTime(course.startTime),
        })}
      >
        {(['from', 'to'] as const).map((field) => (
          <Field
            key={field}
            label={t(`generate.${field}`)}
            htmlFor={ids[field]}
            error={errors[field]}
            errorId={`${ids[field]}-error`}
          >
            <Input
              id={ids[field]}
              type="date"
              value={values[field]}
              min={field === 'to' ? values.from || undefined : undefined}
              required
              aria-invalid={!!errors[field]}
              aria-describedby={errors[field] ? `${ids[field]}-error` : undefined}
              onChange={(event) => {
                setValues({ ...values, [field]: event.target.value })
                setErrors({})
              }}
            />
          </Field>
        ))}
      </FormSection>
    </form>
  )
}

function GenerationResult({ result }: { result: CourseOccurrences }) {
  const { t } = useTranslation('courses')
  const locale = useLocale()
  const skipped = result.skipped.slice().sort((a, b) => a.startDate.localeCompare(b.startDate))
  return (
    <div className="space-y-6" data-testid="generation-result">
      <div
        role="status"
        className="flex items-center gap-3 rounded-2xl border bg-card px-4 py-3 shadow-card"
      >
        <CalendarCheck className="size-5 shrink-0 text-success" aria-hidden="true" />
        <p className="text-[0.9375rem] font-semibold">
          {t('generate.created', { count: result.created.length })}
        </p>
      </div>
      <section aria-labelledby="generation-skipped" className="space-y-2">
        <h3
          id="generation-skipped"
          className="px-1 text-[0.8125rem] font-semibold tracking-wide text-muted-foreground uppercase"
        >
          {t('generate.skippedTitle')}
        </h3>
        {skipped.length === 0 ? (
          <p className="px-1 text-[0.9375rem] text-muted-foreground">{t('generate.noSkipped')}</p>
        ) : (
          <ul className="divide-y rounded-2xl border bg-card shadow-card">
            {skipped.map((item) => (
              <li
                key={item.startDate}
                data-testid="skipped-occurrence"
                className="flex min-h-12 items-center gap-3 px-4 py-2.5"
              >
                <CalendarX className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                <span className="tabular min-w-0 flex-1 text-[0.9375rem]">
                  {formatLongDay(item.startDate, locale)} · {formatTime(item.startDate)}
                </span>
                <span
                  className={cn(
                    'shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold',
                    item.reason === 'ALREADY_EXISTS'
                      ? 'bg-muted text-muted-foreground'
                      : 'text-warning ring-1 ring-warning/50 ring-inset',
                  )}
                >
                  {skipReasonLabel(item.reason)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
