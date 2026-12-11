import { useEffect, useRef, useState, type ReactNode } from 'react'
import { cn } from '@/lib/cn'
import { useTranslation } from 'react-i18next'
import { TodayButton, TodayPullTab } from '@/features/overview/TodaySheet'
import { useTodayPull } from '@/features/overview/useTodayPull'
import { PrivacyToggle } from '@/privacy/PrivacyToggle'
import { InfoTip } from './InfoTip'
import { MoreNavButton } from './MoreNavButton'

interface PageHeaderProps {
  title: string
  /** Under the large title. */
  subtitle?: ReactNode
  titleAside?: ReactNode
  /** Explanation of the screen, behind an "i" button next to the large title. */
  info?: ReactNode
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
  /** Hide mobile navigation on the legacy menu page. */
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
  titleAside,
  info,
  leading,
  actions,
  children,
  media,
  titleId,
  hideMoreButton = false,
  className,
}: PageHeaderProps) {
  const { t } = useTranslation()
  const titleRef = useRef<HTMLHeadingElement>(null)
  const barRef = useRef<HTMLDivElement>(null)
  const [compact, setCompact] = useState(false)
  // Phones: pulling the bar down opens "Oggi" (vertical drags here never scroll the page).
  const pull = useTodayPull()

  useEffect(() => {
    const node = titleRef.current
    if (!node || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry) setCompact(!entry.isIntersecting)
      },
      {
        rootMargin: `-${barRef.current?.getBoundingClientRect().bottom ?? 64}px 0px 0px 0px`,
        threshold: 0,
      },
    )
    observer.observe(node)
    return () => {
      observer.disconnect()
    }
  }, [])

  return (
    <>
      <div
        ref={barRef}
        data-testid="page-header"
        data-compact={compact || undefined}
        {...(hideMoreButton ? {} : pull)}
        className={cn(
          !hideMoreButton && 'touch-pan-x lg:touch-auto',
          'pt-safe sticky top-[var(--app-banner-height,0px)] z-30 border-b border-transparent bg-background/80 backdrop-blur-xl backdrop-saturate-150 transition-[border-color] duration-150 data-[compact]:border-border',
          className,
        )}
      >
        {!hideMoreButton && <TodayPullTab />}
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
            <PrivacyToggle className="lg:hidden" />
            {!hideMoreButton && <TodayButton />}
            {!hideMoreButton && <MoreNavButton />}
          </div>
        </div>
      </div>
      <div className="mx-auto max-w-[1200px] px-4 pt-1 pb-4 lg:px-8 lg:pt-2">
        <div className={cn(media && 'flex items-center gap-4')}>
          {media}
          <div className="min-w-0">
            <div className={cn(titleAside && 'flex items-center justify-between gap-3')}>
              <div className={cn(info && 'flex items-center gap-2')}>
                <h1
                  ref={titleRef}
                  id={titleId}
                  className="font-display text-[2.125rem] leading-[1.1] font-semibold tracking-tight text-balance text-foreground lg:text-[2.5rem]"
                >
                  {title}
                </h1>
                {info && (
                  <InfoTip
                    label={t('about', { section: title })}
                    title={title}
                    description={info}
                    className="size-7 shrink-0"
                  />
                )}
              </div>
              {titleAside}
            </div>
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
