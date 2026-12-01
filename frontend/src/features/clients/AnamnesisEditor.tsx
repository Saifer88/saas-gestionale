import { AlertTriangle, Download, FileText, Paperclip, Trash2, X } from 'lucide-react'
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { isApiRequestError, NetworkError } from '@/api/http'
import type { ClientDetail } from '@/api/types'
import { ConfirmDialog } from '@/components/app/ConfirmDialog'
import { ResponsiveSheet } from '@/components/app/ResponsiveSheet'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { useLocale } from '@/i18n'
import { cn } from '@/lib/cn'
import { parseLocalDate, toLocalDate } from '@/lib/dates'
import { useIsDesktop } from '@/lib/useMediaQuery'
import { useSearchParamSheet } from '@/lib/useSearchParamSheet'
import {
  ANAMNESIS_FIELD_KEYS,
  anamnesisDraft,
  AnamnesisRequestTooLargeError,
  attachmentBlob,
  AttachmentTooLargeError,
  base64ByteLength,
  dateToSwiftSeconds,
  exceedsAnamnesisRequestLimit,
  fieldKind,
  fileToAttachment,
  getValue,
  inactiveEntries,
  legacyNote,
  newVersion,
  parseAnamnesis,
  removeVersion,
  setValue,
  swiftSecondsToDate,
  upsertVersion,
  type AnamnesisAttachment,
  type AnamnesisFieldKey,
  type AnamnesisVersion,
} from './domain/anamnesis'
import { Field, FormSection, SwitchRow } from './form'
import { formatBytes } from './format'
import { useSaveAnamnesis } from './useClients'

const FORM_ID = 'anamnesis-editor-form'

function downloadAttachment(attachment: AnamnesisAttachment) {
  const url = URL.createObjectURL(attachmentBlob(attachment))
  const link = document.createElement('a')
  link.href = url
  link.download = attachment.fileName
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => {
    URL.revokeObjectURL(url)
  }, 30_000)
}

type FieldTexts = Record<AnamnesisFieldKey, string>

function textsOf(version: AnamnesisVersion): FieldTexts {
  return Object.fromEntries(
    ANAMNESIS_FIELD_KEYS.map((field) => [field, getValue(version, field)]),
  ) as FieldTexts
}

/** The edited version: values outside the form (legacy note, inactive keys) are kept. */
function buildVersion(
  initial: AnamnesisVersion,
  draft: { date: number; title: string; texts: FieldTexts; attachments: AnamnesisAttachment[] },
): AnamnesisVersion {
  let version: AnamnesisVersion = {
    ...initial,
    date: draft.date,
    title: draft.title.trim(),
    attachments: draft.attachments,
  }
  for (const field of ANAMNESIS_FIELD_KEYS) version = setValue(version, field, draft.texts[field])
  return version
}

function sameVersion(a: AnamnesisVersion, b: AnamnesisVersion): boolean {
  const sorted = (values: Record<string, string>) => Object.entries(values).sort()
  return (
    a.date === b.date &&
    a.title === b.title &&
    JSON.stringify(sorted(a.values)) === JSON.stringify(sorted(b.values)) &&
    a.attachments.length === b.attachments.length &&
    a.attachments.every((file, index) => file.id === b.attachments[index]?.id)
  )
}

/**
 * One anamnesis version (`?anamnesi=<id|new>` on the client detail): Swift `AnamnesisEditor`.
 * Save = parse the current history, upsert this version, serialise, PUT the full draft.
 */
export function AnamnesisEditor({ client }: { client: ClientDetail }) {
  const { t } = useTranslation(['clients', 'common'])
  const isDesktop = useIsDesktop()
  const sheet = useSearchParamSheet('anamnesi')
  const save = useSaveAnamnesis()
  const versions = useMemo(() => parseAnamnesis(client.anamnesis), [client.anamnesis])
  const [dirty, setDirty] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // The version being edited is fixed when the sheet opens (and kept while it animates out).
  const [snapshot, setSnapshot] = useState<{
    session: number
    version: AnamnesisVersion | null
    client: ClientDetail
    history: AnamnesisVersion[]
  } | null>(null)
  if (sheet.isOpen && snapshot?.session !== sheet.session) {
    setSnapshot({
      session: sheet.session,
      client,
      history: versions,
      version:
        sheet.value === 'new'
          ? newVersion()
          : (versions.find((version) => version.id === sheet.value?.toUpperCase()) ?? null),
    })
    setDirty(false)
    setError(null)
  }

  const version = snapshot?.version ?? null
  const existsInHistory = !!version && !!snapshot?.history.some((item) => item.id === version.id)

  const persist = (
    update: (current: AnamnesisVersion[]) => AnamnesisVersion[],
    successMessage: string,
  ) => {
    if (!snapshot) return
    setError(null)
    save.mutate(
      { client: snapshot.client, update },
      {
        onSuccess: () => {
          setDirty(false)
          toast.success(successMessage)
          sheet.close()
        },
        onError: (cause) => {
          if (
            cause instanceof AnamnesisRequestTooLargeError ||
            (isApiRequestError(cause) && cause.status === 413)
          ) {
            setError(t('anamnesis.requestTooLarge'))
          } else if (isApiRequestError(cause) && cause.code === 'STALE_CLIENT') {
            setError(t('staleClient'))
          } else {
            setError(
              cause instanceof NetworkError
                ? t('common:errors.network')
                : t('common:errors.generic'),
            )
          }
        },
      },
    )
  }

  return (
    <ResponsiveSheet
      open={sheet.isOpen}
      onOpenChange={(next) => {
        if (!next) sheet.close()
      }}
      title={t('anamnesis.title')}
      description={t('anamnesis.description')}
      dirty={dirty}
      action={
        version && (
          <Button
            type="submit"
            form={FORM_ID}
            disabled={save.isPending}
            variant={isDesktop ? 'default' : 'ghost'}
            className={cn(!isDesktop && 'px-3 font-semibold text-link')}
          >
            {save.isPending ? t('common:actions.saving') : t('common:actions.save')}
          </Button>
        )
      }
    >
      {version && snapshot ? (
        <AnamnesisForm
          key={snapshot.session}
          initial={version}
          existsInHistory={existsInHistory}
          error={error}
          busy={save.isPending}
          exceedsRequestLimit={(next) =>
            exceedsAnamnesisRequestLimit(
              anamnesisDraft(
                snapshot.client.revision,
                snapshot.history,
                upsertVersion(snapshot.history, next),
              ),
            )
          }
          onDirtyChange={setDirty}
          onSave={(next) => {
            persist((current) => upsertVersion(current, next), t('anamnesis.saved'))
          }}
          onDelete={() => {
            persist((current) => removeVersion(current, version.id), t('anamnesis.deleted'))
          }}
        />
      ) : (
        <p className="flex items-start gap-2 text-[0.9375rem] text-muted-foreground">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          {t('anamnesis.notFound')}
        </p>
      )}
    </ResponsiveSheet>
  )
}

interface AnamnesisFormProps {
  initial: AnamnesisVersion
  existsInHistory: boolean
  error: string | null
  busy: boolean
  exceedsRequestLimit: (version: AnamnesisVersion) => boolean
  onDirtyChange: (dirty: boolean) => void
  onSave: (version: AnamnesisVersion) => void
  onDelete: () => void
}

function AnamnesisForm({
  initial,
  existsInHistory,
  error,
  busy,
  exceedsRequestLimit,
  onDirtyChange,
  onSave,
  onDelete,
}: AnamnesisFormProps) {
  const { t } = useTranslation(['clients', 'common'])
  const locale = useLocale()
  const id = useId()
  const fileInput = useRef<HTMLInputElement>(null)
  const [date, setDate] = useState(initial.date)
  const [title, setTitle] = useState(initial.title)
  const [texts, setTexts] = useState(() => textsOf(initial))
  const [attachments, setAttachments] = useState(initial.attachments)
  const [fileErrors, setFileErrors] = useState<string[]>([])
  const [readingFiles, setReadingFiles] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)

  const current = buildVersion(initial, { date, title, texts, attachments })
  const dirty = !sameVersion(
    current,
    buildVersion(initial, { ...initial, texts: textsOf(initial) }),
  )
  useEffect(() => {
    onDirtyChange(dirty)
  }, [dirty, onDirtyChange])

  const setText = (field: AnamnesisFieldKey, value: string) => {
    setTexts((previous) => ({ ...previous, [field]: value }))
  }

  const changeDay = (value: string) => {
    const day = parseLocalDate(value)
    if (!day) return
    // Like the Swift date picker: change the day, keep the time of day.
    const previous = swiftSecondsToDate(date)
    day.setHours(previous.getHours(), previous.getMinutes(), previous.getSeconds())
    setDate(dateToSwiftSeconds(day))
  }

  const addFiles = async (files: FileList | null) => {
    if (!files || files.length === 0 || readingFiles) return
    setReadingFiles(true)
    const added: AnamnesisAttachment[] = []
    const errors: string[] = []
    for (const file of Array.from(files)) {
      try {
        const attachment = await fileToAttachment(file)
        if (
          exceedsRequestLimit({ ...current, attachments: [...attachments, ...added, attachment] })
        ) {
          errors.push(t('anamnesis.requestTooLargeNamed', { name: file.name }))
          continue
        }
        added.push(attachment)
      } catch (cause) {
        errors.push(
          cause instanceof AttachmentTooLargeError
            ? t('anamnesis.fileTooLargeNamed', { name: file.name })
            : t('anamnesis.fileReadError', { name: file.name }),
        )
      }
    }
    setFileErrors(errors)
    if (added.length) setAttachments((previous) => [...previous, ...added])
    setReadingFiles(false)
  }

  const legacy = legacyNote(initial)
  const inactive = inactiveEntries(initial)

  return (
    <form
      id={FORM_ID}
      noValidate
      className="space-y-7"
      onSubmit={(event) => {
        event.preventDefault()
        if (readingFiles) {
          setFileErrors([t('anamnesis.filesLoading')])
        } else if (!busy) {
          onSave(current)
        }
      }}
    >
      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-2xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-[0.9375rem]"
        >
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden="true" />
          <div>
            <p className="font-semibold">{t('anamnesis.saveFailedTitle')}</p>
            <p className="text-muted-foreground">{error}</p>
          </div>
        </div>
      )}

      <FormSection title={t('anamnesis.sections.version')}>
        <Field label={t('anamnesis.versionDate')} htmlFor={`${id}-date`}>
          <Input
            id={`${id}-date`}
            type="date"
            required
            value={toLocalDate(swiftSecondsToDate(date))}
            onChange={(event) => {
              changeDay(event.target.value)
            }}
          />
        </Field>
        <Field label={t('anamnesis.versionTitle')} htmlFor={`${id}-title`}>
          <Input
            id={`${id}-title`}
            value={title}
            onChange={(event) => {
              setTitle(event.target.value)
            }}
          />
        </Field>
      </FormSection>

      <FormSection title={t('anamnesis.sections.form')}>
        {ANAMNESIS_FIELD_KEYS.map((field) => {
          const label = t(`anamnesis.fields.${field}`)
          const kind = fieldKind(field)
          const inputId = `${id}-${field}`
          if (kind === 'boolean') {
            return (
              <SwitchRow
                key={field}
                label={label}
                checked={texts[field] === 'true'}
                onCheckedChange={(on) => {
                  setText(field, on ? 'true' : '')
                }}
              />
            )
          }
          return (
            <Field key={field} label={label} htmlFor={inputId}>
              {kind === 'longText' ? (
                <Textarea
                  id={inputId}
                  rows={2}
                  className="max-h-[11rem] min-h-[4.5rem] resize-none"
                  value={texts[field]}
                  onChange={(event) => {
                    setText(field, event.target.value)
                  }}
                />
              ) : (
                <Input
                  id={inputId}
                  inputMode={kind === 'integer' ? 'numeric' : undefined}
                  pattern={kind === 'integer' ? '[0-9]*' : undefined}
                  className={cn(kind === 'integer' && 'tabular max-w-40')}
                  value={texts[field]}
                  onChange={(event) => {
                    setText(field, event.target.value)
                  }}
                />
              )}
            </Field>
          )
        })}
      </FormSection>

      <FormSection
        title={t('anamnesis.sections.attachments')}
        footer={t('anamnesis.attachmentsHint')}
        error={fileErrors.length ? fileErrors.join(' ') : null}
      >
        {attachments.length === 0 ? (
          <p className="px-4 py-3 text-[0.9375rem] text-muted-foreground">
            {t('anamnesis.noAttachments')}
          </p>
        ) : (
          <ul className="divide-y" aria-label={t('anamnesis.sections.attachments')}>
            {attachments.map((attachment) => (
              <li key={attachment.id} className="flex items-center gap-3 py-1.5 pr-1.5 pl-4">
                <FileText className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[0.9375rem]">{attachment.fileName}</p>
                  <p className="tabular text-xs text-muted-foreground">
                    {formatBytes(base64ByteLength(attachment.data), locale)}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={t('anamnesis.download', { name: attachment.fileName })}
                  onClick={() => {
                    downloadAttachment(attachment)
                  }}
                >
                  <Download aria-hidden="true" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                  aria-label={t('anamnesis.remove', { name: attachment.fileName })}
                  disabled={readingFiles}
                  onClick={() => {
                    setAttachments((previous) =>
                      previous.filter((file) => file.id !== attachment.id),
                    )
                  }}
                >
                  <X aria-hidden="true" />
                </Button>
              </li>
            ))}
          </ul>
        )}
        <div className="px-2 py-1.5">
          <input
            ref={fileInput}
            type="file"
            multiple
            disabled={readingFiles}
            className="sr-only"
            tabIndex={-1}
            aria-hidden="true"
            data-testid="anamnesis-file-input"
            onChange={(event) => {
              const input = event.currentTarget
              void addFiles(input.files).finally(() => {
                input.value = ''
              })
            }}
          />
          <Button
            type="button"
            variant="ghost"
            className="px-2 text-link"
            disabled={readingFiles}
            onClick={() => fileInput.current?.click()}
          >
            <Paperclip aria-hidden="true" />
            {t('anamnesis.addFile')}
          </Button>
        </div>
      </FormSection>

      {legacy && (
        <FormSection title={t('anamnesis.sections.legacy')}>
          <p className="px-4 py-3 text-[0.9375rem] whitespace-pre-line text-muted-foreground select-text">
            {legacy}
          </p>
        </FormSection>
      )}

      {inactive.length > 0 && (
        <FormSection
          title={t('anamnesis.sections.inactive')}
          footer={t('anamnesis.inactiveFooter')}
        >
          <dl className="divide-y">
            {inactive.map((entry) => (
              <div key={entry.key} className="px-4 py-3">
                <dt className="text-xs text-muted-foreground">{entry.key}</dt>
                <dd className="mt-0.5 text-[0.9375rem] whitespace-pre-line">{entry.value}</dd>
              </div>
            ))}
          </dl>
        </FormSection>
      )}

      {existsInHistory && (
        <div>
          <Button
            type="button"
            variant="outline"
            className="w-full text-destructive hover:text-destructive sm:w-auto"
            onClick={() => {
              setConfirmDelete(true)
            }}
          >
            <Trash2 aria-hidden="true" />
            {t('anamnesis.deleteVersion')}
          </Button>
        </div>
      )}

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={t('anamnesis.deleteTitle')}
        description={t('anamnesis.deleteBodyEditor')}
        confirmLabel={t('common:actions.delete')}
        destructive
        onConfirm={onDelete}
      />
    </form>
  )
}
