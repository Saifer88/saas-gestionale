import { ClipboardPaste, Contact, Plus, UserRoundPlus } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useLocation, useNavigate } from 'react-router'
import { ResponsiveSheet } from '@/components/app/ResponsiveSheet'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import type { NewClientState } from './ClientEditor'
import { phonesInText, type SharedContact } from './domain/sharedContact'
import { contactPicker, isAndroid, isAppleMobile, pickContact } from './domain/whatsapp'
import { AndroidShareHelp, IosContactsHelp, WhatsAppIcon } from './WhatsApp'

/** Opens the new-client editor (`?editor=new`) with the given fields already filled in. */
function useOpenPrefilledEditor() {
  const navigate = useNavigate()
  const location = useLocation()
  return (prefill: NonNullable<NewClientState['prefill']>) => {
    const params = new URLSearchParams(location.search)
    params.set('editor', 'new')
    void navigate(
      { search: params.toString() },
      { state: { sheet: 'editor', prefill } satisfies NewClientState & { sheet: string } },
    )
  }
}

/** Header `+` of Clienti: "Nuovo cliente" or "Importa da WhatsApp". */
export function NewClientMenu({ onNew, trigger }: { onNew: () => void; trigger?: ReactNode }) {
  const { t } = useTranslation('clients')
  const [importing, setImporting] = useState(false)
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          {trigger ?? (
            <Button variant="ghost" size="icon" className="text-link" aria-label={t('newClient')}>
              <Plus className="size-6" aria-hidden="true" />
            </Button>
          )}
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          className="min-w-56"
          // Both items open a sheet that takes the focus: returning it to "+" would pop its tooltip.
          onCloseAutoFocus={(event) => {
            event.preventDefault()
          }}
        >
          <DropdownMenuItem className="min-h-11" onSelect={onNew}>
            <UserRoundPlus aria-hidden="true" />
            {t('newClient')}
          </DropdownMenuItem>
          <DropdownMenuItem
            className="min-h-11"
            onSelect={() => {
              setImporting(true)
            }}
          >
            <WhatsAppIcon className="size-4" />
            {t('import.action')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {importing && (
        <ImportFromWhatsAppSheet
          onClose={() => {
            setImporting(false)
          }}
        />
      )}
    </>
  )
}

/**
 * WhatsApp has no API to hand a contact to another app: its contacts are the phone address
 * book, so the import reads that (Contact Picker), the clipboard, or explains the Android share.
 */
function ImportFromWhatsAppSheet({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation('clients')
  const openEditor = useOpenPrefilledEditor()
  const picker = contactPicker()
  const canPaste = 'clipboard' in navigator
  const [picked, setPicked] = useState<SharedContact | null>(null)
  const [error, setError] = useState<string | null>(null)

  const fill = (contact: Pick<SharedContact, 'firstName' | 'lastName'>, phone: string) => {
    onClose()
    openEditor({ firstName: contact.firstName, lastName: contact.lastName, phone })
  }

  const pick = async () => {
    if (!picker) return
    setError(null)
    try {
      const contact = await pickContact(picker)
      if (!contact) return
      if (contact.phones.length > 1) setPicked(contact)
      else fill(contact, contact.phones[0] ?? '')
    } catch {
      // Picker dismissed or not allowed.
    }
  }

  const paste = async () => {
    setError(null)
    try {
      const [phone] = phonesInText(await navigator.clipboard.readText())
      if (phone) fill({ firstName: '', lastName: '' }, phone)
      else setError(t('detail.whatsapp.pasteInvalid'))
    } catch {
      setError(t('detail.whatsapp.pasteDenied'))
    }
  }

  return (
    <ResponsiveSheet
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      title={t('import.title')}
      description={t('import.description')}
    >
      <div className="space-y-4">
        {picked ? (
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">
              {t('import.choosePhone', {
                name: [picked.firstName, picked.lastName].filter(Boolean).join(' '),
              })}
            </legend>
            <div className="flex flex-wrap gap-2">
              {picked.phones.map((phone) => (
                <Button
                  key={phone}
                  type="button"
                  variant="outline"
                  className="tabular"
                  onClick={() => {
                    fill(picked, phone)
                  }}
                >
                  {phone}
                </Button>
              ))}
            </div>
          </fieldset>
        ) : (
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            {picker && (
              <Button type="button" onClick={() => void pick()}>
                <Contact aria-hidden="true" />
                {t('import.pick')}
              </Button>
            )}
            {canPaste && (
              <Button type="button" variant="outline" onClick={() => void paste()}>
                <ClipboardPaste aria-hidden="true" />
                {t('import.paste')}
              </Button>
            )}
          </div>
        )}
        {error && (
          <p role="alert" className="text-sm font-medium text-destructive">
            {error}
          </p>
        )}
        {!picker && isAppleMobile() && <IosContactsHelp />}
        {isAndroid() && <AndroidShareHelp lastStep={t('import.androidLastStep')} />}
        {!picker && !isAppleMobile() && !isAndroid() && (
          <p className="text-sm text-muted-foreground">{t('import.desktop')}</p>
        )}
      </div>
    </ResponsiveSheet>
  )
}
