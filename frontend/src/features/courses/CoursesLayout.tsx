import { Dumbbell } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Outlet, useParams } from 'react-router'
import { EmptyState } from '@/components/app/EmptyState'
import { useIsDesktop } from '@/lib/useMediaQuery'
import { CourseEditor } from './CourseEditor'
import { CoursesListPane } from './CoursesListPane'
import { EnrollSheet } from './EnrollSheet'
import { GenerateOccurrencesSheet } from './GenerateOccurrencesSheet'

/**
 * `/corsi` layout (same pattern as Clienti). ≥ lg: master–detail split (list 360px | detail in
 * the outlet). < lg: list and detail are separate pages. The sheets are mounted here: the
 * editor opens from the list (`?corso=new`) and from the detail (`?corso=edit`), enrollment
 * (`?iscrizione=new`) and generation (`?genera=1`) from the detail.
 */
export function CoursesLayout() {
  const isDesktop = useIsDesktop()
  const { courseId } = useParams()
  const list = <CoursesListPane selectedId={courseId} />
  return (
    <>
      {isDesktop ? (
        <div className="grid grid-cols-[360px_minmax(0,1fr)] lg:-mb-10" data-testid="courses-split">
          <div className="sticky top-0 h-dvh overflow-y-auto overscroll-contain border-r">
            {list}
          </div>
          <div className="min-w-0">
            <Outlet />
          </div>
        </div>
      ) : courseId ? (
        <Outlet />
      ) : (
        list
      )}
      <CourseEditor />
      <EnrollSheet />
      <GenerateOccurrencesSheet />
    </>
  )
}

/** Desktop detail pane with no course selected. */
export function CoursesIndex() {
  const { t } = useTranslation('courses')
  return (
    <div className="grid min-h-dvh place-items-center">
      <EmptyState
        icon={Dumbbell}
        title={t('list.selectTitle')}
        description={t('list.selectBody')}
      />
    </div>
  )
}
