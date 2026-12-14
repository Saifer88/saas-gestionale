import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { InfoTip } from '@/components/app/InfoTip'

/**
 * The "i" next to a setting: its explanation opens on tap, hover or keyboard focus, so the
 * page stays a plain list of controls. With `id`, the same text stays available to screen
 * readers (point the control's `aria-describedby` at it).
 */
export function SettingInfo({
  title,
  text,
  id,
}: {
  /** The setting name (popover title and "Informazioni: …" label). */
  title: string
  text: ReactNode
  id?: string
}) {
  const { t } = useTranslation('common')
  return (
    <>
      {id && (
        <span id={id} className="sr-only">
          {text}
        </span>
      )}
      <InfoTip
        label={t('about', { section: title })}
        title={title}
        description={text}
        className="shrink-0"
      />
    </>
  )
}
