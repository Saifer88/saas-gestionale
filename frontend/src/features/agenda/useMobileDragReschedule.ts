import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import type { CalendarSlot } from '@/api/types'
import { clockLabel } from './domain/layout'
import { intervalState, type IntervalState } from './domain/suggestions'
import { slotMinutes } from './domain/totals'
import { useAgendaErrorMessage, useRescheduleSession } from './useAgenda'

interface Target {
  day: string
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

export function useMobileDragReschedule(busy: readonly CalendarSlot[], layout: 'day' | 'week') {
  const { t } = useTranslation('agenda')
  const reschedule = useRescheduleSession()
  const errorMessage = useAgendaErrorMessage()
  const [active, setActive] = useState(false)
  const [movingDay, setMovingDay] = useState<string | null>(null)
  const [target, setTarget] = useState<Target | null>(null)
  const live = useRef<LiveDrag | null>(null)
  const suppressed = useRef(false)
  const latest = useRef({ busy, reschedule, errorMessage, t })
  useEffect(() => {
    latest.current = { busy, reschedule, errorMessage, t }
  })

  useEffect(() => {
    if (!active) return
    let frame = 0
    let scroller: HTMLElement | Window | null = layout === 'day' ? window : null
    const stop = () => {
      live.current = null
      setTarget(null)
      setMovingDay(null)
      setActive(false)
      cancelAnimationFrame(frame)
    }
    const updateTarget = () => {
      const state = live.current
      if (!state?.moved) return
      const element = document.elementFromPoint(state.x, state.y)
      if (layout === 'week') scroller = element?.closest<HTMLElement>('[data-drag-scroll]') ?? null
      const dayChip = element?.closest<HTMLElement>('[data-drag-day]')?.dataset.dragDay
      if (dayChip) setMovingDay(dayChip)
      const row = element?.closest<HTMLElement>('[data-drag-date]')
      const day = row?.dataset.dragDate
      if (!row || !day) {
        state.target = null
      } else {
        let minutes = Number(row.dataset.minutes)
        if (row.dataset.hour !== undefined) {
          const rect = row.getBoundingClientRect()
          minutes = Number(row.dataset.hour) * 60 + (state.y >= rect.top + rect.height / 2 ? 30 : 0)
        }
        const start = `${day}T${clockLabel(minutes)}:00`
        state.target = {
          day,
          minutes,
          state: intervalState(
            start,
            slotMinutes(state.slot) || 30,
            latest.current.busy,
            state.slot.id,
          ),
        }
      }
      setTarget(state.target)
    }
    const scroll = () => {
      const state = live.current
      if (!state?.moved) return
      const rect = scroller instanceof HTMLElement ? scroller.getBoundingClientRect() : null
      const top = rect?.top ?? 0
      const bottom = rect?.bottom ?? window.innerHeight
      const edge = Math.min(60, (bottom - top) / 4)
      const amount = state.y < top + edge ? -12 : state.y > bottom - edge ? 12 : 0
      if (amount && scroller) {
        const before = scroller instanceof HTMLElement ? scroller.scrollTop : window.scrollY
        scroller.scrollBy(0, amount)
        const after = scroller instanceof HTMLElement ? scroller.scrollTop : window.scrollY
        if (before !== after) updateTarget()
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
        setMovingDay(state.slot.start.slice(0, 10))
        frame = requestAnimationFrame(scroll)
      }
      updateTarget()
    }
    const onUp = (event: PointerEvent) => {
      const state = live.current
      if (state?.pointerId !== event.pointerId) return
      // A tiny initial flick that merely opened the week chooser isn't a drop.
      if (layout === 'day' || state.target) onMove(event)
      const selected = state.target
      stop()
      if (!selected) return
      const current = latest.current
      const startDate = `${selected.day}T${clockLabel(selected.minutes)}:00`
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
  }, [active, layout])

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
    active: movingDay !== null,
    movingDay,
    target,
    begin,
    pending: reschedule.isPending,
    didDrag: () => suppressed.current,
    cancel: () => {
      live.current = null
      suppressed.current = true
      setTarget(null)
      setMovingDay(null)
      setActive(false)
    },
  }
}
