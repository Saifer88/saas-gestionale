import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation } from '@tanstack/react-query'
import { Loader2 } from 'lucide-react'
import { useId, useMemo, useState } from 'react'
import { useForm, type FieldPath } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { z } from 'zod'
import { changePassword } from '@/api/auth'
import { ApiRequestError, NetworkError } from '@/api/http'
import { useAuth } from '@/auth/useAuth'
import { sessionEmail } from '@/auth/session'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

const MIN_LENGTH = 8

interface ChangePasswordFormProps {
  /** Forced first-access screen: temporary-password label, full-width primary button. */
  forced?: boolean
  onChanged?: () => void
}

/**
 * Change-password form → `POST /api/auth/change-password`. The backend answers with a fresh
 * token (the old one is revoked by the change), which replaces the stored session.
 */
export function ChangePasswordForm({ forced = false, onChanged }: ChangePasswordFormProps) {
  const { t } = useTranslation(['settings', 'common', 'auth'])
  const { session, replaceSession } = useAuth()
  const username = session ? (sessionEmail(session) ?? '') : ''
  const baseId = useId()
  const [formError, setFormError] = useState<string | null>(null)

  const schema = useMemo(
    () =>
      z
        .object({
          currentPassword: z.string().min(1, { error: t('password.errors.currentRequired') }),
          newPassword: z.string().min(MIN_LENGTH, { error: t('password.errors.min') }),
          confirmPassword: z.string(),
        })
        .refine((values) => values.newPassword === values.confirmPassword, {
          path: ['confirmPassword'],
          error: t('password.errors.mismatch'),
        })
        .refine((values) => values.newPassword !== values.currentPassword, {
          path: ['newPassword'],
          error: t('password.errors.same'),
        }),
    [t],
  )
  type Values = z.infer<typeof schema>

  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { currentPassword: '', newPassword: '', confirmPassword: '' },
  })

  const mutation = useMutation({ mutationFn: changePassword })

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null)
    try {
      const token = await mutation.mutateAsync({
        currentPassword: values.currentPassword,
        newPassword: values.newPassword,
      })
      replaceSession(token)
      reset()
      toast.success(forced ? t('auth:forced.success') : t('password.success'))
      onChanged?.()
    } catch (error) {
      if (error instanceof ApiRequestError && error.status === 400) {
        if (error.details.some((detail) => detail.includes('newPassword'))) {
          setError('newPassword', { message: t('password.errors.min') }, { shouldFocus: true })
        } else {
          setError(
            'currentPassword',
            { message: t('password.errors.wrongCurrent') },
            { shouldFocus: true },
          )
        }
      } else if (error instanceof NetworkError) {
        setFormError(t('common:errors.network'))
      } else {
        setFormError(t('common:errors.generic'))
      }
    }
  })

  const field = (name: FieldPath<Values>, label: string, autoComplete: string, hint?: string) => {
    const id = `${baseId}-${name}`
    const error = errors[name]?.message
    const describedBy = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ')
    return (
      <div className="space-y-2">
        <Label htmlFor={id}>{label}</Label>
        <Input
          id={id}
          type="password"
          autoComplete={autoComplete}
          enterKeyHint={name === 'confirmPassword' ? 'done' : 'next'}
          required
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy || undefined}
          {...register(name)}
        />
        {hint && !error && (
          <p id={`${id}-hint`} className="text-sm text-muted-foreground">
            {hint}
          </p>
        )}
        {error && (
          <p id={`${id}-error`} className="text-sm text-destructive">
            {error}
          </p>
        )}
      </div>
    )
  }

  return (
    <form noValidate onSubmit={onSubmit} className="space-y-4">
      {/* Lets password managers associate the new password with the account. */}
      <input
        type="text"
        name="username"
        autoComplete="username"
        value={username}
        hidden
        readOnly
      />
      {field(
        'currentPassword',
        forced ? t('auth:forced.current') : t('password.current'),
        'current-password',
      )}
      {field('newPassword', t('password.new'), 'new-password', t('password.hint'))}
      {field('confirmPassword', t('password.confirm'), 'new-password')}
      {formError && (
        <p role="alert" className="text-sm text-destructive">
          {formError}
        </p>
      )}
      <Button
        type="submit"
        variant={forced ? 'default' : 'secondary'}
        size={forced ? 'lg' : 'default'}
        className={forced ? 'w-full' : undefined}
        disabled={mutation.isPending}
      >
        {mutation.isPending && <Loader2 className="animate-spin" aria-hidden="true" />}
        {forced ? t('auth:forced.submit') : t('password.submit')}
      </Button>
    </form>
  )
}
