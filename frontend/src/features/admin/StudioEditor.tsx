import { AlertTriangle } from 'lucide-react'
import { useEffect, useId, useRef, useState, type SyntheticEvent } from 'react'
import { useTranslation } from 'react-i18next'
import type { AdminStudio } from '@/api/types'
import { ResponsiveSheet } from '@/components/app/ResponsiveSheet'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Field, FormSection } from '@/features/clients/form'
import { cn } from '@/lib/cn'
import { useIsDesktop } from '@/lib/useMediaQuery'
import { useSearchParamSheet } from '@/lib/useSearchParamSheet'
import {
  buildStudioDraft,
  initialStudioValues,
  validateStudio,
  type StudioErrors,
  type StudioFormValues,
} from './domain/draft'
import { adminErrorMessage } from './errors'
import { useAdminStudios, useSaveStudio } from './useAdmin'

const FORM_ID = 'admin-studio-editor-form'

/** Search param of the editor: `?studio=new` or `?studio=<id>`. */
export const STUDIO_PARAM = 'studio'

/** Studio editor sheet (`?studio=new` | `?studio=<id>`): name and IANA time zone. */
export function StudioEditor() {
  const { t } = useTranslation(['admin', 'common'])
  const isDesktop = useIsDesktop()
  const sheet = useSearchParamSheet(STUDIO_PARAM)
  const studios = useAdminStudios()
  const save = useSaveStudio()
  const [dirty, setDirty] = useState(false)
  const [session, setSession] = useState(sheet.session)
  if (session !== sheet.session) {
    setSession(sheet.session)
    setDirty(false)
  }

  const target = sheet.current
  const mode = target === 'new' ? 'new' : 'edit'
  const existing = mode === 'edit' ? studios.data?.find((s) => s.id === target) : undefined
  const unavailable = mode === 'edit' && (studios.isError || (studios.isSuccess && !existing))
  const ready = mode === 'new' || !!existing

  let content
  if (unavailable) {
    content = (
      <p role="alert" className="flex items-start gap-2 text-[0.9375rem] text-destructive">
        <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        {t('studio.unavailable')}
      </p>
    )
  } else if (!ready) {
    content = (
      <div role="status" aria-live="polite">
        <span className="sr-only">{t('common:status.loading')}</span>
        <Skeleton className="h-40 w-full rounded-2xl" />
      </div>
    )
  } else {
    content = (
      <StudioEditorForm
        key={`${target}-${sheet.session}`}
        studio={existing}
        onDirtyChange={setDirty}
        onSubmit={async (values) => {
          await save.mutateAsync({ id: existing?.id ?? null, draft: buildStudioDraft(values) })
          setDirty(false)
          sheet.close()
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
      title={mode === 'edit' ? t('studio.editTitle') : t('studio.newTitle')}
      description={t('studio.description')}
      dirty={dirty}
      action={
        <Button
          type="submit"
          form={FORM_ID}
          disabled={save.isPending || !ready || unavailable}
          variant={isDesktop ? 'default' : 'ghost'}
          className={cn(!isDesktop && 'px-3 font-semibold text-link')}
        >
          {save.isPending ? t('common:actions.saving') : t('common:actions.save')}
        </Button>
      }
    >
      {content}
    </ResponsiveSheet>
  )
}

interface StudioEditorFormProps {
  studio: AdminStudio | undefined
  onDirtyChange: (dirty: boolean) => void
  onSubmit: (values: StudioFormValues) => Promise<void>
}

function StudioEditorForm({ studio, onDirtyChange, onSubmit }: StudioEditorFormProps) {
  const { t } = useTranslation(['admin', 'common'])
  const id = useId()
  const ids = {
    name: `${id}-name`,
    nameError: `${id}-name-error`,
    zone: `${id}-zone`,
    zoneHint: `${id}-zone-hint`,
    zoneError: `${id}-zone-error`,
  }
  const [initial] = useState(() => initialStudioValues(studio))
  const [values, setValues] = useState(initial)
  const [errors, setErrors] = useState<StudioErrors>({})
  const [submitError, setSubmitError] = useState<string | null>(null)
  const nameRef = useRef<HTMLInputElement>(null)
  const zoneRef = useRef<HTMLInputElement>(null)

  const dirty = initial.name !== values.name || initial.timeZone !== values.timeZone
  useEffect(() => {
    onDirtyChange(dirty)
  }, [dirty, onDirtyChange])

  const set = <K extends keyof StudioFormValues>(key: K, value: StudioFormValues[K]) => {
    setValues((prev) => ({ ...prev, [key]: value }))
    setErrors((prev) => ({ ...prev, [key]: undefined }))
  }

  const handleSubmit = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault()
    setSubmitError(null)
    const found = validateStudio(values)
    setErrors(found)
    if (found.name) {
      nameRef.current?.focus()
      return
    }
    if (found.timeZone) {
      zoneRef.current?.focus()
      return
    }
    try {
      await onSubmit(values)
    } catch (error) {
      setSubmitError(adminErrorMessage(error, t))
    }
  }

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
            <p className="font-semibold">{t('studio.saveFailedTitle')}</p>
            <p className="text-muted-foreground">{submitError}</p>
          </div>
        </div>
      )}
      <FormSection>
        <Field
          label={t('studio.fields.name')}
          htmlFor={ids.name}
          error={errors.name ? t(`studio.validation.${errors.name}`) : undefined}
          errorId={ids.nameError}
        >
          <Input
            ref={nameRef}
            id={ids.name}
            value={values.name}
            autoComplete="off"
            autoCapitalize="words"
            enterKeyHint="next"
            aria-invalid={!!errors.name}
            aria-describedby={errors.name ? ids.nameError : undefined}
            onChange={(event) => {
              set('name', event.target.value)
            }}
          />
        </Field>
        <Field
          label={t('studio.fields.timeZone')}
          htmlFor={ids.zone}
          error={errors.timeZone ? t(`studio.validation.${errors.timeZone}`) : undefined}
          errorId={ids.zoneError}
          hint={<span id={ids.zoneHint}>{t('studio.hints.timeZone')}</span>}
        >
          <Input
            ref={zoneRef}
            id={ids.zone}
            value={values.timeZone}
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="done"
            aria-invalid={!!errors.timeZone}
            aria-describedby={errors.timeZone ? ids.zoneError : ids.zoneHint}
            onChange={(event) => {
              set('timeZone', event.target.value)
            }}
          />
        </Field>
      </FormSection>
    </form>
  )
}
