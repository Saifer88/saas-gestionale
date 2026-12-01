import { UserMinus } from 'lucide-react'
import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import type { LessonPackage, LocalDateTime, ServiceRate, Uuid } from '@/api/types'
import { ClientCombobox } from '@/components/app/ClientCombobox'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Field, FormSection, NativeSelect } from '@/features/clients/form'
import { compatiblePackages, packageLabel } from '@/features/packages/domain/status'
import { useAmountFormatter } from '@/privacy/usePrivacy'
import { withPrice, withRate, type ParticipantValues } from './domain/draft'

interface BillingProps {
  participant: ParticipantValues
  onChange: (next: ParticipantValues) => void
  serviceId: Uuid | null
  /** Rates of the session service (Swift `tariffOptions`). */
  rates: readonly ServiceRate[]
  packages: readonly LessonPackage[]
  /** Session start used for the package rules (`null` while the inputs are invalid). */
  start: LocalDateTime | null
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
  priceError,
  disabled = false,
}: BillingProps) {
  const { t } = useTranslation('agenda')
  const formatAmount = useAmountFormatter()
  const id = useId()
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
        <NativeSelect
          id={`${id}-package`}
          value={participant.packageId ?? ''}
          disabled={disabled || (!serviceId && !participant.packageId)}
          aria-describedby={packageHint ? `${id}-package-hint` : undefined}
          data-testid="package-select"
          onChange={(event) => {
            onChange({ ...participant, packageId: event.target.value || null })
          }}
        >
          <option value="">{t('editor.fields.noPackage')}</option>
          {options.map((pkg) => (
            <option key={pkg.id} value={pkg.id}>
              {packageLabel(pkg, formatAmount)}
            </option>
          ))}
        </NativeSelect>
      </Field>
      {rates.length > 0 && participant.packageId === null && (
        <Field label={t('editor.fields.rate')} htmlFor={`${id}-rate`}>
          <NativeSelect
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
          </NativeSelect>
        </Field>
      )}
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
          disabled={disabled || participant.packageId !== null}
          aria-invalid={!!priceError}
          aria-describedby={priceError ? `${id}-price-error` : undefined}
          onChange={(event) => {
            onChange(withPrice(participant, event.target.value, rates))
          }}
        />
      </Field>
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
