import { AlertTriangle, Trash2 } from 'lucide-react'
import { useEffect, useId, useRef, useState, type SyntheticEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { NetworkError } from '@/api/http'
import type { Expense, ExpenseDraft, ExpenseKind } from '@/api/types'
import { ResponsiveSheet } from '@/components/app/ResponsiveSheet'
import { SegmentedControl } from '@/components/app/SegmentedControl'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Field, FormSection } from '@/features/clients/form'
import { cn } from '@/lib/cn'
import { parseLocalDate, todayLocalDate } from '@/lib/dates'
import { editableMoney, tryParseMoney } from '@/lib/money'
import { useIsDesktop } from '@/lib/useMediaQuery'
import { useSearchParamSheet } from '@/lib/useSearchParamSheet'
import { isAutomaticFee } from './domain/fees'
import { useExpenses, useSaveExpense } from './useExpenses'

const FORM_ID = 'expense-editor-form'
/** Search param of the editor: `?spesa=new` or `?spesa=<id>`. */
export const EXPENSE_PARAM = 'spesa'

interface ExpenseFormValues {
  name: string
  amount: string
  kind: ExpenseKind
  category: 'OPERATIVE' | 'PERSONAL' | 'TAX'
  /** `YYYY-MM-DD` */
  day: string
  /** Recurring only: `never` ("mai") or an explicit last day. */
  endMode: 'never' | 'date'
  /** `YYYY-MM-DD`, meaningful when `endMode` is `date`. */
  endDay: string
}
type FieldErrors = Partial<Record<'name' | 'amount' | 'day' | 'endDay', string>>

function initialValues(expense: Expense | undefined): ExpenseFormValues {
  if (!expense) {
    return {
      name: '',
      amount: '',
      kind: 'ONE_TIME',
      category: 'OPERATIVE',
      day: todayLocalDate(),
      endMode: 'never',
      endDay: '',
    }
  }
  return {
    name: expense.name,
    amount: editableMoney(expense.amountCents),
    kind: expense.kind,
    category: expense.taxPayment ? 'TAX' : expense.personal ? 'PERSONAL' : 'OPERATIVE',
    day: expense.date.slice(0, 10),
    endMode: expense.endDate ? 'date' : 'never',
    endDay: expense.endDate ?? '',
  }
}

/** Time of day of the original date (kept on edit like the Swift DatePicker), else midnight. */
function timeOf(expense: Expense | undefined): string {
  const time = expense?.date.slice(11, 19) ?? ''
  return /^\d{2}:\d{2}:\d{2}$/.test(time) ? time : '00:00:00'
}

/**
 * Expense editor sheet (`?spesa=new` | `?spesa=<id>`): Swift `ExpenseEditor`. Name, amount
 * (Swift `Money.parse`), kind, date and the personal flag; PUT re-sends the `sourceKey`.
 */
export function ExpenseEditor({ onDelete }: { onDelete?: (expense: Expense) => void }) {
  const { t } = useTranslation(['expenses', 'common'])
  const isDesktop = useIsDesktop()
  const sheet = useSearchParamSheet(EXPENSE_PARAM)
  const expenses = useExpenses()
  const save = useSaveExpense()
  const [dirty, setDirty] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)

  const [session, setSession] = useState(sheet.session)
  if (session !== sheet.session) {
    setSession(sheet.session)
    setDirty(false)
    setSubmitError(null)
  }

  const target = sheet.current
  const mode = target === 'new' ? 'new' : 'edit'
  const existing = mode === 'edit' ? expenses.data?.find((e) => e.id === target) : undefined
  const unavailable =
    mode === 'edit' &&
    (expenses.isError || (expenses.isSuccess && (!existing || isAutomaticFee(existing))))
  const ready = mode === 'new' || !!existing

  const submit = async (draft: ExpenseDraft) => {
    setSubmitError(null)
    try {
      await save.mutateAsync({ id: existing?.id ?? null, draft })
      setDirty(false)
      // No success toast (Swift has none): the row appearing/updating is the feedback, and a
      // top toast would cover the "+" button on phones.
      sheet.close()
    } catch (error) {
      setSubmitError(
        error instanceof NetworkError ? t('common:errors.network') : t('common:errors.generic'),
      )
    }
  }

  let content
  if (unavailable) {
    content = (
      <p role="alert" className="flex items-start gap-2 text-[0.9375rem] text-destructive">
        <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        {t('editor.unavailable')}
      </p>
    )
  } else if (!ready) {
    content = (
      <div role="status" aria-live="polite">
        <span className="sr-only">{t('common:status.loading')}</span>
        <Skeleton className="h-72 w-full rounded-2xl" />
      </div>
    )
  } else {
    content = (
      <>
        <ExpenseEditorForm
          key={`${target}-${sheet.session}`}
          expense={existing}
          submitError={submitError}
          onDirtyChange={setDirty}
          onSubmit={(draft) => void submit(draft)}
        />
        {existing && onDelete && (
          <Button
            type="button"
            variant="outline"
            className="mt-6 w-full border-destructive/40 text-destructive hover:bg-destructive/5 hover:text-destructive sm:w-auto"
            disabled={save.isPending}
            onClick={() => {
              sheet.close()
              onDelete(existing)
            }}
          >
            <Trash2 aria-hidden="true" />
            {t('list.delete')}
          </Button>
        )}
      </>
    )
  }

  return (
    <ResponsiveSheet
      reveal={mode !== 'edit'}
      open={sheet.isOpen}
      onOpenChange={(next) => {
        if (!next) sheet.close()
      }}
      title={mode === 'edit' ? t('editor.editTitle') : t('editor.newTitle')}
      description={t('editor.description')}
      dirty={dirty}
      action={
        <Button
          type="submit"
          form={FORM_ID}
          disabled={save.isPending || !ready || unavailable}
          variant={isDesktop ? 'default' : 'ghost'}
          className={cn(!isDesktop && 'px-3 font-semibold text-link')}
        >
          {save.isPending ? t('common:actions.saving') : t('common:actions.save')}
        </Button>
      }
    >
      {content}
    </ResponsiveSheet>
  )
}

interface ExpenseEditorFormProps {
  expense: Expense | undefined
  submitError: string | null
  onDirtyChange: (dirty: boolean) => void
  onSubmit: (draft: ExpenseDraft) => void
}

function ExpenseEditorForm({
  expense,
  submitError,
  onDirtyChange,
  onSubmit,
}: ExpenseEditorFormProps) {
  const { t } = useTranslation(['expenses', 'common'])
  const id = useId()
  const ids = {
    name: `${id}-name`,
    nameError: `${id}-name-error`,
    amount: `${id}-amount`,
    amountError: `${id}-amount-error`,
    kind: `${id}-kind`,
    category: `${id}-category`,
    day: `${id}-day`,
    dayError: `${id}-day-error`,
    end: `${id}-end`,
    endDay: `${id}-end-day`,
    endDayError: `${id}-end-day-error`,
    footer: `${id}-footer`,
  }
  const [initial] = useState(() => initialValues(expense))
  const [values, setValues] = useState(initial)
  const [errors, setErrors] = useState<FieldErrors>({})
  const nameRef = useRef<HTMLInputElement>(null)
  const amountRef = useRef<HTMLInputElement>(null)
  const dayRef = useRef<HTMLInputElement>(null)
  const endDayRef = useRef<HTMLInputElement>(null)

  const dirty = (Object.keys(initial) as (keyof ExpenseFormValues)[]).some(
    (key) => initial[key] !== values[key],
  )
  useEffect(() => {
    onDirtyChange(dirty)
  }, [dirty, onDirtyChange])

  const set = <K extends keyof ExpenseFormValues>(key: K, value: ExpenseFormValues[K]) => {
    setValues((prev) => ({ ...prev, [key]: value }))
    if (key === 'name' || key === 'amount' || key === 'day' || key === 'endDay') {
      setErrors((prev) => ({ ...prev, [key]: undefined }))
    }
  }

  const handleSubmit = (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault()
    const amountCents = tryParseMoney(values.amount)
    const hasEnd = values.kind === 'RECURRING' && values.endMode === 'date'
    const endParsed = hasEnd ? parseLocalDate(values.endDay) : null
    const startParsed = parseLocalDate(values.day)
    const next: FieldErrors = {
      name: values.name.trim() ? undefined : t('editor.validation.missingName'),
      amount: amountCents === null ? t('editor.validation.invalidAmount') : undefined,
      day: startParsed ? undefined : t('editor.validation.invalidDate'),
      endDay: !hasEnd
        ? undefined
        : !endParsed
          ? t('editor.validation.invalidDate')
          : startParsed && endParsed < startParsed
            ? t('editor.validation.endBeforeStart')
            : undefined,
    }
    setErrors(next)
    if (next.name) {
      nameRef.current?.focus()
      return
    }
    if (next.amount || amountCents === null) {
      amountRef.current?.focus()
      return
    }
    if (next.day) {
      dayRef.current?.focus()
      return
    }
    if (next.endDay) {
      endDayRef.current?.focus()
      return
    }
    onSubmit({
      name: values.name.trim(),
      amountCents,
      kind: values.kind,
      date: `${values.day}T${timeOf(expense)}`,
      personal: values.category === 'PERSONAL',
      taxPayment: values.category === 'TAX',
      sourceKey: expense?.sourceKey ?? '',
      endDate: values.kind === 'RECURRING' && values.endMode === 'date' ? values.endDay : null,
    })
  }

  const kindOptions = [
    { value: 'ONE_TIME', label: t('editor.kinds.ONE_TIME') },
    { value: 'RECURRING', label: t('editor.kinds.RECURRING') },
  ] as const satisfies readonly { value: ExpenseKind; label: string }[]

  const categoryOptions = [
    { value: 'OPERATIVE', label: t('editor.categories.OPERATIVE') },
    { value: 'PERSONAL', label: t('editor.categories.PERSONAL') },
    { value: 'TAX', label: t('editor.categories.TAX') },
  ] as const satisfies readonly { value: ExpenseFormValues['category']; label: string }[]

  const endOptions = [
    { value: 'never', label: t('editor.end.never') },
    { value: 'date', label: t('editor.end.until') },
  ] as const satisfies readonly { value: ExpenseFormValues['endMode']; label: string }[]
  return (
    <form id={FORM_ID} noValidate onSubmit={handleSubmit} className="space-y-6">
      {submitError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-2xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-[0.9375rem]"
        >
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden="true" />
          <div>
            <p className="font-semibold">{t('editor.saveFailedTitle')}</p>
            <p className="text-muted-foreground">{submitError}</p>
          </div>
        </div>
      )}
      <FormSection
        footer={
          <span id={ids.footer}>
            <span className="block">
              {values.category === 'TAX'
                ? t('editor.footers.taxPayment')
                : t(`editor.footers.${values.kind}`)}
            </span>
            {values.category === 'PERSONAL' && (
              <span className="mt-1 block font-medium text-warning">
                {t('editor.footers.personal')}
              </span>
            )}
          </span>
        }
      >
        <Field
          label={t('editor.fields.name')}
          htmlFor={ids.name}
          error={errors.name}
          errorId={ids.nameError}
        >
          <Input
            ref={nameRef}
            id={ids.name}
            value={values.name}
            autoComplete="off"
            autoCapitalize="sentences"
            enterKeyHint="next"
            aria-invalid={!!errors.name}
            aria-describedby={errors.name ? ids.nameError : undefined}
            onChange={(event) => {
              set('name', event.target.value)
            }}
          />
        </Field>
        <Field
          label={t('editor.fields.amount')}
          htmlFor={ids.amount}
          error={errors.amount}
          errorId={ids.amountError}
        >
          <Input
            ref={amountRef}
            id={ids.amount}
            value={values.amount}
            inputMode="decimal"
            autoComplete="off"
            enterKeyHint="done"
            placeholder={t('editor.amountPlaceholder')}
            className="tabular"
            aria-invalid={!!errors.amount}
            aria-describedby={errors.amount ? ids.amountError : undefined}
            onChange={(event) => {
              set('amount', event.target.value)
            }}
          />
        </Field>
        <div className="space-y-2 px-4 py-3">
          <p id={ids.category} className="text-sm leading-snug font-medium">
            {t('editor.fields.category')}
          </p>
          <SegmentedControl
            value={values.category}
            onValueChange={(category) => {
              setValues((prev) => ({
                ...prev,
                category,
                ...(category === 'TAX' && {
                  kind: 'ONE_TIME',
                  endMode: 'never',
                  endDay: '',
                }),
              }))
            }}
            options={categoryOptions}
            aria-labelledby={ids.category}
          />
        </div>
        <div className="space-y-2 px-4 py-3">
          <p id={ids.kind} className="text-sm leading-snug font-medium">
            {t('editor.fields.kind')}
          </p>
          {values.category === 'TAX' ? (
            <p className="min-h-11 rounded-lg bg-muted px-3 py-3 text-sm">
              {t('editor.kinds.ONE_TIME')}
            </p>
          ) : (
            <SegmentedControl
              value={values.kind}
              onValueChange={(kind) => {
                set('kind', kind)
              }}
              options={kindOptions}
              aria-labelledby={ids.kind}
              aria-describedby={ids.footer}
            />
          )}
        </div>
        <Field
          label={
            values.kind === 'RECURRING' ? t('editor.fields.activeFrom') : t('editor.fields.date')
          }
          htmlFor={ids.day}
          error={errors.day}
          errorId={ids.dayError}
        >
          <Input
            ref={dayRef}
            id={ids.day}
            type="date"
            value={values.day}
            required
            aria-invalid={!!errors.day}
            aria-describedby={errors.day ? ids.dayError : undefined}
            onChange={(event) => {
              set('day', event.target.value)
            }}
          />
        </Field>
        {values.kind === 'RECURRING' && (
          <>
            <div className="space-y-2 px-4 py-3">
              <p id={ids.end} className="text-sm leading-snug font-medium">
                {t('editor.fields.end')}
              </p>
              <SegmentedControl
                value={values.endMode}
                onValueChange={(endMode) => {
                  setValues((prev) => ({
                    ...prev,
                    endMode,
                    endDay: endMode === 'date' && !prev.endDay ? prev.day : prev.endDay,
                  }))
                  setErrors((prev) => ({ ...prev, endDay: undefined }))
                }}
                options={endOptions}
                aria-labelledby={ids.end}
              />
            </div>
            {values.endMode === 'date' && (
              <Field
                label={t('editor.fields.endDate')}
                htmlFor={ids.endDay}
                error={errors.endDay}
                errorId={ids.endDayError}
              >
                <Input
                  ref={endDayRef}
                  id={ids.endDay}
                  type="date"
                  value={values.endDay}
                  required
                  aria-invalid={!!errors.endDay}
                  aria-describedby={errors.endDay ? ids.endDayError : undefined}
                  onChange={(event) => {
                    set('endDay', event.target.value)
                  }}
                />
              </Field>
            )}
          </>
        )}
      </FormSection>
    </form>
  )
}
