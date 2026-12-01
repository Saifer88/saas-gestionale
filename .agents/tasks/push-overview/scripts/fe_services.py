import re

p = 'src/features/services/domain/draft.ts'
s = open(p).read()

# header comment
a = s.index(' * The backend edits rates through their own endpoints')
b = s.index(' */', a)
s = s[:a] + """ * {@link buildServiceDraft} turns the form into the single atomic request (`POST/PUT
 * /api/services` with `rates`): the service and its rates are saved in one transaction, rates
 * not listed are archived (nothing is physically deleted) and a listed archived rate is restored.
""" + s[b:]

s = s.replace("""import type {
  ServiceRate,
  ServiceRateDraft,
  TrainingService,
  TrainingServiceDraft,
  Uuid,
} from '@/api/types'""", """import type { ServiceRate, TrainingService, TrainingServiceDraft, Uuid } from '@/api/types'""")

# orderedRates
a = s.index('/**\n * Rates in list order: `sortOrder` when the server sends it')
b = s.index('/** The active rates of a service in list order. */')
s = s[:a] + """/** Rates in list order (`sortOrder`; the first active one is the default). Stable. */
export function orderedRates(rates: readonly ServiceRate[]): ServiceRate[] {
  return rates
    .map((rate, index) => ({ rate, index }))
    .sort((a, b) => a.rate.sortOrder - b.rate.sortOrder || a.index - b.index)
    .map(({ rate }) => rate)
}

""" + s[b:]

# planSave section
a = s.index('export type SaveOperation =')
b = s.index('/** Whether two form states differ (dirty check). */')
s = s[:a] + """/**
 * The request body that saves `values` (valid, see {@link validateService}) over `original`
 * (undefined = new service): the service fields and every active rate in list order
 * (`sortOrder` = position; `id` only for saved rates). `cents` comes from `validateService`.
 *
 * `description` and `colorHex` are not edited by the Swift app: the existing values are
 * re-sent unchanged.
 */
export function buildServiceDraft(
  original: TrainingService | undefined,
  values: ServiceFormValues,
  cents: Record<string, number>,
): TrainingServiceDraft {
  return {
    name: values.name.trim(),
    description: original?.description ?? '',
    durationMinutes: values.durationMinutes,
    colorHex: original?.colorHex ?? '',
    rates: values.rates.map((rate, index) => ({
      ...(rate.id ? { id: rate.id } : {}),
      name: rate.name.trim(),
      priceCents: cents[rate.key] ?? 0,
      durationMinutes: rate.durationMinutes,
      sortOrder: index,
    })),
  }
}

""" + s[b:]
open(p, 'w').write(s)

# useServices.ts
p = 'src/features/services/useServices.ts'
s = open(p).read()
a = s.index('/**\n * What a save already created on the server.')
b = s.index('async function refresh(queryClient')
s = s[:a] + """interface SaveInput {
  original: TrainingService | undefined
  values: ServiceFormValues
  cents: Record<string, number>
}

/** One atomic request: `POST` (new) or `PUT` (existing) with the rates; returns the saved service. */
async function runSave({ original, values, cents }: SaveInput): Promise<TrainingService> {
  const draft = buildServiceDraft(original, values, cents)
  return original ? updateService(original.id, draft) : createService(draft)
}

""" + s[b:]
s = s.replace("""import {
  addServiceRate,
  archiveService,
  archiveServiceRate,
  createService,
  listServices,
  restoreService,
  restoreServiceRate,
  serviceKeys,
  updateService,
  updateServiceRate,
} from '@/api/services'
import type { TrainingService, Uuid } from '@/api/types'
import { planSave, type ServiceFormValues } from './domain/draft'""", """import {
  archiveService,
  createService,
  listServices,
  restoreService,
  serviceKeys,
  updateService,
} from '@/api/services'
import type { TrainingService } from '@/api/types'
import { buildServiceDraft, type ServiceFormValues } from './domain/draft'""")
s = s.replace("/** Saves a service and its rates; refreshes every services query (also after a partial save). */",
              "/** Saves a service and its rates in one request; refreshes every services query. */")
open(p, 'w').write(s)

# ServiceEditor.tsx
p = 'src/features/services/ServiceEditor.tsx'
s = open(p).read()
for a, b in [
    ("import { useEffect, useId, useRef, useState, type ReactNode, type SyntheticEvent } from 'react'",
     "import { useId, useRef, useState, type ReactNode, type SyntheticEvent } from 'react'"),
    ("import { emptyProgress, useRestoreService, useSaveService, useServices } from './useServices'",
     "import { useRestoreService, useSaveService, useServices } from './useServices'"),
    ("  const [submitError, setSubmitError] = useState<{ message: string; partial: boolean } | null>(null)\n  const progress = useRef(emptyProgress())\n",
     "  const [submitError, setSubmitError] = useState<string | null>(null)\n"),
    ("  useEffect(() => {\n    progress.current = emptyProgress()\n  }, [sheet.session])\n", ""),
    ("await save.mutateAsync({ original: existing, values, cents, progress: progress.current })",
     "await save.mutateAsync({ original: existing, values, cents })"),
    ("""      setSubmitError({
        message:
          error instanceof NetworkError ? t('common:errors.network') : t('common:errors.generic'),
        partial: progress.current.completed > 0,
      })""", """      setSubmitError(
        error instanceof NetworkError ? t('common:errors.network') : t('common:errors.generic'),
      )"""),
    ("  submitError: { message: string; partial: boolean } | null\n", "  submitError: string | null\n"),
    ("""            <p className="text-muted-foreground">{submitError.message}</p>
            {submitError.partial && (
              <p className="mt-1 text-muted-foreground">{t('editor.partialSave')}</p>
            )}""", """            <p className="text-muted-foreground">{submitError}</p>"""),
]:
    assert a in s, a[:70]
    s = s.replace(a, b, 1)
open(p, 'w').write(s)
print('done')
