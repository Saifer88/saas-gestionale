import { useTranslation } from 'react-i18next'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/cn'

interface ListSkeletonProps {
  rows?: number
  /** Leading circle (avatar rows). */
  avatar?: boolean
  /** Trailing amount column. */
  trailing?: boolean
  className?: string
}

/** Loading placeholder for lists (skeletons, never spinners). */
export function ListSkeleton({
  rows = 6,
  avatar = true,
  trailing = false,
  className,
}: ListSkeletonProps) {
  const { t } = useTranslation()
  return (
    <div role="status" aria-live="polite" className={cn('divide-y divide-border', className)}>
      <span className="sr-only">{t('status.loading')}</span>
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} aria-hidden="true" className="flex items-center gap-3 px-4 py-3.5">
          {avatar && <Skeleton className="size-10 shrink-0 rounded-full" />}
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <Skeleton
              className="h-3.5 rounded-full"
              style={{ width: `${55 + ((index * 17) % 30)}%` }}
            />
            <Skeleton className="h-3 w-1/3 rounded-full" />
          </div>
          {trailing && <Skeleton className="h-3.5 w-16 rounded-full" />}
        </div>
      ))}
    </div>
  )
}
