import { AlertTriangle, CheckCircle2, ChevronRight, Phone, UserPlus } from 'lucide-react'
import { useId, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { isApiRequestError, NetworkError } from '@/api/http'
import type { ClientSummary, Uuid } from '@/api/types'
import { ClientCombobox } from '@/components/app/ClientCombobox'
import { EmptyState } from '@/components/app/EmptyState'
import { PageHeader } from '@/components/app/PageHeader'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/cn'
import { ClientAvatar } from './ClientAvatar'
import type { NewClientState } from './ClientEditor'
import { detailToDraft, normalizeDraft, toDraftDto } from './domain/draft'
import { fullName, matchesClient } from './domain/search'
import { readSharedContact } from './domain/sharedContact'
import { whatsappUrl } from './domain/whatsapp'
import { WhatsAppIcon } from './WhatsApp'
import { useAllClients, useClient, useSaveClient } from './useClients'

const SUGGESTIONS = 5

const digits = (phone: string) => whatsappUrl(phone) ?? phone.replace(/\D/g, '')

/**
 * `/condividi`: a contact shared from WhatsApp/Contacts on Android (manifest `share_target`,
 * read by the service worker). Pick the number, then save it on an existing client (name
 * matches first) or create a new client with it.
 */
export function ShareContactPage() {
  const { t } = useTranslation(['clients', 'common'])
  const [params] = useSearchParams()
  const contact = useMemo(() => readSharedContact(params), [params])
  const failed = params.has('errore')
  const name = [contact.firstName, contact.lastName].filter(Boolean).join(' ')

  if (failed || contact.phones.length === 0) {
    return (
      <>
        <PageHeader title={t('share.title')} />
        <EmptyState
          icon={AlertTriangle}
          title={t(failed ? 'share.failedTitle' : 'share.noPhoneTitle')}
          description={t('share.howTo')}
          action={
            <Button asChild variant="outline">
              <Link to="/clienti">{t('share.toClients')}</Link>
            </Button>
          }
        />
      </>
    )
  }
  return <ShareContactForm key={params.toString()} name={name} contact={contact} />
}

function ShareContactForm({
  name,
  contact,
}: {
  name: string
  contact: ReturnType<typeof readSharedContact>
}) {
  const { t } = useTranslation(['clients', 'common'])
  const navigate = useNavigate()
  const clients = useAllClients()
  const pickerId = useId()
  const [phone, setPhone] = useState(contact.phones[0] ?? '')
  const [clientId, setClientId] = useState<Uuid | null>(null)

  const owners = useMemo(
    () =>
      (clients.data ?? []).filter(
        (client) => client.phone && digits(client.phone) === digits(phone),
      ),
    [clients.data, phone],
  )
  const suggestions = useMemo(() => {
    if (!name) return []
    const all = clients.data ?? []
    const exact = all.filter((client) => matchesClient(client, name, 'active'))
    const loose = all.filter(
      (client) =>
        !exact.includes(client) &&
        [contact.firstName, contact.lastName].some(
          (part) => part.length > 1 && matchesClient(client, part, 'active'),
        ),
    )
    return [...exact, ...loose].slice(0, SUGGESTIONS)
  }, [clients.data, name, contact.firstName, contact.lastName])

  const createClient = () => {
    void navigate('/clienti?editor=new', {
      state: {
        prefill: { firstName: contact.firstName, lastName: contact.lastName, phone },
      } satisfies NewClientState,
    })
  }

  return (
    <>
      <PageHeader title={t('share.title')} subtitle={name || t('share.unnamed')} />
      <div className="mx-auto max-w-xl space-y-6 px-4 pb-8 lg:px-8">
        {contact.phones.length > 1 && (
          <fieldset className="space-y-2">
            <legend className="mb-2 text-sm font-medium">{t('share.choosePhone')}</legend>
            <div className="flex flex-wrap gap-2">
              {contact.phones.map((item) => (
                <Button
                  key={item}
                  type="button"
                  variant="outline"
                  aria-pressed={phone === item}
                  className={cn('tabular', phone === item && 'border-primary bg-accent')}
                  onClick={() => {
                    setPhone(item)
                  }}
                >
                  {item}
                </Button>
              ))}
            </div>
          </fieldset>
        )}
        {contact.phones.length === 1 && (
          <p className="text-[0.9375rem]">
            {t('share.phone')} <span className="tabular font-semibold">{phone}</span>
          </p>
        )}

        {owners.length > 0 && (
          <div role="status" className="rounded-2xl border bg-card p-4 text-[0.9375rem]">
            <p className="flex items-center gap-2 font-medium">
              <CheckCircle2 className="size-4 text-success" aria-hidden="true" />
              {t('share.alreadySaved')}
            </p>
            <ul className="mt-2 space-y-1">
              {owners.map((owner) => (
                <li key={owner.id}>
                  <Link
                    to={`/clienti/${encodeURIComponent(owner.id)}`}
                    className="text-link underline-offset-4 hover:underline"
                  >
                    {fullName(owner)}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}

        <section aria-labelledby={`${pickerId}-title`} className="space-y-3">
          <h2 id={`${pickerId}-title`} className="font-semibold">
            {t('share.assignTitle')}
          </h2>
          {suggestions.length > 0 && (
            <ul
              aria-label={t('share.suggestions')}
              className="divide-y rounded-2xl border bg-card shadow-card"
            >
              {suggestions.map((client) => (
                <SuggestionRow
                  key={client.id}
                  client={client}
                  selected={client.id === clientId}
                  onSelect={() => {
                    setClientId(client.id)
                  }}
                />
              ))}
            </ul>
          )}
          <div className="space-y-2">
            <label htmlFor={pickerId} className="text-sm font-medium">
              {t(suggestions.length > 0 ? 'share.otherClient' : 'share.findClient')}
            </label>
            <ClientCombobox
              id={pickerId}
              value={clientId}
              onChange={setClientId}
              placeholder={t('share.searchPlaceholder')}
            />
          </div>
          {clientId && <AssignPhone key={clientId} clientId={clientId} phone={phone} />}
        </section>

        <div className="space-y-2 border-t pt-6">
          <Button variant="outline" onClick={createClient}>
            <UserPlus aria-hidden="true" />
            {t('share.newClient')}
          </Button>
          <p className="text-sm text-muted-foreground">
            {t('share.newClientHint', { name: name || t('share.unnamed') })}
          </p>
        </div>
      </div>
    </>
  )
}

function SuggestionRow({
  client,
  selected,
  onSelect,
}: {
  client: ClientSummary
  selected: boolean
  onSelect: () => void
}) {
  const { t } = useTranslation('clients')
  return (
    <li>
      <button
        type="button"
        aria-pressed={selected}
        onClick={onSelect}
        className={cn(
          'flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left outline-none first:rounded-t-2xl last:rounded-b-2xl hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
          selected && 'bg-accent',
        )}
      >
        <ClientAvatar firstName={client.firstName} lastName={client.lastName} size={40} />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{fullName(client)}</span>
          <span className="tabular block truncate text-sm text-muted-foreground">
            {client.phone || t('share.noPhone')}
          </span>
        </span>
        {selected ? (
          <CheckCircle2 className="size-5 text-success" aria-hidden="true" />
        ) : (
          <ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" />
        )}
      </button>
    </li>
  )
}

function AssignPhone({ clientId, phone }: { clientId: Uuid; phone: string }) {
  const { t } = useTranslation(['clients', 'common'])
  const client = useClient(clientId)
  const save = useSaveClient()
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const url = whatsappUrl(phone)

  if (client.isError) {
    return (
      <p role="alert" className="text-destructive">
        {t('detail.loadError')}
      </p>
    )
  }
  if (!client.data) return <p role="status">{t('common:status.loading')}</p>
  const detail = client.data
  const name = fullName(detail)

  if (saved) {
    return (
      <div role="status" className="space-y-3 rounded-2xl border bg-card p-4">
        <p className="flex items-start gap-2 text-[0.9375rem]">
          <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" aria-hidden="true" />
          {t('detail.whatsapp.saved', { name })}
        </p>
        <div className="flex flex-wrap gap-2">
          {url && (
            <Button asChild>
              <a href={url} target="_blank" rel="noopener noreferrer">
                <WhatsAppIcon className="size-5 text-current" />
                {t('detail.whatsapp.open')}
              </a>
            </Button>
          )}
          <Button asChild variant="outline">
            <Link to={`/clienti/${encodeURIComponent(detail.id)}`}>{t('share.openClient')}</Link>
          </Button>
        </div>
      </div>
    )
  }

  const replaces = detail.phone && digits(detail.phone) !== digits(phone)
  return (
    <div className="space-y-3 rounded-2xl border bg-card p-4">
      {replaces && (
        <p className="text-sm text-muted-foreground">
          {t('share.replaces', { phone: detail.phone })}
        </p>
      )}
      <Button
        disabled={save.isPending}
        onClick={() => {
          setError(null)
          save
            .mutateAsync({
              client: detail,
              draft: toDraftDto(normalizeDraft({ ...detailToDraft(detail), phone })),
            })
            .then(
              () => {
                setSaved(true)
              },
              (failure: unknown) => {
                setError(
                  failure instanceof NetworkError
                    ? t('common:errors.network')
                    : isApiRequestError(failure) && failure.code === 'STALE_CLIENT'
                      ? t('staleClient')
                      : t('common:errors.generic'),
                )
              },
            )
        }}
      >
        <Phone aria-hidden="true" />
        {save.isPending ? t('common:actions.saving') : t('share.save', { name })}
      </Button>
      {error && (
        <p role="alert" className="text-sm font-medium text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}
