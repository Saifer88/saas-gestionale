import { CheckCircle2, ChevronDown, ClipboardPaste, Contact, Info } from 'lucide-react'
import { useId, useState, type SVGProps, type SyntheticEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { isApiRequestError, NetworkError } from '@/api/http'
import type { ClientDetail, Uuid } from '@/api/types'
import { ResponsiveSheet } from '@/components/app/ResponsiveSheet'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { isStandalone } from '@/features/pwa/useDisplayMode'
import { cn } from '@/lib/cn'
import { detailToDraft, normalizeDraft, toDraftDto } from './domain/draft'
import {
  contactPicker,
  isAndroid,
  isAppleMobile,
  pickContact,
  whatsappUrl,
} from './domain/whatsapp'
import { Field } from './form'
import { QUICK_ACTION } from './QuickActions'
import { useClient, useSaveClient } from './useClients'

/** WhatsApp green, darkened on light surfaces for the 3:1 non-text contrast. */
const BRAND = 'text-[#1DA851] dark:text-[#25D366]'

/** WhatsApp glyph (Simple Icons, CC0). */
export function WhatsAppIcon({ className, ...props }: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={cn(BRAND, className)}
      {...props}
    >
      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z" />
    </svg>
  )
}

interface WhatsAppTarget {
  clientId: Uuid
  name: string
  phone: string
}

/**
 * "WhatsApp" for a client: opens the chat when the client has a usable number; otherwise asks
 * for one (pasted, picked from the device contacts where the browser allows it, or typed),
 * saves it on the client, then offers to open the chat. `tile` is the quick action of the
 * client page, `icon` a compact button (appointment detail).
 */
export function WhatsAppButton({
  clientId,
  name,
  phone,
  appearance = 'tile',
  className,
}: WhatsAppTarget & { appearance?: 'tile' | 'icon'; className?: string }) {
  const { t } = useTranslation('clients')
  const [asking, setAsking] = useState(false)
  const url = whatsappUrl(phone)
  const label = t(url ? 'detail.whatsapp.label' : 'detail.whatsapp.addLabel', { name })
  const tile = appearance === 'tile'
  const look = tile
    ? cn(QUICK_ACTION, 'border-[#1DA851]/50 dark:border-[#25D366]/50', className)
    : cn('rounded-full', className)
  const content = (
    <>
      <WhatsAppIcon
        className={cn(
          tile ? 'size-6 sm:size-5' : 'size-5',
          !url && !tile && 'text-muted-foreground',
        )}
      />
      {tile && t('detail.whatsapp.action')}
    </>
  )
  return (
    <>
      {url ? (
        <Button
          asChild
          variant={tile ? 'outline' : 'ghost'}
          size={tile ? 'default' : 'icon'}
          tooltip={tile ? undefined : label}
          className={look}
        >
          <a href={url} target="_blank" rel="noopener noreferrer" aria-label={label}>
            {content}
          </a>
        </Button>
      ) : (
        <Button
          variant={tile ? 'outline' : 'ghost'}
          size={tile ? 'default' : 'icon'}
          aria-label={label}
          className={look}
          onClick={() => {
            setAsking(true)
          }}
        >
          {content}
        </Button>
      )}
      {asking && (
        <WhatsAppPhoneSheet
          clientId={clientId}
          name={name}
          onClose={() => {
            setAsking(false)
          }}
        />
      )}
    </>
  )
}

const FORM_ID = 'whatsapp-phone-form'

/**
 * The number screen (paste, device contacts, Android/iPhone guides, typing): saves the number
 * on the client, then opens the chat, with `message` prefilled when given (reminders).
 */
export function WhatsAppPhoneSheet({
  clientId,
  name,
  message,
  openLabel,
  onClose,
  onOpened,
}: {
  clientId: Uuid
  name: string
  message?: string
  /** Label of the final button (default "Apri WhatsApp"). */
  openLabel?: string
  onClose: () => void
  /** The chat was opened from the final button. */
  onOpened?: () => void
}) {
  const { t } = useTranslation(['clients', 'common'])
  const client = useClient(clientId)
  const save = useSaveClient()
  const [savedUrl, setSavedUrl] = useState<string | null>(null)
  const [dirty, setDirty] = useState(false)

  return (
    <ResponsiveSheet
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      title={t('detail.whatsapp.sheetTitle')}
      description={t('detail.whatsapp.sheetDescription', { name })}
      dirty={!savedUrl && dirty}
      cancelLabel={savedUrl ? t('common:actions.close') : undefined}
      action={
        savedUrl ? undefined : (
          <Button type="submit" form={FORM_ID} disabled={save.isPending || !client.data}>
            {save.isPending ? t('common:actions.saving') : t('detail.whatsapp.save')}
          </Button>
        )
      }
    >
      {savedUrl ? (
        <div className="space-y-4">
          <p role="status" className="flex items-start gap-2 text-[0.9375rem]">
            <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" aria-hidden="true" />
            {t('detail.whatsapp.saved', { name })}
          </p>
          <Button asChild className="w-full sm:w-auto">
            <a
              href={savedUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => {
                onOpened?.()
                onClose()
              }}
            >
              <WhatsAppIcon className="size-5 text-current" />
              {openLabel ?? t('detail.whatsapp.open')}
            </a>
          </Button>
        </div>
      ) : client.isError ? (
        <p role="alert" className="text-[0.9375rem] text-destructive">
          {t('detail.loadError')}
        </p>
      ) : !client.data ? (
        <div role="status">
          <span className="sr-only">{t('common:status.loading')}</span>
          <Skeleton className="h-28 w-full rounded-2xl" />
        </div>
      ) : (
        <PhoneForm
          client={client.data}
          pending={save.isPending}
          onDirtyChange={setDirty}
          onSave={async (phone) => {
            await save.mutateAsync({
              client: client.data,
              draft: toDraftDto(normalizeDraft({ ...detailToDraft(client.data), phone })),
            })
          }}
          onSaved={(url) => {
            setSavedUrl(message ? `${url}?text=${encodeURIComponent(message)}` : url)
          }}
        />
      )}
    </ResponsiveSheet>
  )
}

function PhoneForm({
  client,
  pending,
  onDirtyChange,
  onSave,
  onSaved,
}: {
  client: ClientDetail
  pending: boolean
  onDirtyChange: (dirty: boolean) => void
  onSave: (phone: string) => Promise<void>
  onSaved: (url: string) => void
}) {
  const { t } = useTranslation(['clients', 'common'])
  const id = useId()
  const picker = contactPicker()
  const canPaste = 'clipboard' in navigator
  const [phone, setPhoneState] = useState(client.phone)
  const [choices, setChoices] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)
  const setPhone = (value: string) => {
    setPhoneState(value)
    onDirtyChange(value !== client.phone)
  }

  const paste = async () => {
    setError(null)
    try {
      const text = (await navigator.clipboard.readText()).trim()
      if (whatsappUrl(text)) setPhone(text)
      else setError(t('detail.whatsapp.pasteInvalid'))
    } catch {
      setError(t('detail.whatsapp.pasteDenied'))
    }
  }

  const pick = async () => {
    if (!picker) return
    setError(null)
    try {
      const phones = (await pickContact(picker))?.phones
      if (!phones) return
      if (phones.length === 0) setError(t('detail.whatsapp.noNumbers'))
      else if (phones.length === 1) setPhone(phones[0] ?? '')
      setChoices(phones.length > 1 ? phones : [])
    } catch {
      // Picker dismissed or not allowed: the field stays available.
    }
  }

  const submit = async (event: SyntheticEvent) => {
    event.preventDefault()
    if (pending) return
    const url = whatsappUrl(phone)
    if (!url) {
      setError(t('detail.whatsapp.invalid'))
      return
    }
    setError(null)
    try {
      await onSave(phone)
      onSaved(url)
    } catch (failure) {
      setError(
        failure instanceof NetworkError
          ? t('common:errors.network')
          : isApiRequestError(failure) && failure.code === 'STALE_CLIENT'
            ? t('staleClient')
            : t('common:errors.generic'),
      )
    }
  }

  return (
    <form id={FORM_ID} noValidate onSubmit={(event) => void submit(event)} className="space-y-4">
      {(canPaste || picker) && (
        <div className="flex flex-wrap gap-2">
          {canPaste && (
            <Button type="button" variant="outline" onClick={() => void paste()}>
              <ClipboardPaste aria-hidden="true" />
              {t('detail.whatsapp.paste')}
            </Button>
          )}
          {picker && (
            <Button type="button" variant="outline" onClick={() => void pick()}>
              <Contact aria-hidden="true" />
              {t('detail.whatsapp.pickContact')}
            </Button>
          )}
        </div>
      )}
      {!picker && isAppleMobile() && <IosContactsHelp />}
      {isAndroid() && <AndroidShareHelp />}
      {choices.length > 1 && (
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">{t('detail.whatsapp.choose')}</legend>
          <div className="flex flex-wrap gap-2">
            {choices.map((choice) => (
              <Button
                key={choice}
                type="button"
                variant="outline"
                aria-pressed={phone === choice}
                className={cn('tabular', phone === choice && 'border-primary bg-accent')}
                onClick={() => {
                  setPhone(choice)
                }}
              >
                {choice}
              </Button>
            ))}
          </div>
        </fieldset>
      )}
      <div className="rounded-2xl border bg-card">
        <Field
          label={t('detail.whatsapp.phone')}
          htmlFor={`${id}-phone`}
          error={error}
          errorId={`${id}-error`}
          hint={t('detail.whatsapp.hint')}
        >
          <Input
            id={`${id}-phone`}
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            value={phone}
            aria-invalid={!!error || undefined}
            aria-describedby={error ? `${id}-error` : undefined}
            onChange={(event) => {
              setPhone(event.target.value)
              setError(null)
            }}
          />
        </Field>
      </div>
    </form>
  )
}

export function HelpBox({
  testId,
  title,
  steps,
  note,
}: {
  testId: string
  title: string
  steps: string[]
  note: string
}) {
  return (
    <details data-testid={testId} className="group rounded-2xl border bg-muted/60 text-sm">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-4 py-2 font-semibold [&::-webkit-details-marker]:hidden">
        <Info className="size-4 shrink-0 text-info" aria-hidden="true" />
        <span className="flex-1">{title}</span>
        <ChevronDown
          className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
          aria-hidden="true"
        />
      </summary>
      <div className="px-4 pb-4">
        <ol className="list-decimal space-y-1 pl-5 leading-snug">
          {steps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
        <p className="mt-2 leading-snug text-muted-foreground">{note}</p>
      </div>
    </details>
  )
}

/**
 * Safari keeps the Contact Picker API behind a feature flag: explains how to turn it on, after
 * which "Scegli dai contatti" appears here.
 */
export function IosContactsHelp() {
  const { t } = useTranslation('clients')
  return (
    <HelpBox
      testId="ios-contacts-help"
      title={t('detail.whatsapp.ios.title')}
      steps={[
        t('detail.whatsapp.ios.step1'),
        t('detail.whatsapp.ios.step2'),
        t('detail.whatsapp.ios.step3'),
        t('detail.whatsapp.ios.step4'),
      ]}
      note={t('detail.whatsapp.ios.note')}
    />
  )
}

/** Android: share the contact to the installed app (manifest `share_target`, `/condividi`). */
export function AndroidShareHelp({ lastStep }: { lastStep?: string }) {
  const { t } = useTranslation('clients')
  const steps = [
    t('detail.whatsapp.android.step1'),
    t('detail.whatsapp.android.step2'),
    t('detail.whatsapp.android.step3'),
    lastStep ?? t('detail.whatsapp.android.step4'),
  ]
  return (
    <HelpBox
      testId="android-share-help"
      title={t('detail.whatsapp.android.title')}
      steps={isStandalone() ? steps : [t('detail.whatsapp.android.install'), ...steps]}
      note={t('detail.whatsapp.android.note')}
    />
  )
}
