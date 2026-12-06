import type { Expense, PaymentMethod } from '@/api/types'
import { FEE_SOURCE_KEY_PREFIX } from '@/features/expenses/domain/fees'
import { transactionFee } from '@/features/overview/domain/conversions'
import type { MockDb } from './db'

export const feeParams = {
  cardFeeBps: 140,
  cardFeeFixedCents: 10,
  stripeFeeBps: 150,
  stripeFeeFixedCents: 25,
}

export function receiptExpenses(db: MockDb): Expense[] {
  const rows: Expense[] = []
  const snapshots = new Map<string, Expense>()
  for (const e of db.expenses) {
    const key = e.sourceKey.toLowerCase()
    if (
      key.startsWith(`${FEE_SOURCE_KEY_PREFIX}package:`) ||
      key.startsWith(`${FEE_SOURCE_KEY_PREFIX}session:`)
    ) {
      if (!snapshots.has(key)) snapshots.set(key, e)
    } else rows.push(e)
  }
  function add(
    id: string,
    key: string,
    date: string,
    gross: number,
    method: PaymentMethod,
    origin: string,
  ) {
    if (gross <= 0 || (method !== 'CARD' && method !== 'STRIPE')) return
    const card = method === 'CARD'
    const sourceKey = `${FEE_SOURCE_KEY_PREFIX}${key}`.toLowerCase()
    rows.push({
      id: snapshots.get(sourceKey)?.id ?? id,
      sourceKey,
      name: `Commissione ${card ? 'Carta' : 'Stripe'} · ${origin}`,
      date,
      amountCents: card
        ? transactionFee(gross, feeParams.cardFeeBps, feeParams.cardFeeFixedCents)
        : transactionFee(gross, feeParams.stripeFeeBps, feeParams.stripeFeeFixedCents),
      kind: 'ONE_TIME',
      personal: false,
      taxPayment: false,
      endDate: null,
    })
  }
  for (const p of db.packages) {
    if (p.paid)
      add(p.id, `package:${p.id}`, p.purchasedOn, p.priceCents, p.paymentMethod, 'pacchetto')
  }
  const completed = new Map(
    db.sessions.filter((s) => s.status === 'COMPLETED').map((s) => [s.id, s.startDate]),
  )
  for (const p of db.participants) {
    const date = completed.get(p.sessionId)
    if (date && p.paid && p.packageId === null) {
      add(
        p.id,
        `session:${p.sessionId}:${p.clientId}`,
        date,
        p.priceCents,
        p.paymentMethod,
        'lezione',
      )
    }
  }
  return rows
}
