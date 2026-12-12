import { zodResolver } from '@hookform/resolvers/zod'
import { Eye, EyeOff, Info, Loader2 } from 'lucide-react'
import { useId, useMemo, useState } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { ScreenMain } from '@/app/ScreenMain'
import { Navigate, useNavigate, useSearchParams } from 'react-router'
import { z } from 'zod'
import { ApiRequestError, NetworkError } from '@/api/http'
import { Logo, Wordmark } from '@/components/app/Logo'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { apiMocksEnabled, demoCredentials } from './demo'
import { forcedPasswordUrl, safeNext } from './next'
import { useAuth } from './useAuth'

export function LoginPage() {
  const { t } = useTranslation(['auth', 'common'])
  const { session, login } = useAuth()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const next = safeNext(params.get('next'))
  const [showPassword, setShowPassword] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const ids = { email: useId(), password: useId(), error: useId(), hint: useId() }

  const schema = useMemo(
    () =>
      z.object({
        email: z
          .string()
          .trim()
          .min(1, { error: t('errors.emailRequired') })
          .pipe(z.email({ error: t('errors.emailInvalid') })),
        password: z.string().min(1, { error: t('errors.passwordRequired') }),
        rememberMe: z.boolean(),
      }),
    [t],
  )
  type Values = z.infer<typeof schema>

  const {
    register,
    handleSubmit,
    setValue,
    setFocus,
    formState: { errors, isSubmitting },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { email: '', password: '', rememberMe: false },
    mode: 'onSubmit',
    reValidateMode: 'onChange',
  })

  if (session) {
    return <Navigate to={session.mustChangePassword ? forcedPasswordUrl(next) : next} replace />
  }

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null)
    try {
      const signedIn = await login(values.email, values.password, values.rememberMe)
      void navigate(signedIn.mustChangePassword ? forcedPasswordUrl(next) : next, {
        replace: true,
      })
    } catch (error) {
      if (error instanceof ApiRequestError && error.code === 'TEMP_PASSWORD_EXPIRED') {
        setFormError(t('errors.tempPasswordExpired'))
        setFocus('password')
      } else if (
        error instanceof ApiRequestError &&
        (error.status === 401 || error.status === 403)
      ) {
        setFormError(t('errors.invalidCredentials'))
        setFocus('password')
      } else if (error instanceof NetworkError) {
        setFormError(t('common:errors.network'))
      } else {
        setFormError(t('errors.generic'))
      }
    }
  })

  const fillDemo = () => {
    setValue('email', demoCredentials.email, { shouldValidate: true })
    setValue('password', demoCredentials.password, { shouldValidate: true })
  }

  return (
    <div className="pt-safe pb-safe pl-safe pr-safe relative flex min-h-dvh flex-col bg-background lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      {/* Brand panel (desktop) */}
      <aside
        aria-hidden="true"
        className="relative hidden overflow-hidden bg-secondary lg:flex lg:flex-col lg:justify-between lg:p-12"
      >
        <div
          className="pointer-events-none absolute -top-40 -right-40 size-[36rem] rounded-full opacity-60 blur-3xl"
          style={{ background: 'radial-gradient(closest-side, var(--decoration), transparent)' }}
        />
        <div className="relative flex items-center gap-3">
          <Logo size={44} />
          <Wordmark onSecondary />
        </div>
        <p className="relative max-w-md font-display text-[2.75rem] leading-[1.1] font-medium text-secondary-foreground">
          {t('login.subtitle')}
        </p>
      </aside>

      {/* Form */}
      <ScreenMain className="flex flex-1 flex-col items-center justify-center px-6 py-10">
        <div className="w-full max-w-sm">
          <div className="mb-10 flex flex-col items-center text-center lg:hidden">
            <Logo size={72} className="mb-5" />
            <Wordmark size="lg" className="items-center" />
          </div>

          <h1 className="font-display text-3xl font-semibold tracking-tight">{t('login.title')}</h1>
          <p className="mt-2 text-[0.9375rem] text-muted-foreground lg:hidden">
            {t('login.subtitle')}
          </p>

          <form
            noValidate
            onSubmit={onSubmit}
            className="mt-8 space-y-5"
            aria-describedby={formError ? ids.error : undefined}
          >
            <div className="space-y-2">
              <Label htmlFor={ids.email}>{t('login.email')}</Label>
              <Input
                id={ids.email}
                type="email"
                inputMode="email"
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="next"
                required
                placeholder={t('login.emailPlaceholder')}
                aria-invalid={errors.email ? true : undefined}
                aria-describedby={errors.email ? `${ids.email}-error` : undefined}
                {...register('email')}
              />
              {errors.email && (
                <p id={`${ids.email}-error`} className="text-sm text-destructive">
                  {errors.email.message}
                </p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor={ids.password}>{t('login.password')}</Label>
              <div className="relative">
                <Input
                  id={ids.password}
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  enterKeyHint="go"
                  required
                  className="pr-12"
                  aria-invalid={errors.password ? true : undefined}
                  aria-describedby={errors.password ? `${ids.password}-error` : undefined}
                  {...register('password')}
                />
                <button
                  type="button"
                  className="absolute inset-y-0 right-0 grid w-12 place-items-center rounded-r-xl text-muted-foreground transition-colors duration-150 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                  aria-label={showPassword ? t('login.hidePassword') : t('login.showPassword')}
                  aria-pressed={showPassword}
                  aria-controls={ids.password}
                  onClick={() => {
                    setShowPassword((value) => !value)
                  }}
                >
                  {showPassword ? (
                    <EyeOff className="size-5" aria-hidden="true" />
                  ) : (
                    <Eye className="size-5" aria-hidden="true" />
                  )}
                </button>
              </div>
              {errors.password && (
                <p id={`${ids.password}-error`} className="text-sm text-destructive">
                  {errors.password.message}
                </p>
              )}
            </div>

            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="size-4 accent-primary"
                {...register('rememberMe')}
              />
              <span>{t('login.rememberMe')}</span>
            </label>

            {formError && (
              <p
                id={ids.error}
                role="alert"
                className="rounded-xl border border-destructive/30 bg-destructive/8 px-3.5 py-3 text-sm text-destructive"
              >
                {formError}
              </p>
            )}

            <Button type="submit" size="lg" className="w-full" disabled={isSubmitting}>
              {isSubmitting && <Loader2 className="animate-spin" aria-hidden="true" />}
              {isSubmitting ? t('login.submitting') : t('login.submit')}
            </Button>
          </form>

          {apiMocksEnabled && (
            <div
              id={ids.hint}
              className="mt-8 flex gap-3 rounded-xl border bg-card px-4 py-3.5 text-sm text-muted-foreground"
            >
              <Info className="mt-0.5 size-4 shrink-0 text-link" aria-hidden="true" />
              <div className="space-y-2">
                <p>{t('login.mockHint', demoCredentials)}</p>
                <button
                  type="button"
                  onClick={fillDemo}
                  className="-mx-1 rounded-md px-1 py-0.5 font-medium text-link underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {t('login.fillDemo')}
                </button>
              </div>
            </div>
          )}
        </div>
      </ScreenMain>
    </div>
  )
}
