import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import type { CalendarSlot, LocalDateTime, Uuid } from '@/api/types'
import { clockLabel, minutesOf, SLOT_MINUTES, type HourBounds } from './domain/layout'
import { intervalState, type IntervalState } from './domain/suggestions'
import { slotMinutes } from './domain/totals'
import { useAgendaErrorMessage, useRescheduleSession } from './useAgenda'

/** Pixels the pointer must travel before a press on the handle becomes a drag. */
const DRAG_THRESHOLD = 4

export interface DragTarget {
  /** `YYYY-MM-DD` of the column under the pointer. */
  day: string
  /** Start, minutes since midnight, snapped to 30 minutes. */
  minutes: number
  state: IntervalState
}

export interface DragState {
  id: Uuid
  durationMinutes: number
  /** `null` until the pointer has moved past the threshold over a column. */
  target: DragTarget | null
}

/**
 * Snaps a pointer position in a day column to a 30-minute start inside the grid: `offsetY` is
 * the pointer distance from the column top, `grabMinutes` how far below the block start the
 * block was grabbed. Pure (tested).
 */
export function snapStart(
  offsetY: number,
  hourHeight: number,
  bounds: HourBounds,
  grabMinutes: number,
  durationMinutes: number,
): number {
  const first = bounds.first * 60
  const last = (bounds.last + 1) * 60
  const raw = first + (offsetY / hourHeight) * 60 - grabMinutes
  const snapped = Math.round(raw / SLOT_MINUTES) * SLOT_MINUTES
  const latest = Math.max(first, last - Math.min(durationMinutes, last - first))
  return Math.min(Math.max(snapped, first), latest)
}

/** `LocalDateTime` of a drop target. */
export function targetStart(target: Pick<DragTarget, 'day' | 'minutes'>): LocalDateTime {
  return `${target.day}T${clockLabel(target.minutes)}:00`
}

interface Options {
  bounds: HourBounds
  hourHeight: number
  /** Every calendar slot of the period (unfiltered): what a drop would overlap. */
  busy: readonly CalendarSlot[]
}

interface LiveDrag {
  slot: CalendarSlot
  durationMinutes: number
  grabMinutes: number
  originX: number
  originY: number
  moved: boolean
  target: DragTarget | null
}

/**
 * Desktop drag-to-reschedule on the week grid: press the handle of a PLANNED/PROVISIONAL block,
 * move over the columns (30-minute snap, the target shows free / occupied / unavailable),
 * release to `POST /reschedule`; Esc cancels. Server errors (409 overlap) become a toast.
 * Keyboard and touch users have "Sposta" (context menu / detail sheet) instead.
 */
export function useDragReschedule({ bounds, hourHeight, busy }: Options) {
  const { t } = useTranslation('agenda')
  const reschedule = useRescheduleSession()
  const errorMessage = useAgendaErrorMessage()
  const [drag, setDrag] = useState<DragState | null>(null)
  const live = useRef<LiveDrag | null>(null)

  // Latest values for the window listeners (registered once per drag).
  const latest = useRef({ bounds, hourHeight, busy, reschedule, errorMessage, t })
  useEffect(() => {
    latest.current = { bounds, hourHeight, busy, reschedule, errorMessage, t }
  })

  const active = drag !== null
  useEffect(() => {
    if (!active) return
    const stop = () => {
      live.current = null
      setDrag(null)
      document.body.style.removeProperty('cursor')
    }
    const onMove = (event: PointerEvent) => {
      const state = live.current
      if (!state) return
      if (
        !state.moved &&
        Math.hypot(event.clientX - state.originX, event.clientY - state.originY) < DRAG_THRESHOLD
      ) {
        return
      }
      state.moved = true
      const column = document
        .elementFromPoint(event.clientX, event.clientY)
        ?.closest<HTMLElement>('[data-testid="grid-day"]')
      const day = column?.dataset.date
      if (!column || !day) return
      const { bounds: grid, hourHeight: height, busy: slots } = latest.current
      const minutes = snapStart(
        event.clientY - column.getBoundingClientRect().top,
        height,
        grid,
        state.grabMinutes,
        state.durationMinutes,
      )
      if (state.target?.day === day && state.target.minutes === minutes) return
      const target: DragTarget = {
        day,
        minutes,
        state: intervalState(
          targetStart({ day, minutes }),
          state.durationMinutes,
          slots,
          state.slot.id,
        ),
      }
      state.target = target
      setDrag((prev) => (prev ? { ...prev, target } : prev))
    }
    const onUp = () => {
      const state = live.current
      stop()
      if (!state?.moved || !state.target) return
      const startDate = targetStart(state.target)
      if (startDate === state.slot.start.slice(0, 19)) return
      const current = latest.current
      current.reschedule.mutate(
        // The duration is kept by the backend when omitted.
        { id: state.slot.id, draft: { startDate } },
        {
          onSuccess: () => {
            toast.success(current.t('reschedule.done'))
          },
          onError: (error) => {
            toast.error(current.errorMessage(error))
          },
        },
      )
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      stop()
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', stop)
    window.addEventListener('keydown', onKey, true)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', stop)
      window.removeEventListener('keydown', onKey, true)
    }
  }, [active])

  /** `onPointerDown` of a block handle. */
  const begin = (event: ReactPointerEvent<HTMLElement>, slot: CalendarSlot) => {
    if (event.button !== 0 || reschedule.isPending) return
    event.preventDefault()
    event.stopPropagation()
    const column = event.currentTarget.closest<HTMLElement>('[data-testid="grid-day"]')
    if (!column) return
    const top = column.getBoundingClientRect().top
    const pointerMinutes = bounds.first * 60 + ((event.clientY - top) / hourHeight) * 60
    const durationMinutes = slotMinutes(slot) || SLOT_MINUTES
    live.current = {
      slot,
      durationMinutes,
      grabMinutes: pointerMinutes - minutesOf(slot.start),
      originX: event.clientX,
      originY: event.clientY,
      moved: false,
      target: null,
    }
    document.body.style.cursor = 'grabbing'
    setDrag({ id: slot.id, durationMinutes, target: null })
  }

  return {
    drag,
    begin,
    /** The session whose drop is being saved. */
    pendingId: reschedule.isPending ? reschedule.variables.id : null,
  }
}
