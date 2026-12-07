import { cn } from '@/lib/cn'

export function TodayBadge({ count, className }: { count: number; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-flex min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] leading-4 font-bold text-white tabular-nums',
        className,
      )}
    >
      {count}
    </span>
  )
}
