import { AlertTriangle } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { CalendarSlot, LocalDateTime, Uuid } from '@/api/types'
import { FormSection } from '@/features/clients/form'
import { useLocale } from '@/i18n'
import { formatDateTime } from '@/lib/dates'
import { blockingSlots, plusMinutesLocal } from './domain/suggestions'
import type { AgendaLookups } from './useAgenda'

interface OverlapWarningsProps {
  start: LocalDateTime | null
  durationMinutes: number
  busy: readonly CalendarSlot[]
  excludingId?: Uuid | null
  lookups: AgendaLookups
  footer?: string
}

/**
 * Swift "Sovrapposizioni rilevate" of the session editor: PLANNED/COMPLETED sessions and
 * unavailability overlapping the chosen interval, the edited session excluded. Live.
 */
export function OverlapWarnings({
  start,
  durationMinutes,
  busy,
  excludingId = null,
  lookups,
  footer,
}: OverlapWarningsProps) {
  const { t } = useTranslation('agenda')
  const locale = useLocale()
  if (!start) return null
  const end = plusMinutesLocal(start, durationMinutes)
  const hits = blockingSlots(busy, excludingId).filter(
    (slot) => slot.start < end && slot.end > start,
  )
  if (hits.length === 0) return null
  const texts = hits.map((slot) =>
    slot.type === 'UNAVAILABILITY'
      ? t('detail.conflictBlock', {
          reason: [slot.reason, t('block.unavailable')].find(Boolean) ?? '',
        })
      : t('detail.conflictSession', {
          service:
            lookups.courseName(slot.courseId) ||
            lookups.serviceName(slot.serviceId) ||
            t('detail.fallbackTitle'),
          date: formatDateTime(slot.start, locale),
        }),
  )
  return (
    <FormSection title={t('editor.sections.conflicts')} footer={footer}>
      <ul className="divide-y" data-testid="editor-conflicts" aria-live="polite">
        {texts.map((text, index) => (
          <li
            key={`${String(index)}-${text}`}
            className="flex items-start gap-2 px-4 py-3 text-[0.9375rem] text-warning"
          >
            <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            {text}
          </li>
        ))}
      </ul>
    </FormSection>
  )
}
