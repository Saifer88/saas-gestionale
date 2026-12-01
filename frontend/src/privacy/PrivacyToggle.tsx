import { Eye, EyeOff } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/cn'
import { usePrivacy } from './usePrivacy'
/**
 * Global "hide amounts" toggle button. The accessible name is fixed ("Nascondi importi") and the
 * state is `aria-pressed` (WAI-ARIA APG toggle button: the label must not change with the state).
 * Open eye = amounts visible, crossed eye = hidden. `icon`: 44px icon button (page header);
 * `row`: full-width labelled row (sidebar).
 */
export function PrivacyToggle({
  variant = 'icon',
  className,
}: {
  variant?: 'icon' | 'row'
  className?: string
}) {
  const { t } = useTranslation()
  const { hidden, toggle } = usePrivacy()
  const Icon = hidden ? EyeOff : Eye
  const label = t('privacy.toggle')
  if (variant === 'row') {
    return (
      <button
        type="button"
        aria-pressed={hidden}
        data-testid="privacy-toggle"
        onClick={toggle}
        className={cn(
          'flex h-11 w-full items-center gap-3 rounded-lg px-3 text-[0.9375rem] font-medium text-muted-foreground transition-colors duration-150 outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-pressed:bg-secondary aria-pressed:text-secondary-foreground',
          className,
        )}
      >
        <Icon className="size-[1.125rem]" strokeWidth={1.9} aria-hidden="true" />
        {label}
      </button>
    )
  }
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={label}
          aria-pressed={hidden}
          data-testid="privacy-toggle"
          onClick={toggle}
          className={cn(
            'text-muted-foreground hover:text-foreground aria-pressed:text-foreground',
            className,
          )}
        >
          <Icon className="size-6" strokeWidth={1.9} aria-hidden="true" />
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}
