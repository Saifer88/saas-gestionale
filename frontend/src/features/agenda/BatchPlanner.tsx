import { CalendarCheck, X } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { isApiRequestError } from '@/api/http'
import type { SessionDraft } from '@/api/types'
import { ConfirmDialog } from '@/components/app/ConfirmDialog'
import { ResponsiveSheet } from '@/components/app/ResponsiveSheet'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useLocale } from '@/i18n'
import { formatLongDay, formatTime, parseLocalDateTime } from '@/lib/dates'
import { batchStart, type BatchRow } from './domain/batch'
import { plusMinutesLocal } from './domain/suggestions'
import { useAgendaErrorMessage, useSaveSessionBatch } from './useAgenda'

interface BatchPlannerProps {
  draft: SessionDraft
  rows: BatchRow[]
  onRowsChange: (rows: BatchRow[]) => void
  onClose: () => void
  selectionMessage: string | null
}

export function BatchPlanner({ draft, rows, onRowsChange, onClose, selectionMessage }: BatchPlannerProps) {
  const { t } = useTranslation('agenda')
  const locale = useLocale()
  const [review, setReview] = useState(false)
  const [discard, setDiscard] = useState(false)
  const [error, setError] = useState<{ message: string; row?: BatchRow } | null>(null)
  const save = useSaveSessionBatch()
  const errorMessage = useAgendaErrorMessage()
  const heading = useRef<HTMLHeadingElement>(null)
  const errorRef = useRef<HTMLDivElement>(null)
  const id = useId()

  useEffect(() => {
    heading.current?.focus()
  }, [])
  useEffect(() => {
    if (error) errorRef.current?.focus()
  }, [error])

  const sorted = [...rows].sort((a, b) => a.start.localeCompare(b.start))
  const invalid = sorted.some((row) => !row.start || !parseLocalDateTime(row.start))
  const overlapping = !invalid && sorted.some((row, index) => {
    const next = sorted[index + 1]
    return next !== undefined && next.start < plusMinutesLocal(row.start, draft.durationMinutes)
  })
  const visibleError = error && (!error.row || rows.some(
    (row) => row.id === error.row?.id && row.start === error.row.start,
  )) ? error : null

  const submit = async () => {
    setError(null)
    try {
      const saved = await save.mutateAsync(sorted.map((row) => ({ ...draft, startDate: row.start })))
      onClose()
      toast.success(t('batch.saved', { count: saved.length }))
    } catch (failure) {
      const index = isApiRequestError(failure) && failure.code === 'SESSION_BATCH_ROW'
        ? Number(failure.details[0])
        : -1
      setError({ message: errorMessage(failure), row: sorted[index] })
    }
  }

  return (
    <>
      <div className="sticky top-[calc(var(--app-banner-height,0px)+env(safe-area-inset-top)+3.5rem)] z-30 mb-2 flex flex-wrap items-center gap-2 rounded-xl border bg-card p-3 shadow-card">
        <div className="mr-auto min-w-0">
          <h2 ref={heading} tabIndex={-1} className="font-semibold outline-none">{t('batch.start')}</h2>
          <p className="hidden text-sm text-muted-foreground lg:block">{t('batch.pick', { minutes: draft.durationMinutes })}</p>
          <p role="status" className="text-sm font-medium">{t('batch.selected', { count: rows.length })}</p>
          {selectionMessage && <p role="alert" className="text-sm text-destructive">{selectionMessage}</p>}
        </div>
        <Button variant="ghost" onClick={() => setDiscard(true)}>{t('batch.discard')}</Button>
        <Button disabled={rows.length === 0} onClick={() => setReview(true)}>{t('batch.review')}</Button>
        {rows.length > 0 && (
          <ul
            aria-label={t('batch.selectedList')}
            className="max-h-32 w-full divide-y overflow-y-auto overscroll-contain border-t text-sm lg:hidden"
          >
            {sorted.map(({ id: rowId, start }) => (
              <li key={rowId} className="px-1 py-2">
                {parseLocalDateTime(start) ? (
                  <time dateTime={start} className="flex justify-between gap-3">
                    <span>{formatLongDay(start, locale)}</span>
                    <span className="tabular shrink-0 font-medium">{formatTime(start)}</span>
                  </time>
                ) : (
                  <span className="text-muted-foreground">{t('batch.unspecifiedStart')}</span>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      <ResponsiveSheet
        open={review}
        onOpenChange={(open) => {
          if (!save.isPending) setReview(open)
        }}
        title={t('batch.reviewTitle')}
        description={t('batch.reviewHint')}
        cancelLabel={t('batch.back')}
        footer={
          <Button
            disabled={save.isPending || !rows.length || invalid || overlapping}
            onClick={() => void submit()}
          >
            <CalendarCheck aria-hidden="true" />
            {save.isPending ? t('editor.saving') : t('batch.schedule', { count: rows.length })}
          </Button>
        }
      >
        {overlapping && <p role="alert" className="mb-3 text-sm text-destructive">{t('batch.overlap')}</p>}
        {invalid && <p role="alert" className="mb-3 text-sm text-destructive">{t('batch.invalidStart')}</p>}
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
