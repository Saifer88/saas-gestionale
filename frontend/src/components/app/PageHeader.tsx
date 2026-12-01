import { useEffect, useRef, useState, type ReactNode } from 'react'
import { cn } from '@/lib/cn'
import { PrivacyToggle } from '@/privacy/PrivacyToggle'
import { MoreNavButton } from './MoreNavButton'

interface PageHeaderProps {
  title: string
  /** Under the large title. */
  subtitle?: ReactNode
  /** Leading slot of the compact bar (back button on mobile detail pages). */
  leading?: ReactNode
  /** Trailing actions (icon buttons). */
  actions?: ReactNode
  /** Content under the large title (search field, segmented filter). */
  children?: ReactNode
  /** Visual next to the large title (e.g. the client avatar). */
  media?: ReactNode
  /** `id` of the large `<h1>` (for `aria-labelledby`). */
  titleId?: string
  /** Hide the mobile "Altro" menu button (shown on pages without a back button). */
  hideMoreButton?: boolean
  className?: string
}

/**
 * iOS-like large title: a Playfair title that, once scrolled under the sticky bar, is
 * replaced by a compact centered title (opacity crossfade, no layout animation).
 */
export function PageHeader({
  title,
  subtitle,
  leading,
  actions,
  children,
  media,
  titleId,
  hideMoreButton = false,
  className,
}: PageHeaderProps) {
  const titleRef = useRef<HTMLHeadingElement>(null)
  const [compact, setCompact] = useState(false)

  useEffect(() => {
    const node = titleRef.current
    if (!node || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry) setCompact(!entry.isIntersecting)
      },
      // The sticky bar is ~3.5rem tall (plus the safe area): treat the title as hidden under it.
      { rootMargin: '-64px 0px 0px 0px', threshold: 0 },
    )
    observer.observe(node)
    return () => {
      observer.disconnect()
    }
  }, [])

  return (
    <>
      <div
        data-compact={compact || undefined}
        className={cn(
          'pt-safe sticky top-0 z-30 border-b border-transparent bg-background/80 backdrop-blur-xl backdrop-saturate-150 transition-[border-color] duration-150 data-[compact]:border-border',
          className,
        )}
      >
        <div className="mx-auto flex h-14 max-w-[1200px] items-center gap-1 px-2 sm:px-4 lg:px-8">
          <div className="flex min-w-11 items-center">{leading}</div>
          <p
            aria-hidden="true"
            className={cn(
              'pointer-events-none min-w-0 flex-1 truncate text-center text-[1.0625rem] font-semibold transition-opacity duration-150',
              compact ? 'opacity-100' : 'opacity-0',
            )}
          >
            {title}
          </p>
          <div className="flex min-w-11 items-center justify-end gap-1">
            {actions}
            {/* < lg: on every page, also those with a back button (no Menu button there). */}
            <PrivacyToggle className="lg:hidden" />
            {!leading && !hideMoreButton && <MoreNavButton />}
          </div>
        </div>
      </div>
      <div className="mx-auto max-w-[1200px] px-4 pt-1 pb-4 lg:px-8 lg:pt-2">
        <div className={cn(media && 'flex items-center gap-4')}>
          {media}
          <div className="min-w-0">
            <h1
              ref={titleRef}
              id={titleId}
              className="font-display text-[2.125rem] leading-[1.1] font-semibold tracking-tight text-balance text-foreground lg:text-[2.5rem]"
            >
              {title}
            </h1>
            {subtitle && (
              <div className="mt-1.5 text-[0.9375rem] text-muted-foreground">{subtitle}</div>
            )}
          </div>
        </div>
        {children && <div className="mt-4">{children}</div>}
      </div>
    </>
  )
}
