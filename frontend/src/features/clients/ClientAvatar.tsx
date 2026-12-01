import { cn } from '@/lib/cn'

interface ClientAvatarProps {
  firstName: string
  lastName: string
  archived?: boolean
  size?: 40 | 64
  className?: string
}

/** Initials on a teal tint (grey when archived): Swift `ClientAvatar`. Decorative. */
export function ClientAvatar({
  firstName,
  lastName,
  archived = false,
  size = 40,
  className,
}: ClientAvatarProps) {
  const initials = `${firstName.trim().charAt(0)}${lastName.trim().charAt(0)}`.toLocaleUpperCase(
    'it-IT',
  )
  return (
    <span
      aria-hidden="true"
      className={cn(
        'grid shrink-0 place-items-center font-semibold tracking-wide select-none',
        size === 64
          ? 'size-16 rounded-[1.25rem] text-[1.375rem]'
          : 'size-10 rounded-[0.75rem] text-[0.9375rem]',
        // Opaque tints (mixed with the card colour) keep the initials AA on any row background.
        archived
          ? 'bg-[color-mix(in_srgb,var(--muted-foreground)_8%,var(--card))] text-muted-foreground'
          : 'bg-[color-mix(in_srgb,var(--brand)_10%,var(--card))] text-success',
        className,
      )}
    >
      {initials}
    </span>
  )
}
