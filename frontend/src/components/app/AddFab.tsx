import { Plus } from 'lucide-react'
import type { ComponentProps } from 'react'
import { createPortal } from 'react-dom'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/cn'

/**
 * Phone "+" floating button, bottom right above the tab bar (within thumb reach). Pages render
 * it instead of the header "+" below `lg`; it also works as a dropdown trigger (`asChild`).
 * Portalled to `<body>`: inside a blurred sticky header `position: fixed` would be relative to
 * the header (backdrop-filter creates a containing block) and end up off screen.
 */
export function AddFab({
  label,
  className,
  ...props
}: Omit<ComponentProps<typeof Button>, 'children' | 'size'> & { label: string }) {
  return createPortal(
    <Button
      type="button"
      aria-label={label}
      className={cn(
        'fixed right-4 bottom-[calc(var(--tabbar-height)+env(safe-area-inset-bottom)+1rem)] z-30 size-14 rounded-full p-0 shadow-float has-[>svg]:px-0 lg:hidden',
        className,
      )}
      {...props}
    >
      <Plus className="size-6" aria-hidden="true" />
    </Button>,
    document.body,
  )
}
