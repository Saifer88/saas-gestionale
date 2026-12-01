import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/cn'

interface LogoProps {
  /** Pixel size of the square mark. */
  size?: number
  className?: string
  /** Decorative next to a visible wordmark (default); otherwise announced as the app name. */
  decorative?: boolean
}

/** App mark (temporary: the paola_gestionale icon). */
export function Logo({ size = 40, className, decorative = true }: LogoProps) {
  const { t } = useTranslation()
  return (
    <img
      src="/logo.svg"
      width={size}
      height={size}
      alt={decorative ? '' : t('appName')}
      aria-hidden={decorative || undefined}
      draggable={false}
      className={cn('shrink-0 select-none rounded-[22%] shadow-card', className)}
    />
  )
}

interface WordmarkProps {
  className?: string
  size?: 'md' | 'lg'
  /** On a `bg-secondary` surface (keeps the kicker at AA contrast). */
  onSecondary?: boolean
}

/** Playfair wordmark: "Paola" with a small-caps "Gestionale" kicker. */
export function Wordmark({ className, size = 'md', onSecondary = false }: WordmarkProps) {
  const { t } = useTranslation()
  return (
    <span className={cn('flex flex-col leading-none', className)}>
      <span
        className={cn(
          'font-display font-semibold tracking-tight',
          onSecondary ? 'text-secondary-foreground' : 'text-foreground',
          size === 'lg' ? 'text-4xl' : 'text-[1.375rem]',
        )}
      >
        {t('wordmark')}
      </span>
      <span
        className={cn(
          'mt-1 font-medium tracking-[0.18em] uppercase',
          onSecondary ? 'text-secondary-foreground' : 'text-muted-foreground',
          size === 'lg' ? 'text-xs' : 'text-[0.625rem]',
        )}
      >
        {t('wordmarkSub')}
      </span>
    </span>
  )
}
