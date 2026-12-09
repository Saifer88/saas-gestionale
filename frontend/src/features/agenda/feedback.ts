import { createContext, useContext, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { SessionDetail } from '@/api/types'
import { formatTime } from '@/lib/dates'
import './feedback.css'

export function useBriefFeedback<T>() {
  const [feedback, setFeedback] = useState<T | null>(null)
  useEffect(() => {
    if (feedback === null) return
    const timer = window.setTimeout(() => setFeedback(null), 4200)
    return () => window.clearTimeout(timer)
  }, [feedback])
  return [feedback, setFeedback] as const
}

export const AgendaFeedback = createContext<{
  moved: Pick<SessionDetail, 'id' | 'startDate'> | null
  onMoved: (saved: SessionDetail, previousStart: string) => void
  keepCompleted: (id: string) => void
  /** A provisional appointment became planned (offers the WhatsApp reminder). */
  onConfirmed?: (session: SessionDetail) => void
} | null>(null)

export function useMovedMessage(id: string, start: string) {
  const moved = useContext(AgendaFeedback)?.moved
  const { t } = useTranslation('agenda')
  return moved?.id === id && moved.startDate.slice(0, 16) === start.slice(0, 16)
    ? t('reschedule.atTime', { time: formatTime(start) })
    : ''
}
