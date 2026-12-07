import { ChevronDown } from 'lucide-react'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { ConversionParams, Overview } from '@/api/types'
import { InfoTip, type TipRow } from '@/components/app/InfoTip'
import { MoneyText } from '@/components/app/MoneyText'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/cn'
import { tryParseMoney } from '@/lib/money'
import { useIsDesktop } from '@/lib/useMediaQuery'
import { cardSteps, stripeSteps, whiteSteps, type ConversionSteps } from './domain/conversions'
import { CARD, SectionTitle } from './parts'

type ColumnKey = 'white' | 'card' | 'stripe'
type Translate = (key: string, options?: Record<string, unknown>) => string

/** `400` bps → `"4%"`, `2607` → `"26,07%"`. Not an amount: plain text. */
function percent(bps: number): string {
  return `${String(bps / 100).replace('.', ',')}%`
}

const money = (cents: number) => <MoneyText cents={cents} peek={false} />

/** T1–T3 (Swift `whiteFormula`/`cardFormula`/`stripeFormula`): the formula of a column. */
function formulaRows(column: ColumnKey, params: ConversionParams, t: Translate): TipRow[] {
  const rows: TipRow[] = [
    { label: t('tip.gross') },
    {
      op: '−',
      label: t('tip.rivalsa'),
      value: t('tip.formula.rivalsa', { rate: percent(params.rivalsaBps) }),
    },
    {
      op: '×',
      label: t('tip.formula.taxableName'),
      value: t('tip.formula.taxable', { rate: percent(params.coefficientBps) }),
    },
    {
      op: '−',
      label: t('tip.inps'),
      value: t('tip.formula.inps', { rate: percent(params.inpsRateBps) }),
    },
    {
      op: '−',
      label: t('tip.tax'),
      value: t('tip.formula.tax', { rate: percent(params.taxRateBps) }),
    },
  ]
  if (column !== 'white') {
    const bps = column === 'card' ? params.cardFeeBps : params.stripeFeeBps
    const fixed = column === 'card' ? params.cardFeeFixedCents : params.stripeFeeFixedCents
    rows.push({
      op: '−',
      label: t(column === 'card' ? 'tip.cardFee' : 'tip.stripeFee'),
      value: (
        <>
          {t('tip.formula.fee', { rate: percent(bps) })} {money(fixed)}
        </>
      ),
    })
  }
  return rows
}

/** T4–T6 (Swift `whiteSteps`/`cardSteps`/`stripeSteps`): the steps with real amounts. */
function stepRows(column: ColumnKey, steps: ConversionSteps, t: Translate): TipRow[] {
  const rows: TipRow[] = [
    { label: t('tip.gross'), value: money(steps.gross) },
    { op: '−', label: t('tip.rivalsa'), value: money(steps.rivalsa) },
    { op: '×', label: t('tip.taxable'), value: money(steps.taxable) },
    { op: '−', label: t('tip.inps'), value: money(steps.inps) },
    { op: '−', label: t('tip.tax'), value: money(steps.tax) },
  ]
  if (column !== 'white') {
    rows.push({
      op: '−',
      label: t(column === 'card' ? 'tip.cardFee' : 'tip.stripeFee'),
      value: money(steps.fee),
    })
  }
  rows.push({ op: '=', label: t('tip.result'), value: money(steps.result) })
  return rows
}

const compute: Record<ColumnKey, (gross: number, params: ConversionParams) => ConversionSteps> = {
  white: (gross, params) => ({ ...whiteSteps(gross, params), fee: 0 }),
  card: cardSteps,
  stripe: stripeSteps,
}

function ResultCell({
  column,
  gross,
  params,
  t,
  rowId,
}: {
  column: ColumnKey
  gross: number
  params: ConversionParams
  t: Translate
  rowId: string
}) {
  const steps = compute[column](gross, params)
  const name = t(`conversions.${column}`)
  return (
    <td className="px-1 py-1 sm:px-1.5 text-right" data-testid={`conversion-${rowId}-${column}`}>
      {gross > 0 ? (
        <InfoTip
          label={t('tip.triggerLabel', { name })}
          title={t('tip.title', { name })}
          rows={stepRows(column, steps, t)}
        >
          <MoneyText cents={steps.result} peek={false} />
        </InfoTip>
      ) : (
        <span aria-hidden="true" className="text-muted-foreground">
          —
        </span>
      )}
    </td>
  )
}

/**
 * Conversioni (Swift `conversionsCard`): fixed gross amounts and a free input converted to
 * cash / white / card / Stripe. A calculator rather than a status figure: collapsed on phones,
 * open on desktop. The columns and cells explain their calculation (T1–T6).
 */
export function ConversionsCard({ conversions }: { conversions: Overview['conversions'] }) {
  const { t: translate } = useTranslation('overview')
  const t = translate as Translate
  const isDesktop = useIsDesktop()
  const [open, setOpen] = useState(isDesktop)
  const [text, setText] = useState('')
  const panelId = useId()
  const inputId = useId()
  const { params, rows } = conversions
  const parsed = text.trim() === '' ? 0 : tryParseMoney(text)
  const invalid = parsed === null
  const custom = parsed ?? 0

  const columns: ColumnKey[] = ['white', 'card', 'stripe']

  return (
    <section aria-labelledby="overview-conversions-title" data-testid="overview-conversions">
      <SectionTitle
        id="overview-conversions-title"
        trailing={<span className="text-sm text-muted-foreground">{t('conversions.scope')}</span>}
        help={{ title: t('conversions.helpTitle'), description: t('conversions.footer') }}
      >
        {t('conversions.title')}
      </SectionTitle>
      <div className={cn(CARD, 'overflow-hidden')}>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          data-testid="conversions-toggle"
          onClick={() => {
            setOpen((value) => !value)
          }}
          className="pressable flex min-h-12 w-full items-center justify-between gap-3 px-4 text-left text-[0.9375rem] font-medium outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
        >
          <span>{open ? t('conversions.hide') : t('conversions.show')}</span>
          <ChevronDown
            className={cn(
              'size-5 text-muted-foreground transition-transform duration-150 motion-reduce:transition-none',
              open && 'rotate-180',
            )}
            aria-hidden="true"
          />
        </button>
        <div id={panelId} hidden={!open}>
          {open && (
            <div className="border-t px-2 py-2">
              <div className="px-1.5 pb-3">
                <label htmlFor={inputId} className="block text-sm font-medium">
                  {t('conversions.customLabel')}
                </label>
                <Input
                  id={inputId}
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  value={text}
                  aria-invalid={invalid || undefined}
                  aria-describedby={`${inputId}-hint`}
                  className="mt-1 max-w-56"
                  onChange={(event) => {
                    setText(event.target.value)
                  }}
                />
                <p id={`${inputId}-hint`} className="pt-1 text-sm text-muted-foreground">
                  {t('conversions.customHint')}
                </p>
              </div>
              {/* Scrolls sideways only on very narrow screens; its cells are buttons (keyboard reachable). */}
              <div className="overflow-x-auto rounded-lg">
                <table className="w-full border-collapse text-xs min-[400px]:text-[0.8125rem] sm:text-sm">
                  <caption className="sr-only">{t('conversions.caption')}</caption>
                  <thead>
                    <tr className="text-left text-xs text-muted-foreground">
                      <th scope="col" className="px-1 py-1.5 sm:px-1.5 font-medium">
                        {t('conversions.gross')}
                      </th>
                      <th scope="col" className="px-1 py-1.5 sm:px-1.5 text-right font-medium">
                        {t('conversions.cash')}
                      </th>
                      {columns.map((column) => (
                        <th
                          key={column}
                          scope="col"
                          className="px-1 py-1.5 sm:px-1.5 text-right font-medium"
                        >
                          <span className="inline-flex items-center gap-0.5">
                            {t(`conversions.${column}`)}
                            <InfoTip
                              testId={`conversion-${column}-info`}
                              label={t('tip.triggerLabel', { name: t(`conversions.${column}`) })}
                              title={t('tip.title', { name: t(`conversions.${column}`) })}
                              rows={formulaRows(column, params, t)}
                            />
                          </span>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {rows.map((row) => (
                      <tr key={row.grossCents} data-testid="conversion-row">
                        <th scope="row" className="px-1 py-2 sm:px-1.5 text-left font-medium">
                          <MoneyText cents={row.grossCents} />
                        </th>
                        <td className="px-1 py-2 sm:px-1.5 text-right">
                          <MoneyText cents={row.cashCents} />
                        </td>
                        {columns.map((column) => (
                          <ResultCell
                            key={column}
                            column={column}
                            gross={row.grossCents}
                            params={params}
                            t={t}
                            rowId={String(row.grossCents)}
                          />
                        ))}
                      </tr>
                    ))}
                    <tr data-testid="conversion-custom">
                      <th scope="row" className="px-1 py-2 text-left font-medium sm:px-1.5">
                        <span className="sr-only">{t('conversions.customRow')} </span>
                        {custom > 0 ? (
                          <MoneyText cents={custom} />
                        ) : (
                          <span aria-hidden="true" className="text-muted-foreground">
                            —
                          </span>
                        )}
                      </th>
                      <td className="px-1 py-2 text-right sm:px-1.5">
                        {custom > 0 ? (
                          <MoneyText cents={custom} />
                        ) : (
                          <span aria-hidden="true" className="text-muted-foreground">
                            —
                          </span>
                        )}
                      </td>
                      {columns.map((column) => (
                        <ResultCell
                          key={column}
                          column={column}
                          gross={custom}
                          params={params}
                          t={t}
                          rowId="custom"
                        />
                      ))}
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  )
}
