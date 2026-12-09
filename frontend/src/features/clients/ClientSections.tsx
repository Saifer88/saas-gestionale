import type { UseQueryResult } from '@tanstack/react-query'
import {
  AlertTriangle,
  CalendarDays,
  ChevronRight,
  CircleUserRound,
  Euro,
  HeartPulse,
  Info,
  Layers,
  PlusCircle,
  Trash2,
  type LucideIcon,
} from 'lucide-react'
import { useId, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import type { ClientDetail, TrainingService } from '@/api/types'
import { Button } from '@/components/ui/button'
import { useLocale } from '@/i18n'
import { cn } from '@/lib/cn'
import { formatDateTime, formatDay } from '@/lib/dates'
import { useAmountFormatter } from '@/privacy/usePrivacy'
import { BalanceHistory } from './BalanceSummary'
import { swiftSecondsToDate, type AnamnesisVersion } from './domain/anamnesis'
import { rateOptions } from './domain/preferences'

interface SectionCardProps {
  title: string
  icon: LucideIcon
  /** Text colour class of the title. */
  tone: string
  testId: string
  children: ReactNode
}

/** One of the four detail quadrants (Swift `GroupBox`). */
export function SectionCard({ title, icon: Icon, tone, testId, children }: SectionCardProps) {
  const id = useId()
  return (
    <section
      aria-labelledby={id}
      data-testid={testId}
      className="flex flex-col rounded-2xl border bg-card p-4 shadow-card sm:p-5"
    >
      <h2
        id={id}
        className={cn('mb-3 flex items-center gap-2 text-[1.0625rem] font-semibold', tone)}
      >
        <Icon className="size-5" aria-hidden="true" strokeWidth={1.9} />
        {title}
      </h2>
      {children}
    </section>
  )
}

function InfoRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-h-10 items-baseline justify-between gap-4 py-2">
      <dt className="shrink-0 text-[0.9375rem] text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-right text-[0.9375rem] break-words whitespace-pre-line">
        {children}
      </dd>
    </div>
  )
}

function Divider() {
  return <hr className="my-2 border-border" />
}

function TextBlock({ label, text }: { label: string; text: string }) {
  return (
    <div className="py-1">
      <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{label}</p>
      <p className="mt-1 text-[0.9375rem] leading-relaxed break-words whitespace-pre-line">
        {text}
      </p>
    </div>
  )
}

/** Top-left: Anagrafica. Empty fields are hidden and listed under "Completa profilo". */
export function PersonalSection({
  client,
  onComplete,
}: {
  client: ClientDetail
  onComplete?: () => void
}) {
  const { t } = useTranslation('clients')
  const locale = useLocale()
  const missing = [
    !client.birthDate && t('detail.rows.birthDate'),
    !client.phone && t('detail.rows.phone'),
    !client.email && t('detail.rows.email'),
    !client.taxCode && t('detail.rows.taxCode'),
    !client.billingAddress && t('detail.rows.address'),
  ].filter((label): label is string => !!label)
  return (
    <SectionCard
      title={t('detail.sections.personal')}
      icon={CircleUserRound}
      tone="text-success"
      testId="client-section-personal"
    >
      <dl className="divide-y">
        <InfoRow label={t('detail.rows.firstName')}>{client.firstName}</InfoRow>
        <InfoRow label={t('detail.rows.lastName')}>{client.lastName}</InfoRow>
        {client.birthDate && (
          <InfoRow label={t('detail.rows.birthDate')}>
            {formatDay(client.birthDate, locale)}
          </InfoRow>
        )}
        {client.phone && (
          <InfoRow label={t('detail.rows.phone')}>
            <a
              href={`tel:${client.phone.replace(/[^\d+]/g, '')}`}
              aria-label={t('detail.callPhone', { phone: client.phone })}
              className="tabular text-link underline-offset-4 hover:underline"
            >
              {client.phone}
            </a>
          </InfoRow>
        )}
        {client.email && (
          <InfoRow label={t('detail.rows.email')}>
            <a
              href={`mailto:${client.email}`}
              aria-label={t('detail.writeEmail', { email: client.email })}
              className="break-all text-link underline-offset-4 hover:underline"
            >
              {client.email}
            </a>
          </InfoRow>
        )}
        {client.taxCode && (
          <InfoRow label={t('detail.rows.taxCode')}>
            <span className="tabular">{client.taxCode}</span>
          </InfoRow>
        )}
        {client.billingAddress && (
          <InfoRow label={t('detail.rows.address')}>{client.billingAddress}</InfoRow>
        )}
      </dl>
      {missing.length > 0 && onComplete && (
        <div className="mt-2 border-t pt-3">
          <Button
            variant="ghost"
            className="-ml-3 h-auto min-h-11 justify-start gap-2 px-3 py-2 text-left whitespace-normal text-link"
            onClick={onComplete}
          >
            <PlusCircle className="size-4" aria-hidden="true" />
            <span>
              <span className="block font-medium">{t('detail.completeProfile.action')}</span>
              <span className="block text-sm font-normal text-muted-foreground">
                {t('detail.completeProfile.missing', { fields: missing.join(', ').toLowerCase() })}
              </span>
            </span>
          </Button>
        </div>
      )}
    </SectionCard>
  )
}

/** Top-right: Informazioni (preferences, relationship, notes). */
export function InfoSection({
  client,
  services,
}: {
  client: ClientDetail
  services: UseQueryResult<TrainingService[]>
}) {
  const { t } = useTranslation('clients')
  const formatAmount = useAmountFormatter()
  const locale = useLocale()
  const serviceId = client.preferredServiceId

  let preferences: ReactNode
  if (serviceId && services.isError) {
    preferences = (
      <p className="flex items-center gap-2 py-2 text-sm text-warning">
        <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
        {t('detail.servicesError')}
      </p>
    )
  } else if (serviceId) {
    const service = services.data?.find((item) => item.id === serviceId)
    const rate = rateOptions(service).find((item) => item.id === client.preferredRateId)
    const pending = services.isPending
    preferences = (
      <>
        <InfoRow label={t('detail.rows.preferredService')}>
          {pending
            ? '…'
            : service
              ? service.archived
                ? t('editor.serviceInactive', { name: service.name })
                : service.name
              : t('detail.unavailable')}
        </InfoRow>
        <InfoRow label={t('detail.rows.preferredRate')}>
          {client.preferredRateId === null
            ? t('editor.defaultRate')
            : pending
              ? '…'
              : rate
                ? t('editor.rateOption', {
                    name: rate.name,
                    price: formatAmount(rate.priceCents),
                  })
                : t('detail.unavailable')}
        </InfoRow>
      </>
    )
  } else {
    preferences = <InfoRow label={t('detail.rows.preferences')}>{t('detail.lastChoices')}</InfoRow>
  }

  return (
    <SectionCard
      title={t('detail.sections.info')}
      icon={Info}
      tone="text-info dark:text-info"
      testId="client-section-info"
    >
      <dl className="divide-y">{preferences}</dl>
      <Divider />
      <dl className="divide-y">
        <InfoRow label={t('detail.rows.joinedOn')}>{formatDay(client.joinedOn, locale)}</InfoRow>
        {client.createdAt && (
          <InfoRow label={t('detail.rows.createdAt')}>
            {formatDay(client.createdAt, locale)}
          </InfoRow>
        )}
        {client.updatedAt && (
          <InfoRow label={t('detail.rows.updatedAt')}>
            <span className="tabular">{formatDateTime(client.updatedAt, locale)}</span>
          </InfoRow>
        )}
      </dl>
      {client.notes && (
        <>
          <Divider />
          <TextBlock label={t('detail.rows.notes')} text={client.notes} />
        </>
      )}
    </SectionCard>
  )
}

interface AnamnesisSectionProps {
  client: ClientDetail
  versions: AnamnesisVersion[]
  onOpen: (id: string) => void
  onNew: () => void
  onDelete: (version: AnamnesisVersion) => void
}

/** Bottom-left: versioned anamnesis + physical analysis. */
export function AnamnesisSection({
  client,
  versions,
  onOpen,
  onNew,
  onDelete,
}: AnamnesisSectionProps) {
  const { t } = useTranslation('clients')
  const locale = useLocale()
  return (
    <SectionCard
      title={t('detail.sections.anamnesis')}
      icon={HeartPulse}
      tone="text-link"
      testId="client-section-anamnesis"
    >
      {versions.length === 0 ? (
        <p className="py-2 text-[0.9375rem] text-muted-foreground">{t('anamnesis.empty')}</p>
      ) : (
        <ul className="-mx-2 space-y-0.5">
          {versions.map((version) => {
            const title = version.title || t('anamnesis.untitled')
            const date = formatDay(swiftSecondsToDate(version.date), locale)
            return (
              <li
                key={version.id}
                className="flex items-center gap-1"
                data-testid="anamnesis-version"
              >
                <button
                  type="button"
                  onClick={() => {
                    onOpen(version.id)
                  }}
                  className="flex min-h-14 min-w-0 flex-1 items-center gap-3 rounded-xl px-2 py-2 text-left transition-colors duration-150 outline-none hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring active:bg-accent"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[0.9375rem] font-medium">{title}</span>
                    <span className="block text-sm text-muted-foreground">{date}</span>
                  </span>
                  <ChevronRight
                    className="size-4 shrink-0 text-muted-foreground/70"
                    aria-hidden="true"
                  />
                </button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="shrink-0 text-destructive hover:bg-destructive/10 hover:text-destructive"
                  aria-label={t('anamnesis.deleteLabel', { title, date })}
                  title={t('anamnesis.deleteVersion')}
                  onClick={() => {
                    onDelete(version)
                  }}
                >
                  <Trash2 aria-hidden="true" />
                </Button>
              </li>
            )
          })}
        </ul>
      )}
      <Button variant="ghost" className="-mx-2 mt-1 self-start px-2 text-link" onClick={onNew}>
        <PlusCircle className="size-5" aria-hidden="true" />
        {t('anamnesis.new')}
      </Button>
      {client.physicalAnalysis && (
        <>
          <Divider />
          <TextBlock label={t('detail.rows.physicalAnalysis')} text={client.physicalAnalysis} />
        </>
      )}
    </SectionCard>
  )
}

/** Account movements and links to the client's full histories. */
export function BalanceSection({ client }: { client: ClientDetail }) {
  const { t } = useTranslation('clients')
  return (
    <SectionCard
      title={t('detail.balance.history')}
      icon={Euro}
      tone="text-warning"
      testId="client-section-balance"
    >
      <BalanceHistory history={client.history} />
      <Divider />
      <nav aria-label={t('detail.accountLinks.label')} className="-mx-2">
        <ul>
          <AccountLink
            to={`/pacchetti?${new URLSearchParams({ cliente: client.id }).toString()}`}
            icon={Layers}
            label={t('detail.accountLinks.packages')}
          />
          <AccountLink
            to={`/clienti/${encodeURIComponent(client.id)}/appuntamenti`}
            icon={CalendarDays}
            label={t('detail.accountLinks.sessions')}
          />
        </ul>
      </nav>
    </SectionCard>
  )
}

/** Swift `accountLink`: a plain row with icon, title and chevron. */
function AccountLink({ to, icon: Icon, label }: { to: string; icon: LucideIcon; label: string }) {
  return (
    <li>
      <Link
        to={to}
        className="flex min-h-12 items-center gap-3 rounded-xl px-2 py-2 text-[0.9375rem] font-medium outline-none transition-colors duration-150 hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring active:bg-accent"
      >
        <Icon className="size-5 shrink-0 text-link" aria-hidden="true" strokeWidth={1.9} />
        <span className="min-w-0 flex-1">{label}</span>
        <ChevronRight className="size-4 shrink-0 text-muted-foreground/70" aria-hidden="true" />
      </Link>
    </li>
  )
}
