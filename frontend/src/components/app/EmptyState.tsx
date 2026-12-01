import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'

interface EmptyStateProps {
  icon?: LucideIcon
  title: string
  description?: ReactNode
  action?: ReactNode
  className?: string
}

/** Centered message for empty lists, placeholders and errors. */
export function EmptyState({ icon: Icon, title, description, action, className }: EmptyStateProps) {
  return (
    <div
      className={cn(
        'mx-auto flex max-w-sm flex-col items-center px-6 py-14 text-center text-balance',
        className,
      )}
    >
      {Icon && (
        <span className="mb-5 grid size-14 place-items-center rounded-2xl bg-secondary text-secondary-foreground">
          <Icon className="size-6" aria-hidden="true" strokeWidth={1.75} />
        </span>
      )}
      <h2 className="text-lg font-semibold text-foreground">{title}</h2>
      {description && (
        <p className="mt-1.5 text-[0.9375rem] leading-relaxed text-muted-foreground">
          {description}
        </p>
      )}
      {action && <div className="mt-6">{action}</div>}
    </div>
  )
}
