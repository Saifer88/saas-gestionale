import { useQueryClient } from '@tanstack/react-query'
import { useId, useRef, useState, type SyntheticEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { adminKeys, importAdminStudio, MAX_STUDIO_BACKUP_BYTES } from '@/api/admin'
import { ApiRequestError } from '@/api/http'
import { ResponsiveSheet } from '@/components/app/ResponsiveSheet'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Field, FormSection } from '@/features/clients/form'
import { useIsDesktop } from '@/lib/useMediaQuery'
import { randomUuid } from '@/lib/uuid'
import { DEFAULT_TIME_ZONE, validateStudio } from './domain/draft'
import { adminErrorMessage } from './errors'

export function StudioImport({ allowHttp, onClose }: { allowHttp: boolean; onClose: () => void }) {
  const { t } = useTranslation(['admin', 'common'])
  const queryClient = useQueryClient()
  const isDesktop = useIsDesktop()
  const id = useId()
  const nameInput = useRef<HTMLInputElement>(null)
  const zoneInput = useRef<HTMLInputElement>(null)
  const passwordInput = useRef<HTMLInputElement>(null)
  const backupInput = useRef<HTMLInputElement>(null)
  const requestId = useRef<string>(null)
  const submitting = useRef(false)
  const [pending, setPending] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const changed = () => {
    requestId.current = null
    setDirty(true)
    setError(null)
  }

  const submit = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (submitting.current) return

    const name = nameInput.current
    const timeZone = zoneInput.current
    const password = passwordInput.current
    const file = backupInput.current
    if (!name || !timeZone || !password || !file) return
    const backup = file.files?.[0]
    const draft = { name: name.value.trim(), timeZone: timeZone.value.trim() }
    const errors = validateStudio(draft)
    const invalid = (input: HTMLInputElement, message: string) => {
      input.focus()
      setError(message)
    }

    if (errors.name) {
      invalid(name, t(`studio.validation.${errors.name}`))
      return
    }
    if (errors.timeZone) {
      invalid(timeZone, t(`studio.validation.${errors.timeZone}`))
      return
    }
    if (!backup || !backup.name.toLowerCase().endsWith('.paolabackup') || backup.size === 0) {
      invalid(file, t('studioImport.invalidFile'))
      return
    }
    if (backup.size > MAX_STUDIO_BACKUP_BYTES) {
      invalid(file, t('studioImport.largeFile'))
      return
    }
    if (!password.value) {
      invalid(password, t('studioImport.passwordRequired'))
      return
    }

    submitting.current = true
    setPending(true)
    setError(null)
    let imported
    try {
      requestId.current ??= randomUuid()
      // Keep the secret out of mutation variables, component state and browser storage.
      const upload = importAdminStudio(
        { ...draft, backup, requestId: requestId.current, password: password.value },
        allowHttp,
      )
      password.value = ''
      imported = await upload
    } catch (failure) {
      password.value = ''
      if (failure instanceof ApiRequestError && failure.status === 413) {
        setError(t('studioImport.largeFile'))
      } else if (failure instanceof ApiRequestError && failure.code === 'BACKUP_IMPORT_DISABLED') {
        setError(t('studioImport.disabled'))
      } else if (failure instanceof ApiRequestError && failure.status === 400) {
        setError(t('studioImport.rejected'))
      } else {
        setError(adminErrorMessage(failure, t))
      }
    } finally {
      submitting.current = false
      setPending(false)
    }
    if (imported) {
      void queryClient.invalidateQueries({ queryKey: adminKeys.all })
      toast.success(t('studioImport.done'), { description: imported.name })
      onClose()
    } else {
      // An uncertain response may have created the studio; retain the ID for manual retry.
      void queryClient.invalidateQueries({ queryKey: adminKeys.all })
    }
  }

  return (
    <ResponsiveSheet
      open
      onOpenChange={(open) => {
        if (!open && !submitting.current) onClose()
      }}
      title={t('studioImport.title')}
      description={
        allowHttp
          ? `${t('studioImport.description')} ${t('studioImport.httpWarning')}`
          : t('studioImport.description')
      }
      dirty={dirty && !pending}
      action={
        <Button
          type="submit"
          form={`${id}-form`}
          disabled={pending}
          variant={isDesktop ? 'default' : 'ghost'}
        >
          {pending ? t('studioImport.importing') : t('studioImport.submit')}
        </Button>
      }
    >
      <form
        id={`${id}-form`}
        noValidate
        autoComplete="off"
        onSubmit={(event) => void submit(event)}
        className="space-y-5"
      >
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <fieldset disabled={pending} className="space-y-5">
          <FormSection>
            <Field label={t('studio.fields.name')} htmlFor={`${id}-name`}>
              <Input ref={nameInput} id={`${id}-name`} onChange={changed} required />
            </Field>
            <Field label={t('studio.fields.timeZone')} htmlFor={`${id}-zone`}>
              <Input
                ref={zoneInput}
                id={`${id}-zone`}
                defaultValue={DEFAULT_TIME_ZONE}
                onChange={changed}
                autoCapitalize="none"
                spellCheck={false}
                required
              />
            </Field>
            <Field
              label={t('studioImport.file')}
              htmlFor={`${id}-backup`}
              hint={t('studioImport.fileHint')}
            >
              <Input
                ref={backupInput}
                id={`${id}-backup`}
                type="file"
                accept=".paolabackup"
                onChange={changed}
                required
              />
            </Field>
            <Field label={t('studioImport.password')} htmlFor={`${id}-password`}>
              <Input
                ref={passwordInput}
                id={`${id}-password`}
                type="password"
                autoComplete="off"
                onChange={() => {
                  setDirty(true)
                  setError(null)
                }}
                required
              />
            </Field>
          </FormSection>
        </fieldset>
      </form>
    </ResponsiveSheet>
  )
}
