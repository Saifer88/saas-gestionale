import { CalendarCheck, ListChecks, X } from 'lucide-react'
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { isApiRequestError } from '@/api/http'
import type { LessonPackage, SessionDetail, SessionDraft, Uuid } from '@/api/types'
import { ConfirmDialog } from '@/components/app/ConfirmDialog'
import { ResponsiveSheet } from '@/components/app/ResponsiveSheet'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { WarningTriangle } from '@/features/alerts/AlertMarker'
import { allocateLessons } from '@/features/packages/domain/status'
import { PackageRenewal } from '@/features/packages/PackageRenewal'
import { usePackages } from '@/features/packages/usePackages'
import { useLocale } from '@/i18n'
import { formatLongDay, formatTime, parseLocalDateTime } from '@/lib/dates'
import { batchStart, type BatchRow } from './domain/batch'
import { plusMinutesLocal } from './domain/suggestions'
import { useAgendaErrorMessage, useAgendaLookups, useSaveSessionBatch } from './useAgenda'

interface BatchPlannerProps {
  draft: SessionDraft
  rows: BatchRow[]
  onRowsChange: (rows: BatchRow[]) => void
  onClose: () => void
  /** The appointments just created (e.g. to offer WhatsApp reminders). */
  onSaved?: (sessions: SessionDetail[]) => void
  selectionMessage: string | null
  children: ReactNode
}

export function BatchPlanner({ draft, rows, onRowsChange, onClose, onSaved, selectionMessage, children }: BatchPlannerProps) {
  const { t } = useTranslation('agenda')
  const locale = useLocale()
  const [review, setReview] = useState(false)
  const [discard, setDiscard] = useState(false)
  const [error, setError] = useState<{ message: string; row?: BatchRow } | null>(null)
  const save = useSaveSessionBatch()
  const errorMessage = useAgendaErrorMessage()
  const packages = usePackages()
  const lookups = useAgendaLookups()
  /** Renewals created while planning, by participant index (used after its package). */
  const [renewals, setRenewals] = useState<Record<number, LessonPackage[]>>({})
  const heading = useRef<HTMLParagraphElement>(null)
  const errorRef = useRef<HTMLDivElement>(null)
  const plannerRef = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const id = useId()

  useEffect(() => {
    heading.current?.focus({ preventScroll: true })
  }, [])
  useEffect(() => {
    if (error) errorRef.current?.focus()
  }, [error])
  useLayoutEffect(() => {
    const planner = plannerRef.current
    const list = listRef.current
    if (!planner) return
    if (!list) {
      planner.style.setProperty('--batch-list-height', '0px')
      return
    }
    const measure = () => {
      planner.style.setProperty('--batch-list-height', `${list.getBoundingClientRect().height + 8}px`)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(list)
    return () => observer.disconnect()
  }, [rows.length])

  const sorted = rows.toSorted((a, b) => a.start.localeCompare(b.start))
  const invalid = sorted.some((row) => !row.start || !parseLocalDateTime(row.start))
  const overlapping = !invalid && sorted.some((row, index) => {
    const next = sorted[index + 1]
    return next !== undefined && next.start < plusMinutesLocal(row.start, draft.durationMinutes)
  })
  const starts = sorted.map((row) => row.start)
  // Per participant with a package: which package pays for each lesson (sorted order).
  const coverage = (draft.participants ?? []).map((participant, index) => {
    const own = participant.packageId
      ? packages.data?.find((pkg) => pkg.id === participant.packageId)
      : undefined
    if (!own) return null
    const latest = (pkg: LessonPackage) => packages.data?.find((p) => p.id === pkg.id) ?? pkg
    const chain = [own, ...(renewals[index] ?? []).map(latest)]
    const assigned = invalid ? starts.map(() => own.id) : allocateLessons(starts, chain)
    return {
      index,
      clientId: participant.clientId,
      own,
      last: chain[chain.length - 1] ?? own,
      assigned,
      missing: assigned.filter((id) => id === null).length,
    }
  })
  const shortages = coverage.filter(
    (item): item is NonNullable<typeof item> => item !== null && item.missing > 0,
  )
  const rowPackage = (row: BatchRow, participantIndex: number): Uuid | null | undefined => {
    const item = coverage[participantIndex]
    const position = sorted.findIndex((candidate) => candidate.id === row.id)
    return item ? item.assigned[position] : undefined
  }
  const rowNote = (row: BatchRow) => {
    const notes = coverage.flatMap((item) => {
      if (!item) return []
      const assigned = rowPackage(row, item.index)
      return assigned === null ? ['uncovered'] : assigned !== item.own.id ? ['renewed'] : []
    })
    return notes.includes('uncovered') ? 'uncovered' : notes.includes('renewed') ? 'renewed' : null
  }

  const visibleError = error && (!error.row || rows.some(
    (row) => row.id === error.row?.id && row.start === error.row.start,
  )) ? error : null

  const submit = async () => {
    setError(null)
    try {
      const saved = await save.mutateAsync(
        sorted.map((row) => ({
          ...draft,
          startDate: row.start,
          participants: draft.participants?.map((participant, index) => ({
            ...participant,
            // Not covered: keep the chosen package (same as before the renewal offer).
            packageId: rowPackage(row, index) ?? participant.packageId,
          })),
        })),
      )
      onClose()
      toast.success(t('batch.saved', { count: saved.length }))
      onSaved?.(saved)
    } catch (failure) {
      const index = isApiRequestError(failure) && failure.code === 'SESSION_BATCH_ROW'
        ? Number(failure.details[0])
        : -1
      setError({ message: errorMessage(failure), row: sorted[index] })
    }
  }

  return (
    <>
      <div ref={plannerRef}>
      {rows.length > 0 && (
        <div ref={listRef} data-testid="batch-planner" className="sticky top-[calc(var(--app-banner-height,0px)+env(safe-area-inset-top)+3.5rem)] z-40 mb-2 rounded-xl border bg-card p-2 shadow-card">
          <div className="flex items-center gap-1 text-xs font-medium text-muted-foreground">
            <ListChecks className="size-4" aria-hidden="true" />
            <span>{t('batch.selectedList')}</span>
          </div>
          <ul
            aria-label={t('batch.selectedList')}
            className="grid grid-cols-2 gap-x-1 text-xs"
          >
            {sorted.map(({ id: rowId, start }) => {
              const date = parseLocalDateTime(start)
              return (
                <li key={rowId} className="flex min-w-0 items-center gap-1 pl-1">
                  {date ? (
                    <time dateTime={start} className="grid min-w-0 flex-1 grid-cols-2 gap-1">
                      <span>{new Intl.DateTimeFormat(locale, { weekday: 'short', day: 'numeric' }).format(date)}</span>
                      <span className="tabular font-semibold">{formatTime(start)}</span>
                    </time>
                  ) : (
                    <span className="flex-1 text-muted-foreground">{t('batch.unspecifiedStart')}</span>
                  )}
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-9 shrink-0"
                    aria-label={t('batch.removeSelected', { day: formatLongDay(start, locale), time: formatTime(start) })}
                    onClick={() => onRowsChange(rows.filter((row) => row.id !== rowId))}
                  >
                    <X aria-hidden="true" />
                  </Button>
                </li>
              )
            })}
          </ul>
        </div>
      )}
      {children}
      <div
        data-testid="batch-actions"
        className="sticky bottom-[calc(var(--tabbar-height)+env(safe-area-inset-bottom))] z-40 mt-2 rounded-xl border bg-card p-2 shadow-card lg:bottom-0"
      >
        <div className="flex items-center gap-1">
          <p ref={heading} tabIndex={-1} role="status" className="mr-auto min-w-0 text-sm font-semibold outline-none">{t('batch.selected', { count: rows.length })}</p>
          <Button size="sm" variant="ghost" onClick={() => setDiscard(true)}>{t('batch.discardShort')}</Button>
          <Button size="sm" disabled={rows.length === 0} onClick={() => setReview(true)}>{t('batch.review')}</Button>
        </div>
        {selectionMessage && <p role="alert" className="text-sm text-destructive">{selectionMessage}</p>}
        {shortages.length > 0 && (
          <p data-testid="batch-package-shortage" className="mt-1 flex items-start gap-1.5 text-sm">
            <WarningTriangle className="mt-0.5 size-4" />
            {t('batch.packageShortageBar')}
          </p>
        )}
      </div>
      </div>

      <ResponsiveSheet
        open={review}
        onOpenChange={(open) => {
          if (!save.isPending) setReview(open)
        }}
        title={t('batch.reviewTitle')}
        description={t('batch.reviewHint')}
        cancelLabel={t('batch.discardShort')}
        onCancel={() => {
          if (!save.isPending) {
            setReview(false)
            setDiscard(true)
          }
        }}
        footer={
          <Button
            disabled={save.isPending || !rows.length || invalid || overlapping}
            onClick={() => void submit()}
          >
            <CalendarCheck aria-hidden="true" />
            {save.isPending ? t('editor.saving') : t('batch.review')}
          </Button>
        }
      >
        {overlapping && <p role="alert" className="mb-3 text-sm text-destructive">{t('batch.overlap')}</p>}
        {invalid && <p role="alert" className="mb-3 text-sm text-destructive">{t('batch.invalidStart')}</p>}
        {shortages.map((item) => (
          <PackageRenewal
            key={item.index}
            pkg={item.last}
            clientName={lookups.clientName(item.clientId)}
            serviceName={lookups.agendaServiceName(item.last.serviceId)}
            disabled={save.isPending}
            message={t('batch.packageShortage', {
              name: lookups.clientName(item.clientId),
              count: item.missing,
              selected: rows.length,
            })}
            confirmHint={t('batch.packageRenewalHint')}
            onCreated={(created) =>
              setRenewals((current) => ({
                ...current,
                [item.index]: [...(current[item.index] ?? []), created],
              }))
            }
          />
        ))}
        {visibleError && !visibleError.row && (
          <div role="alert" ref={errorRef} tabIndex={-1} className="mb-3 text-sm text-destructive">
            {visibleError.message}
          </div>
        )}
        <ol className="space-y-3">
          {rows.map((row, index) => {
            const inputId = `${id}-${row.id}`
            const rowError = visibleError?.row?.id === row.id ? visibleError.message : null
            return (
              <li key={row.id} className="space-y-1 rounded-xl border p-3">
                <label htmlFor={inputId} className="text-sm font-medium">{t('batch.lesson', { number: index + 1 })}</label>
                <div className="flex items-center gap-2">
                  <Input
                    id={inputId}
                    type="datetime-local"
                    className="min-w-0 flex-1"
                    value={row.start.slice(0, 16)}
                    disabled={save.isPending}
                    aria-invalid={rowError ? true : undefined}
                    aria-describedby={rowError ? `${inputId}-error` : undefined}
                    onChange={(event) => {
                      const value = event.target.value
                      onRowsChange(rows.map((item) =>
                        item.id === row.id ? { ...item, start: value ? batchStart(value) : '' } : item,
                      ))
                    }}
                  />
                  <Button
                    variant="ghost"
                    size="icon"
                    disabled={save.isPending}
                    aria-label={t('batch.remove', { number: index + 1 })}
                    onClick={() => onRowsChange(rows.filter((item) => item.id !== row.id))}
                  >
                    <X aria-hidden="true" />
                  </Button>
                </div>
                {rowNote(row) && (
                  <p
                    data-testid="batch-row-package"
                    className="flex items-center gap-1.5 text-xs text-muted-foreground"
                  >
                    {rowNote(row) === 'uncovered' && <WarningTriangle className="size-3.5" />}
                    {t(rowNote(row) === 'uncovered' ? 'batch.rowUncovered' : 'batch.rowNewPackage')}
                  </p>
                )}
                {rowError && (
                  <div id={`${inputId}-error`} role="alert" ref={errorRef} tabIndex={-1} className="text-sm text-destructive">
                    {rowError}
                  </div>
                )}
              </li>
            )
          })}
        </ol>
      </ResponsiveSheet>
      <ConfirmDialog
        open={discard}
        onOpenChange={setDiscard}
        title={t('batch.discardTitle')}
        description={t('batch.discardHint')}
        confirmLabel={t('batch.discard')}
        destructive
        onConfirm={onClose}
      />
    </>
  )
}
