import { UserMinus } from 'lucide-react'
import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import type { LessonPackage, LocalDateTime, PaymentMethod, ServiceRate, Uuid } from '@/api/types'
import { ClientCombobox } from '@/components/app/ClientCombobox'
import { SegmentedControl } from '@/components/app/SegmentedControl'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Field, FormSection, FormSelect } from '@/features/clients/form'
import { compatiblePackages, packageLabel } from '@/features/packages/domain/status'
import { tryParseMoney } from '@/lib/money'
import { useAmountFormatter } from '@/privacy/usePrivacy'
import { withPrice, withRate, type ParticipantValues } from './domain/draft'
import { defaultsToBlack } from './domain/payment'

interface BillingProps {
  participant: ParticipantValues
  onChange: (next: ParticipantValues) => void
  serviceId: Uuid | null
  /** Rates of the session service (Swift `tariffOptions`). */
  rates: readonly ServiceRate[]
  packages: readonly LessonPackage[]
  /** Session start used for the package rules (`null` while the inputs are invalid). */
  start: LocalDateTime | null
  /** Session payment method: the Bianco/Nero default until the user chooses explicitly. */
  paymentMethod: PaymentMethod
  priceError?: string
  disabled?: boolean
}

/**
 * Swift billing rows of a participant: "Pacchetto in uso" (No + only the packages that can pay
 * for this session), "Tariffa" when no package is used, "Prezzo concordato (€)" (disabled with
 * a package, Swift).
 */
export function ParticipantBilling({
  participant,
  onChange,
  serviceId,
  rates,
  packages,
  start,
  paymentMethod,
  priceError,
  disabled = false,
}: BillingProps) {
  const { t } = useTranslation('agenda')
  const formatAmount = useAmountFormatter()
  const id = useId()
  const black = participant.black ?? defaultsToBlack(paymentMethod)
  const options = compatiblePackages({
    packages,
    clientId: participant.clientId,
    serviceId,
    at: start ?? new Date(),
    selectedId: participant.packageId,
  })
  const packageHint = !serviceId
    ? t('editor.hints.packageNeedsService')
    : options.length === 0
      ? t('editor.hints.noPackages')
      : undefined

  return (
    <>
      <Field
        label={t('editor.fields.package')}
        htmlFor={`${id}-package`}
        hint={packageHint ? <span id={`${id}-package-hint`}>{packageHint}</span> : undefined}
      >
        <FormSelect
          id={`${id}-package`}
          value={participant.packageId ?? ''}
          disabled={disabled || (!serviceId && !participant.packageId)}
          aria-describedby={packageHint ? `${id}-package-hint` : undefined}
          data-testid="package-select"
          onChange={(event) => {
            const packageId = event.target.value || null
            const next = { ...participant, packageId }
            // Back to a direct payer: a zero price (package) returns to the rate price.
            const rate = rates.find((r) => r.id === next.rateId) ?? rates[0]
            onChange(
              packageId === null && rate && (tryParseMoney(next.price) ?? 0) === 0
                ? withRate(next, rate.id, rates)
                : next,
            )
          }}
        >
          <option value="">{t('editor.fields.noPackage')}</option>
          {options.map((pkg) => (
            <option key={pkg.id} value={pkg.id}>
              {packageLabel(pkg, formatAmount)}
            </option>
          ))}
        </FormSelect>
      </Field>
      {rates.length > 0 && participant.packageId === null && (
        <Field label={t('editor.fields.rate')} htmlFor={`${id}-rate`}>
          <FormSelect
            id={`${id}-rate`}
            value={participant.rateId ?? ''}
            disabled={disabled}
            onChange={(event) => {
              onChange(withRate(participant, event.target.value || null, rates))
            }}
          >
            <option value="">{t('editor.fields.customPrice')}</option>
            {rates.map((rate) => (
              <option key={rate.id} value={rate.id}>
                {`${rate.name} · ${formatAmount(rate.priceCents)}`}
              </option>
            ))}
          </FormSelect>
        </Field>
      )}
      {participant.packageId === null && (
        <>
          <Field
            label={t('editor.fields.price')}
            htmlFor={`${id}-price`}
            error={priceError}
            errorId={`${id}-price-error`}
          >
            <Input
              id={`${id}-price`}
              value={participant.price}
              inputMode="decimal"
              autoComplete="off"
              enterKeyHint="done"
              className="tabular"
              disabled={disabled}
              aria-invalid={!!priceError}
              aria-describedby={priceError ? `${id}-price-error` : undefined}
              onChange={(event) => {
                onChange(withPrice(participant, event.target.value, rates))
              }}
            />
          </Field>
          <div className="space-y-2 px-4 py-3" data-testid="participant-accounting">
            <p id={`${id}-accounting`} className="text-sm leading-snug font-medium">
              {t('editor.fields.accounting')}
            </p>
            <SegmentedControl
              value={black ? 'black' : 'white'}
              onValueChange={(choice) => {
                onChange({ ...participant, black: choice === 'black' })
              }}
              options={[
                { value: 'white', label: t('card.whiteLabel') },
                { value: 'black', label: t('card.blackLabel') },
              ]}
              aria-labelledby={`${id}-accounting`}
            />
          </div>
        </>
      )}
    </>
  )
}

interface AdditionalProps extends Omit<BillingProps, 'onChange'> {
  /** 2, 3, … (Swift "Partecipante N"). */
  number: number
  /** Clients already in the session (never offered twice). */
  exclude: readonly Uuid[]
  /** Archived clients kept by an edited session. */
  includeArchived: readonly Uuid[]
  onChange: (next: ParticipantValues) => void
  onClientChange: (clientId: Uuid) => void
  onRemove: () => void
}

/** Swift `AdditionalParticipantEditor`: client, billing rows, "Rimuovi partecipante". */
export function AdditionalParticipant({
  number,
  exclude,
  includeArchived,
  onClientChange,
  onRemove,
  ...billing
}: AdditionalProps) {
  const { t } = useTranslation('agenda')
  const id = useId()
  const { participant, disabled } = billing
  return (
    <FormSection title={t('editor.sections.participant', { number })}>
      <div data-testid="participant-row" className="divide-y">
        <Field label={t('editor.fields.client')} htmlFor={`${id}-client`}>
          <ClientCombobox
            id={`${id}-client`}
            value={participant.clientId}
            exclude={exclude}
            includeArchived={includeArchived}
            disabled={disabled}
            onChange={onClientChange}
          />
        </Field>
        {participant.clientId && <ParticipantBilling {...billing} />}
        <div className="px-2 py-1.5">
          <Button
            type="button"
            variant="ghost"
            className="min-h-11 w-full justify-start gap-3 text-destructive hover:text-destructive"
            disabled={disabled}
            aria-label={t('editor.removeParticipantNamed', { number })}
            onClick={onRemove}
          >
            <UserMinus aria-hidden="true" />
            {t('editor.removeParticipant')}
          </Button>
        </div>
      </div>
    </FormSection>
  )
}
