import { addMinutes } from 'date-fns'
import {
  AlertTriangle,
  CalendarPlus,
  CalendarRange,
  ChevronLeft,
  ChevronRight,
  Dumbbell,
  Power,
  RotateCcw,
  SearchX,
  UserPlus,
  Users,
} from 'lucide-react'
import i18n from 'i18next'
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { toast } from 'sonner'
import { isApiRequestError, NetworkError } from '@/api/http'
import type { CourseDetail, CourseParticipant, SessionDetail } from '@/api/types'
import { ConfirmDialog } from '@/components/app/ConfirmDialog'
import { EmptyState } from '@/components/app/EmptyState'
import { PageHeader } from '@/components/app/PageHeader'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { sessionStatusLabel } from '@/features/agenda/domain/status'
import { SectionCard } from '@/features/clients/ClientSections'
import { packageLabel } from '@/features/packages/domain/status'
import { useAmountFormatter } from '@/privacy/usePrivacy'
import { useLocale } from '@/i18n'
import { formatLongDay, formatTime, parseLocalDateTime, todayLocalDate } from '@/lib/dates'
import { useIsDesktop } from '@/lib/useMediaQuery'
import { useSearchParamSheet } from '@/lib/useSearchParamSheet'
import { EnrolledCount, InactiveBadge } from './CoursesListPane'
import { enrollmentWarning } from './domain/enrollment'
import { courseSchedule, courseTime, weekdayLabel } from './domain/format'
import {
  COURSE_PARAM,
  ENROLL_PARAM,
  GENERATE_PARAM,
  useCourse,
  useCourseFilterSearch,
  useCourseLookups,
  useCourseSessions,
  useDeactivateCourse,
  useRestoreCourse,
  useUnenrollClient,
} from './useCourses'

interface ListState {
  fromList?: boolean
}

/** Mobile "back to Corsi": pops when we came from the list, otherwise goes up to it. */
function BackToList() {
  const { t } = useTranslation('courses')
  const navigate = useNavigate()
  const location = useLocation()
  const filterSearch = useCourseFilterSearch()
  return (
    <Button
      variant="ghost"
      className="-ml-1 gap-0.5 px-2 text-link"
      onClick={() => {
        if ((location.state as ListState | null)?.fromList) void navigate(-1)
        else void navigate(`/corsi${filterSearch}`, { replace: true })
      }}
    >
      <ChevronLeft className="size-6" aria-hidden="true" />
      {t('backToList')}
    </Button>
  )
}

function DetailSkeleton() {
  const { t } = useTranslation('common')
  return (
    <div role="status" aria-live="polite" className="mx-auto max-w-[1200px] px-4 pt-4 lg:px-8">
      <span className="sr-only">{t('status.loading')}</span>
      <div aria-hidden="true" className="space-y-2.5">
        <Skeleton className="h-7 w-2/3 rounded-full" />
        <Skeleton className="h-4 w-1/3 rounded-full" />
      </div>
      <div aria-hidden="true" className="mt-8 grid gap-4 lg:grid-cols-2">
        {[0, 1, 2].map((index) => (
          <Skeleton key={index} className="h-48 rounded-2xl" />
        ))}
      </div>
    </div>
  )
}

/** `/corsi/:courseId`: the course template, its enrollments and its next lessons. */
export function CourseDetailPage() {
  const { t } = useTranslation(['courses', 'common'])
  const { courseId } = useParams()
  const isDesktop = useIsDesktop()
  const detail = useCourse(courseId)
  const back = isDesktop ? undefined : <BackToList />

  if (detail.isPending) {
    return (
      <>
        <PageHeader title={t('title')} leading={back} />
        <DetailSkeleton />
      </>
    )
  }
  if (detail.isError) {
    const notFound = isApiRequestError(detail.error) && detail.error.status === 404
    return (
      <>
        <PageHeader title={t('title')} leading={back} />
        <EmptyState
          icon={notFound ? SearchX : AlertTriangle}
          title={notFound ? t('common:errors.unavailable') : t('detail.loadError')}
          description={
            notFound
              ? t('detail.notFoundBody')
              : detail.error instanceof NetworkError
                ? t('common:errors.network')
                : t('common:errors.generic')
          }
          action={
            notFound ? undefined : (
              <Button variant="outline" onClick={() => void detail.refetch()}>
                {t('common:actions.retry')}
              </Button>
            )
          }
        />
      </>
    )
  }
  return <CourseDetailContent course={detail.data} back={back} />
}

function InfoRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-h-10 items-baseline justify-between gap-4 py-2">
      <dt className="shrink-0 text-[0.9375rem] text-muted-foreground">{label}</dt>
      <dd className="tabular min-w-0 text-right text-[0.9375rem] break-words">{children}</dd>
    </div>
  )
}

function describe(error: unknown): string {
  if (error instanceof NetworkError) return i18n.t('common:errors.network')
  if (isApiRequestError(error) && error.isClientError) return error.message
  return i18n.t('common:errors.generic')
}

function ParticipantRow({
  participant,
  onRemove,
  removing,
}: {
  participant: CourseParticipant
  onRemove: () => void
  removing: boolean
}) {
  const { t } = useTranslation('courses')
  const formatAmount = useAmountFormatter()
  const lookups = useCourseLookups()
  const [now] = useState(() => new Date())
  const name = lookups.clientName(participant.clientId)
  const pkg = lookups.pkg(participant.packageId)
  const warning = lookups.packages.isSuccess ? enrollmentWarning(pkg, now) : null
  return (
    <li className="flex items-center gap-3 py-2.5" data-testid="course-participant">
      <div className="min-w-0 flex-1 space-y-0.5">
        <Link
          to={`/clienti/${encodeURIComponent(participant.clientId)}`}
          className="block truncate text-[0.9375rem] font-medium text-link underline-offset-4 outline-none hover:underline focus-visible:underline"
        >
          {name}
        </Link>
        {pkg ? (
          <Link
            to={`/pacchetti/${encodeURIComponent(pkg.id)}`}
            className="tabular block truncate text-sm text-muted-foreground underline-offset-4 outline-none hover:underline focus-visible:underline"
          >
            {packageLabel(pkg, formatAmount)}
          </Link>
        ) : (
          lookups.packages.isSuccess && (
            <p className="text-sm text-muted-foreground">{t('detail.noPackage')}</p>
          )
        )}
        {warning && (
          <p className="flex items-start gap-1.5 text-sm font-medium text-warning">
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            {t(`detail.warnings.${warning}`)}
          </p>
        )}
      </div>
      <Button
        type="button"
        variant="ghost"
        className="shrink-0 px-3 text-destructive hover:bg-destructive/5 hover:text-destructive"
        aria-label={t('detail.removeLabel', { name })}
        disabled={removing}
        onClick={onRemove}
      >
        {t('detail.remove')}
      </Button>
    </li>
  )
}

function LessonRow({ session }: { session: SessionDetail }) {
  const { t } = useTranslation('courses')
  const locale = useLocale()
  const start = parseLocalDateTime(session.startDate)
  const end = start ? addMinutes(start, session.durationMinutes) : null
  const day = session.startDate.slice(0, 10)
  const to = `/agenda?${new URLSearchParams({ vista: 'giorno', data: day, sessione: session.id }).toString()}`
  return (
    <li>
      <Link
        to={to}
        data-testid="course-lesson"
        className="-mx-2 flex min-h-14 items-center gap-3 rounded-xl px-2 py-2 outline-none transition-colors duration-150 hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring active:bg-accent"
      >
        <div className="min-w-0 flex-1">
          <p className="tabular text-[0.9375rem] font-medium">
            {formatLongDay(session.startDate, locale)}
            {start && end && (
              <span className="font-normal text-muted-foreground">
                {' · '}
                {formatTime(start)}–{formatTime(end)}
              </span>
            )}
          </p>
          <p className="truncate text-sm text-muted-foreground">
            {t('detail.participantsCount', { count: session.participants.length })} ·{' '}
            {sessionStatusLabel(session.status)}
          </p>
        </div>
        <ChevronRight className="size-4 shrink-0 text-muted-foreground/70" aria-hidden="true" />
      </Link>
    </li>
  )
}

function CourseDetailContent({ course, back }: { course: CourseDetail; back: ReactNode }) {
  const { t } = useTranslation(['courses', 'common'])
  const lookups = useCourseLookups()
  const editor = useSearchParamSheet(COURSE_PARAM)
  const enroll = useSearchParamSheet(ENROLL_PARAM)
  const generate = useSearchParamSheet(GENERATE_PARAM)
  const [today] = useState(() => todayLocalDate())
  const sessions = useCourseSessions(course.id, today)
  const unenroll = useUnenrollClient()
  const deactivate = useDeactivateCourse()
  const restore = useRestoreCourse()
  const [removing, setRemoving] = useState<CourseParticipant | null>(null)
  const [confirmActive, setConfirmActive] = useState(false)

  const enrolled = course.participants.length
  const full = enrolled >= course.maxCapacity
  const enrollBlocked = !course.active
    ? t('detail.inactiveNotice')
    : !course.serviceId
      ? t('detail.enrollNoService')
      : full
        ? t('detail.enrollFull')
        : null
  const participants = course.participants
    .slice()
    .sort((a, b) =>
      lookups.clientName(a.clientId).localeCompare(lookups.clientName(b.clientId), 'it'),
    )
  const upcoming = (sessions.data ?? [])
    .filter((session) => session.status !== 'CANCELLED')
    .sort((a, b) => a.startDate.localeCompare(b.startDate))

  const remove = async (participant: CourseParticipant) => {
    const name = lookups.clientName(participant.clientId)
    try {
      await unenroll.mutateAsync({ id: course.id, participantId: participant.id })
      toast.success(t('detail.removed', { name }))
    } catch (error) {
      toast.error(t('detail.actionFailed'), { description: describe(error) })
    }
  }
  const toggleActive = async () => {
    try {
      if (course.active) {
        await deactivate.mutateAsync(course.id)
        toast.success(t('detail.deactivated'))
      } else {
        await restore.mutateAsync(course.id)
        toast.success(t('detail.restored'))
      }
    } catch (error) {
      toast.error(t('detail.actionFailed'), { description: describe(error) })
    }
  }

  let lessons: ReactNode
  if (sessions.isPending) {
    lessons = (
      <div role="status" aria-live="polite" className="space-y-2">
        <span className="sr-only">{t('common:status.loading')}</span>
        <Skeleton className="h-12 rounded-xl" />
        <Skeleton className="h-12 rounded-xl" />
      </div>
    )
  } else if (sessions.isError) {
    lessons = (
      <p role="alert" className="text-[0.9375rem] text-destructive">
        {t('detail.upcomingError')}
      </p>
    )
  } else if (upcoming.length === 0) {
    lessons = (
      <p className="py-1 text-[0.9375rem] text-muted-foreground">{t('detail.upcomingEmpty')}</p>
    )
  } else {
    lessons = (
      <ul className="divide-y" data-testid="course-lessons">
        {upcoming.map((session) => (
          <LessonRow key={session.id} session={session} />
        ))}
      </ul>
    )
  }

  const activePending = deactivate.isPending || restore.isPending
  const confirmTexts = course.active ? 'detail.deactivateConfirm' : 'detail.restoreConfirm'

  return (
    <article aria-labelledby="course-title">
      <PageHeader
        title={course.name}
        titleId="course-title"
        leading={back}
        subtitle={
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="tabular">{courseSchedule(course)}</span>
            {!course.active && <InactiveBadge />}
          </span>
        }
        actions={
          <Button
            variant="ghost"
            className="px-3 font-semibold text-link"
            onClick={() => {
              editor.open('edit')
            }}
          >
            {t('common:actions.edit')}
          </Button>
        }
      />
      <div className="@container mx-auto max-w-[1200px] px-4 pb-6 lg:px-8">
        <div className="grid gap-4 @min-[720px]:grid-cols-2">
          <div className="flex flex-col gap-4">
            <SectionCard
              title={t('detail.sections.course')}
              icon={Dumbbell}
              tone="text-link"
              testId="course-summary"
            >
              <dl className="divide-y">
                <InfoRow label={t('detail.rows.weekday')}>{weekdayLabel(course.weekday)}</InfoRow>
                <InfoRow label={t('detail.rows.time')}>{courseTime(course.startTime)}</InfoRow>
                <InfoRow label={t('detail.rows.duration')}>
                  {t('detail.minutes', { count: course.durationMinutes })}
                </InfoRow>
                <InfoRow label={t('detail.rows.capacity')}>
                  {t('detail.capacityValue', { count: enrolled, capacity: course.maxCapacity })}
                </InfoRow>
                <InfoRow label={t('detail.rows.location')}>
                  {course.location || (
                    <span className="text-muted-foreground">{t('detail.noLocation')}</span>
                  )}
                </InfoRow>
                <InfoRow label={t('detail.rows.service')}>
                  {lookups.serviceName(course.serviceId)}
                </InfoRow>
              </dl>
              {course.notes && (
                <div className="mt-2 border-t pt-3">
                  <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                    {t('detail.rows.notes')}
                  </p>
                  <p className="mt-1 text-[0.9375rem] leading-relaxed break-words whitespace-pre-line">
                    {course.notes}
                  </p>
                </div>
              )}
            </SectionCard>
            <section className="space-y-2">
              <Button
                type="button"
                variant="outline"
                className={
                  course.active
                    ? 'w-full border-destructive/40 text-destructive hover:bg-destructive/5 hover:text-destructive sm:w-auto'
                    : 'w-full sm:w-auto'
                }
                disabled={activePending}
                aria-describedby="course-active-footer"
                onClick={() => {
                  setConfirmActive(true)
                }}
              >
                {course.active ? <Power aria-hidden="true" /> : <RotateCcw aria-hidden="true" />}
                {course.active ? t('detail.deactivate') : t('detail.restore')}
              </Button>
              <p
                id="course-active-footer"
                className="px-1 text-sm leading-snug text-muted-foreground"
              >
                {course.active ? t('detail.deactivateFooter') : t('detail.restoreFooter')}
              </p>
            </section>
          </div>
          <div className="flex flex-col gap-4">
            <SectionCard
              title={t('detail.sections.participants')}
              icon={Users}
              tone="text-success"
              testId="course-participants"
            >
              <div className="mb-1 flex items-center justify-between gap-3">
                <EnrolledCount count={enrolled} capacity={course.maxCapacity} />
              </div>
              {participants.length === 0 ? (
                <p className="py-1 text-[0.9375rem] text-muted-foreground">
                  {t('detail.participantsEmpty')}
                </p>
              ) : (
                <ul className="divide-y">
                  {participants.map((participant) => (
                    <ParticipantRow
                      key={participant.id}
                      participant={participant}
                      removing={unenroll.isPending}
                      onRemove={() => {
                        setRemoving(participant)
                      }}
                    />
                  ))}
                </ul>
              )}
              <div className="mt-3 space-y-2 border-t pt-3">
                <Button
                  type="button"
                  variant="outline"
                  className="w-full sm:w-auto"
                  disabled={!!enrollBlocked}
                  aria-describedby={enrollBlocked ? 'course-enroll-hint' : undefined}
                  onClick={() => {
                    enroll.open('new')
                  }}
                >
                  <UserPlus aria-hidden="true" />
                  {t('detail.enroll')}
                </Button>
                <p
                  id="course-enroll-hint"
                  className={
                    enrollBlocked
                      ? 'text-sm font-medium text-warning'
                      : 'text-sm text-muted-foreground'
                  }
                >
                  {enrollBlocked ?? t('detail.participantsFooter')}
                </p>
              </div>
            </SectionCard>
            <SectionCard
              title={t('detail.sections.upcoming')}
              icon={CalendarRange}
              tone="text-warning"
              testId="course-upcoming"
            >
              {lessons}
              <div className="mt-3 space-y-2 border-t pt-3">
                <Button
                  type="button"
                  variant="outline"
                  className="w-full sm:w-auto"
                  disabled={!course.active}
                  onClick={() => {
                    generate.open('1')
                  }}
                >
                  <CalendarPlus aria-hidden="true" />
                  {t('detail.generate')}
                </Button>
                <p className="text-sm text-muted-foreground">{t('detail.upcomingFooter')}</p>
              </div>
            </SectionCard>
          </div>
        </div>
      </div>
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => {
          if (!open) setRemoving(null)
        }}
        title={t('detail.removeConfirm.title', {
          name: removing ? lookups.clientName(removing.clientId) : '',
        })}
        description={t('detail.removeConfirm.body')}
        confirmLabel={t('detail.removeConfirm.action')}
        destructive
        onConfirm={() => {
          if (removing) void remove(removing)
          setRemoving(null)
        }}
      />
      <ConfirmDialog
        open={confirmActive}
        onOpenChange={setConfirmActive}
        title={t(`${confirmTexts}.title`)}
        description={t(`${confirmTexts}.body`)}
        confirmLabel={t(`${confirmTexts}.action`)}
        destructive={course.active}
        onConfirm={() => {
          setConfirmActive(false)
          void toggleActive()
        }}
      />
    </article>
  )
}
