import type { LucideIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'

export const QUICK_ACTION =
  'h-auto min-h-16 flex-col gap-1.5 px-2 py-3 text-sm whitespace-normal sm:h-11 sm:min-h-0 sm:flex-row sm:gap-2 sm:px-4 sm:py-0 sm:text-[0.9375rem] lg:h-10'

/**
 * Quick action button (Swift `borderedProminent`): a tile with the icon above the label on
 * phones, an inline button from `sm` up. `outline` for the secondary actions.
 */
export function QuickAction({
  icon: Icon,
  label,
  onClick,
  variant = 'default',
}: {
  icon: LucideIcon
  label: string
  onClick: () => void
  variant?: 'default' | 'outline'
}) {
  return (
    <Button variant={variant} onClick={onClick} className={QUICK_ACTION}>
      <Icon className="size-5 sm:size-4" aria-hidden="true" />
      {label}
    </Button>
  )
}
