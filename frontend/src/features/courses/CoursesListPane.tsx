import { AlertTriangle, ChevronRight, Dumbbell, Plus } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import type { CourseSummary } from '@/api/types'
import { EmptyState } from '@/components/app/EmptyState'
import { ListSkeleton } from '@/components/app/ListSkeleton'
import { PageHeader } from '@/components/app/PageHeader'
import { Button } from '@/components/ui/button'
import { SwitchRow } from '@/features/clients/form'
import { cn } from '@/lib/cn'
import { useIsDesktop } from '@/lib/useMediaQuery'
import { useSearchParamSheet } from '@/lib/useSearchParamSheet'
import { courseSchedule } from './domain/format'
import {
  COURSE_PARAM,
  useCourseFilters,
  useCourseFilterSearch,
  useCourseLookups,
  useCourses,
  useEnrollmentCounts,
} from './useCourses'

/** Marks detail entries opened from the list, so "back" can pop instead of pushing. */
const LIST_STATE = { fromList: true }

/** "Disattivato" badge (list rows and the detail header). */
export function InactiveBadge() {
  const { t } = useTranslation('courses')
  return (
    <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-semibold text-muted-foreground">
      {t('inactive')}
    </span>
  )
}

/** "2/8 iscritti" (screen readers: "2 iscritti su 8 posti"). */
export function EnrolledCount({
  count,
  capacity,
  className,
}: {
  count: number | undefined
  capacity: number
  className?: string
}) {
  const { t } = useTranslation('courses')
  if (count === undefined) {
    return <span className={cn('h-4 w-16 animate-pulse rounded-full bg-muted', className)} />
  }
  const full = count >= capacity
  return (
    <span
      className={cn(
        'tabular text-sm font-semibold',
        full ? 'text-warning' : 'text-foreground',
        className,
      )}
    >
      <span aria-hidden="true">{t('list.enrolled', { count, capacity })}</span>
      <span className="sr-only">{t('list.enrolledLabel', { count, capacity })}</span>
    </span>
  )
}

interface CourseRowProps {
  course: CourseSummary
  enrolled: number | undefined
  serviceName: string
  to: string
  selected: boolean
  viewTransition?: boolean
}

/** One row of the Corsi list (Swift `courseRow` + service, enrollments and inactive badge). */
function CourseRow({
  course,
  enrolled,
  serviceName,
  to,
  selected,
  viewTransition,
}: CourseRowProps) {
  return (
    <li className="group">
      <Link
        to={to}
        state={LIST_STATE}
        viewTransition={viewTransition}
        aria-current={selected ? 'page' : undefined}
        data-testid="course-row"
        className={cn(
          'flex items-center gap-3 pl-4 outline-none select-none',
          'transition-colors duration-150 active:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
          'relative lg:mx-2 lg:rounded-xl lg:pl-3 lg:hover:bg-accent/60',
          selected &&
            'lg:bg-accent lg:hover:bg-accent lg:before:absolute lg:before:inset-y-3 lg:before:left-0 lg:before:w-[3px] lg:before:rounded-full lg:before:bg-primary',
        )}
      >
        <div className="flex min-w-0 flex-1 items-center gap-3 border-b py-3 pr-4 group-last:border-b-0 lg:border-b-0 lg:pr-3">
          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="flex items-baseline justify-between gap-3">
              <p
                className={cn(
                  'truncate text-[1.0625rem] leading-snug font-medium lg:text-[0.9375rem]',
                  !course.active && 'text-muted-foreground',
                )}
              >
                {course.name}
              </p>
              <EnrolledCount count={enrolled} capacity={course.maxCapacity} className="shrink-0" />
            </div>
            <p className="tabular truncate text-sm text-muted-foreground">
              {courseSchedule(course)}
            </p>
            <p className="truncate text-[0.8125rem] text-muted-foreground">{serviceName}</p>
            {!course.active && <InactiveBadge />}
          </div>
          <ChevronRight
            className="size-4 shrink-0 text-muted-foreground/70 lg:hidden"
            aria-hidden="true"
          />
        </div>
      </Link>
    </li>
  )
}

/**
 * Corsi list (Swift `CoursesView`): by weekday and time, "Mostra disattivati", `+` "Nuovo corso".
 */
export function CoursesListPane({ selectedId }: { selectedId?: string }) {
  const { t } = useTranslation(['courses', 'common'])
  const isDesktop = useIsDesktop()
  const { includeInactive, setIncludeInactive } = useCourseFilters()
  const filterSearch = useCourseFilterSearch()
  const courses = useCourses(includeInactive)
  const lookups = useCourseLookups()
  const editor = useSearchParamSheet(COURSE_PARAM)
  const counts = useEnrollmentCounts((courses.data ?? []).map((course) => course.id))
  const openNew = () => {
    editor.open('new')
  }

  let body: ReactNode
  if (courses.isPending) {
    body = <ListSkeleton rows={4} className="lg:px-2" />
  } else if (courses.isError) {
    body = (
      <EmptyState
        icon={AlertTriangle}
        title={t('list.loadError')}
        description={t('common:errors.generic')}
        action={
          <Button variant="outline" onClick={() => void courses.refetch()}>
            {t('common:actions.retry')}
          </Button>
        }
      />
    )
  } else if (courses.data.length === 0) {
    body = (
      <EmptyState
        icon={Dumbbell}
        title={t('list.emptyTitle')}
        description={includeInactive ? t('list.emptyInactiveBody') : t('list.emptyBody')}
        action={
          <Button onClick={openNew}>
            <Plus aria-hidden="true" />
            {t('newCourse')}
          </Button>
        }
      />
    )
  } else {
    body = (
      <ul aria-label={t('list.label')} className="lg:space-y-0.5 lg:py-1">
        {courses.data.map((course) => (
          <CourseRow
            key={course.id}
            course={course}
            enrolled={counts.get(course.id)}
            serviceName={lookups.serviceName(course.serviceId)}
            to={`/corsi/${course.id}${filterSearch}`}
            selected={course.id === selectedId}
            viewTransition={!isDesktop}
          />
        ))}
      </ul>
    )
  }

  return (
    <section aria-labelledby="courses-title">
      <PageHeader
        title={t('title')}
        titleId="courses-title"
        className="bg-background/95 data-[compact]:border-transparent"
        actions={
          <Button
            variant="ghost"
            size="icon"
            className="text-link"
            aria-label={t('newCourse')}
            title={t('newCourse')}
            onClick={openNew}
          >
            <Plus className="size-6" aria-hidden="true" />
          </Button>
        }
      />
      <div className="space-y-2 px-4 pt-1 pb-4">
        <div className="rounded-2xl border bg-card shadow-card">
          <SwitchRow
            label={t('list.showInactive')}
            checked={includeInactive}
            onCheckedChange={setIncludeInactive}
          />
        </div>
        <p className="px-1 text-sm leading-snug text-muted-foreground">{t('list.footer')}</p>
      </div>
      <div className="border-t lg:border-t-0">{body}</div>
      {courses.isSuccess && (
        <p
          role="status"
          aria-live="polite"
          className="tabular px-4 pt-3 pb-4 text-xs text-muted-foreground lg:px-5"
        >
          {t('list.count', { count: courses.data.length })}
        </p>
      )}
    </section>
  )
}
