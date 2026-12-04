import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import type { CalendarSlot } from '@/api/types'
import { clockLabel } from './domain/layout'
import { intervalState, type IntervalState } from './domain/suggestions'
import { slotMinutes } from './domain/totals'
import { useAgendaErrorMessage, useRescheduleSession } from './useAgenda'

interface Target {
  minutes: number
  state: IntervalState
}

interface LiveDrag {
  slot: CalendarSlot
  pointerId: number
  x: number
  y: number
  startX: number
  startY: number
  moved: boolean
  target: Target | null
}

export function useMobileDragReschedule(day: string, busy: readonly CalendarSlot[]) {
  const { t } = useTranslation('agenda')
  const reschedule = useRescheduleSession()
  const errorMessage = useAgendaErrorMessage()
  const [active, setActive] = useState(false)
  const [moving, setMoving] = useState(false)
  const [target, setTarget] = useState<Target | null>(null)
  const live = useRef<LiveDrag | null>(null)
  const suppressed = useRef(false)
  const latest = useRef({ day, busy, reschedule, errorMessage, t })
  useEffect(() => {
    latest.current = { day, busy, reschedule, errorMessage, t }
  })

  useEffect(() => {
    if (!active) return
    let frame = 0
    const stop = () => {
      live.current = null
      setTarget(null)
      setMoving(false)
      setActive(false)
      cancelAnimationFrame(frame)
    }
    const updateTarget = () => {
      const state = live.current
      if (!state?.moved) return
      const element = document.elementFromPoint(state.x, state.y)
      const row = element?.closest<HTMLElement>('[data-testid="hour-row"]')
      const hour = row?.dataset.hour
      if (!row || hour === undefined) {
        state.target = null
      } else {
        const rect = row.getBoundingClientRect()
        const minutes = Number(hour) * 60 + (state.y >= rect.top + rect.height / 2 ? 30 : 0)
        const start = `${latest.current.day}T${clockLabel(minutes)}:00`
        state.target = {
          minutes,
          state: intervalState(start, slotMinutes(state.slot) || 30, latest.current.busy, state.slot.id),
        }
      }
      setTarget(state.target)
    }
    const scroll = () => {
      const state = live.current
      if (!state?.moved) return
      const edge = 90
      const amount = state.y < edge ? -12 : state.y > window.innerHeight - edge ? 12 : 0
      if (amount) {
        window.scrollBy(0, amount)
        updateTarget()
      }
      frame = requestAnimationFrame(scroll)
    }
    const onMove = (event: PointerEvent) => {
      const state = live.current
      if (state?.pointerId !== event.pointerId) return
      state.x = event.clientX
      state.y = event.clientY
      if (!state.moved && Math.hypot(state.x - state.startX, state.y - state.startY) >= 4) {
        state.moved = true
        suppressed.current = true
        setMoving(true)
        frame = requestAnimationFrame(scroll)
      }
      updateTarget()
    }
    const onUp = (event: PointerEvent) => {
      const state = live.current
      if (state?.pointerId !== event.pointerId) return
      onMove(event)
      const selected = state.target
      stop()
      if (!selected) return
      const current = latest.current
      const startDate = `${current.day}T${clockLabel(selected.minutes)}:00`
      if (startDate === state.slot.start.slice(0, 19)) return
      current.reschedule.mutate(
        { id: state.slot.id, draft: { startDate } },
        {
          onSuccess: () => toast.success(current.t('reschedule.done')),
          onError: (error) => toast.error(current.errorMessage(error)),
        },
      )
    }
    const onCancel = (event: PointerEvent) => {
      if (live.current?.pointerId === event.pointerId) stop()
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') stop()
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onCancel)
    window.addEventListener('blur', stop)
    window.addEventListener('keydown', onKey)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onCancel)
      window.removeEventListener('blur', stop)
      window.removeEventListener('keydown', onKey)
    }
  }, [active])

  const begin = (event: ReactPointerEvent, slot: CalendarSlot) => {
    if (event.button !== 0 || live.current || reschedule.isPending) return
    suppressed.current = false
    live.current = {
      slot,
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      startX: event.clientX,
      startY: event.clientY,
      moved: false,
      target: null,
    }
    setActive(true)
  }

  return {
    active: moving,
    target,
    begin,
    pending: reschedule.isPending,
    didDrag: () => suppressed.current,
    cancel: () => {
      live.current = null
      suppressed.current = true
      setTarget(null)
      setMoving(false)
      setActive(false)
    },
  }
}
