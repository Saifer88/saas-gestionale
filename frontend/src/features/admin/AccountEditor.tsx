import { AlertTriangle } from 'lucide-react'
import { useEffect, useId, useRef, useState, type SyntheticEvent } from 'react'
import { useTranslation } from 'react-i18next'
import type { AccountRole, AdminAccount } from '@/api/types'
import { ResponsiveSheet } from '@/components/app/ResponsiveSheet'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Field, FormSection, FormSelect } from '@/features/clients/form'
import { cn } from '@/lib/cn'
import { useIsDesktop } from '@/lib/useMediaQuery'
import { useSearchParamSheet } from '@/lib/useSearchParamSheet'
import {
  buildAccountCreate,
  buildAccountUpdate,
  initialAccountValues,
  NEW_STUDIO,
  validateAccount,
  type AccountErrors,
  type AccountFormValues,
} from './domain/draft'
import { adminErrorCode, adminErrorMessage } from './errors'
import type { TemporaryPasswordInfo } from './TemporaryPasswordDialog'
import { isCreated, useAdminAccounts, useAdminStudios, useSaveAccount } from './useAdmin'

const FORM_ID = 'admin-account-editor-form'

/** Search param of the editor: `?utente=new` or `?utente=<id>`. */
export const ACCOUNT_PARAM = 'utente'

interface AccountEditorProps {
  /** Id of the signed-in admin's own account (role cannot be removed from it). */
  selfId: string | null
  /** A created account hands its one-time temporary password to the page. */
  onTemporaryPassword: (info: TemporaryPasswordInfo) => void
}

/**
 * Account editor sheet (`?utente=new` | `?utente=<id>`): name, email, role and studio (an
 * existing active studio, or a new one on creation). Creating returns the temporary password.
 */
export function AccountEditor({ selfId, onTemporaryPassword }: AccountEditorProps) {
  const { t } = useTranslation(['admin', 'common'])
  const isDesktop = useIsDesktop()
  const sheet = useSearchParamSheet(ACCOUNT_PARAM)
  const accounts = useAdminAccounts()
  const studios = useAdminStudios()
  const save = useSaveAccount()
  const [dirty, setDirty] = useState(false)
  const [session, setSession] = useState(sheet.session)
  if (session !== sheet.session) {
    setSession(sheet.session)
    setDirty(false)
  }

  const target = sheet.current
  const mode = target === 'new' ? 'new' : 'edit'
  const existing = mode === 'edit' ? accounts.data?.find((a) => a.id === target) : undefined
  const loaded = accounts.isSuccess && studios.isSuccess
  const unavailable = mode === 'edit' && (accounts.isError || (accounts.isSuccess && !existing))
  const ready = loaded && (mode === 'new' || !!existing)

  let content
  if (unavailable) {
    content = (
      <p role="alert" className="flex items-start gap-2 text-[0.9375rem] text-destructive">
        <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        {t('account.unavailable')}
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
      <AccountEditorForm
        key={`${target}-${sheet.session}`}
        account={existing}
        isSelf={!!existing && existing.id === selfId}
        studios={studios.data}
        onDirtyChange={setDirty}
        onSubmit={async (values) => {
          const result = await save.mutateAsync({
            id: existing?.id ?? null,
            create: buildAccountCreate(values),
            update: buildAccountUpdate(values),
          })
          setDirty(false)
          sheet.close()
          if (isCreated(result)) {
            onTemporaryPassword({
              kind: 'created',
              displayName: result.account.displayName,
              email: result.account.email,
              password: result.temporaryPassword,
              expiresAt: result.temporaryPasswordExpiresAt,
            })
          }
        }}
      />
    )
  }

  return (
    <ResponsiveSheet
      reveal={mode !== 'edit'}
      open={sheet.isOpen}
      onOpenChange={(next) => {
        if (!next) sheet.close()
      }}
      title={mode === 'edit' ? t('account.editTitle') : t('account.newTitle')}
      description={t('account.description')}
      dirty={dirty}
      action={
        <Button
          type="submit"
          form={FORM_ID}
          disabled={save.isPending || !ready || unavailable}
          variant={isDesktop ? 'default' : 'ghost'}
          className={cn(!isDesktop && 'px-3 font-semibold text-link')}
        >
          {mode === 'new'
            ? save.isPending
              ? t('account.creating')
              : t('account.create')
            : save.isPending
              ? t('common:actions.saving')
              : t('common:actions.save')}
        </Button>
      }
    >
      {content}
    </ResponsiveSheet>
  )
}

interface AccountEditorFormProps {
  account: AdminAccount | undefined
  isSelf: boolean
  studios: readonly { id: string; name: string; active: boolean }[]
  onDirtyChange: (dirty: boolean) => void
  onSubmit: (values: AccountFormValues) => Promise<void>
}

function AccountEditorForm({
  account,
  isSelf,
  studios,
  onDirtyChange,
  onSubmit,
}: AccountEditorFormProps) {
  const { t } = useTranslation(['admin', 'common'])
  const id = useId()
  const ids = {
    name: `${id}-name`,
    nameError: `${id}-name-error`,
    email: `${id}-email`,
    emailError: `${id}-email-error`,
    role: `${id}-role`,
    roleHint: `${id}-role-hint`,
    studio: `${id}-studio`,
    studioError: `${id}-studio-error`,
    newStudio: `${id}-new-studio`,
    newStudioError: `${id}-new-studio-error`,
  }
  const activeStudios = studios.filter((studio) => studio.active)
  const [initial] = useState(() => initialAccountValues(account, activeStudios[0]?.id ?? ''))
  const [values, setValues] = useState(initial)
  const [errors, setErrors] = useState<AccountErrors>({})
  const [serverErrors, setServerErrors] = useState<
    Partial<Record<'email' | 'studioChoice', string>>
  >({})
  const [submitError, setSubmitError] = useState<string | null>(null)
  const nameRef = useRef<HTMLInputElement>(null)
  const emailRef = useRef<HTMLInputElement>(null)
  const newStudioRef = useRef<HTMLInputElement>(null)

  const dirty = (Object.keys(initial) as (keyof AccountFormValues)[]).some(
    (key) => initial[key] !== values[key],
  )
  useEffect(() => {
    onDirtyChange(dirty)
  }, [dirty, onDirtyChange])

  const set = <K extends keyof AccountFormValues>(key: K, value: AccountFormValues[K]) => {
    setValues((prev) => ({ ...prev, [key]: value }))
    setErrors((prev) => ({ ...prev, [key]: undefined }))
    if (key === 'email' || key === 'studioChoice') {
      setServerErrors((prev) => ({ ...prev, [key]: undefined }))
    }
  }

  const handleSubmit = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault()
    setSubmitError(null)
    const found = validateAccount(values)
    setErrors(found)
    if (found.displayName) {
      nameRef.current?.focus()
      return
    }
    if (found.email) {
      emailRef.current?.focus()
      return
    }
    if (found.studioName) {
      newStudioRef.current?.focus()
      return
    }
    if (found.studioChoice) return
    try {
      await onSubmit(values)
    } catch (error) {
      const code = adminErrorCode(error)
      const message = adminErrorMessage(error, t)
      if (code === 'EMAIL_TAKEN') {
        setServerErrors({ email: message })
        emailRef.current?.focus()
      } else if (code === 'STUDIO_INACTIVE') {
        setServerErrors({ studioChoice: message })
      } else {
        setSubmitError(message)
      }
    }
  }

  const studioOptions = [...activeStudios]
  // An account of a deactivated studio keeps showing it until moved.
  const current = account && studios.find((studio) => studio.id === account.studioId)
  if (current && !current.active) studioOptions.unshift(current)

  const emailError = errors.email ? t(`account.validation.${errors.email}`) : serverErrors.email
  const studioError = errors.studioChoice
    ? t(`account.validation.${errors.studioChoice}`)
    : serverErrors.studioChoice

  return (
    <form
      id={FORM_ID}
      noValidate
      onSubmit={(event) => void handleSubmit(event)}
      className="space-y-6"
    >
      {submitError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-2xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-[0.9375rem]"
        >
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden="true" />
          <div>
            <p className="font-semibold">{t('account.saveFailedTitle')}</p>
            <p className="text-muted-foreground">{submitError}</p>
          </div>
        </div>
      )}
      <FormSection footer={account ? t('account.hints.roleChange') : t('account.hints.create')}>
        <Field
          label={t('account.fields.displayName')}
          htmlFor={ids.name}
          error={errors.displayName ? t(`account.validation.${errors.displayName}`) : undefined}
          errorId={ids.nameError}
        >
          <Input
            ref={nameRef}
            id={ids.name}
            value={values.displayName}
            autoComplete="off"
            autoCapitalize="words"
            enterKeyHint="next"
            aria-invalid={!!errors.displayName}
            aria-describedby={errors.displayName ? ids.nameError : undefined}
            onChange={(event) => {
              set('displayName', event.target.value)
            }}
          />
        </Field>
        <Field
          label={t('account.fields.email')}
          htmlFor={ids.email}
          error={emailError}
          errorId={ids.emailError}
        >
          <Input
            ref={emailRef}
            id={ids.email}
            type="email"
            inputMode="email"
            value={values.email}
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="next"
            aria-invalid={!!emailError}
            aria-describedby={emailError ? ids.emailError : undefined}
            onChange={(event) => {
              set('email', event.target.value)
            }}
          />
        </Field>
        <Field
          label={t('account.fields.role')}
          htmlFor={ids.role}
          hint={isSelf ? <span id={ids.roleHint}>{t('account.hints.selfRole')}</span> : undefined}
        >
          <FormSelect
            id={ids.role}
            value={values.role}
            disabled={isSelf}
            aria-describedby={isSelf ? ids.roleHint : undefined}
            onChange={(event) => {
              set('role', event.target.value as AccountRole)
            }}
          >
            <option value="user">{t('role.user')}</option>
            <option value="admin">{t('role.admin')}</option>
          </FormSelect>
        </Field>
        <Field
          label={t('account.fields.studio')}
          htmlFor={ids.studio}
          error={studioError && !errors.studioName ? studioError : undefined}
          errorId={ids.studioError}
        >
          <FormSelect
            id={ids.studio}
            value={values.studioChoice}
            aria-invalid={!!studioError}
            aria-describedby={studioError ? ids.studioError : undefined}
            onChange={(event) => {
              set('studioChoice', event.target.value)
            }}
          >
            <option value="" disabled>
              {t('account.studioPlaceholder')}
            </option>
            {studioOptions.map((studio) => (
              <option key={studio.id} value={studio.id}>
                {studio.active
                  ? studio.name
                  : t('account.inactiveStudioSuffix', { name: studio.name })}
              </option>
            ))}
            {!account && <option value={NEW_STUDIO}>{t('account.newStudioOption')}</option>}
          </FormSelect>
        </Field>
        {values.studioChoice === NEW_STUDIO && (
          <Field
            label={t('account.fields.newStudioName')}
            htmlFor={ids.newStudio}
            error={errors.studioName ? t(`account.validation.${errors.studioName}`) : undefined}
            errorId={ids.newStudioError}
          >
            <Input
              ref={newStudioRef}
              id={ids.newStudio}
              value={values.studioName}
              autoComplete="off"
              autoCapitalize="words"
              enterKeyHint="done"
              aria-invalid={!!errors.studioName}
              aria-describedby={errors.studioName ? ids.newStudioError : undefined}
              onChange={(event) => {
                set('studioName', event.target.value)
              }}
            />
          </Field>
        )}
      </FormSection>
    </form>
  )
}
