import { Copy, Download, Share2 } from 'lucide-react'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { ApiRequestError } from '@/api/http'
import {
  EXPORT_CSV_SECTIONS,
  fetchExportCsv,
  fetchExportJson,
  saveBlob,
  shareFiles,
  type ExportOptions,
} from '@/api/export'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'

/** Settings page that downloads the studio's data (JSON or CSV) to hand to an AI assistant. */
export function ExportSettings() {
  const { t } = useTranslation('settings')
  const fromId = useId()
  const toId = useId()
  const personalId = useId()
  const personalHintId = useId()
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [personal, setPersonal] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)

  const invalidRange = from !== '' && to !== '' && from > to

  async function run(key: string, fileBase: string, extension: 'json' | 'csv', load: () => Promise<Blob>) {
    setBusy(key)
    try {
      saveBlob(await load(), `${fileBase}-${new Date().toISOString().slice(0, 10)}.${extension}`)
    } catch (failure) {
      toast.error(
        failure instanceof ApiRequestError && failure.status === 400
          ? failure.message
          : t('export.error'),
      )
    } finally {
      setBusy(null)
    }
  }

  const options: ExportOptions = { from, to, includePersonalData: personal }

  async function share() {
    setBusy('share')
    try {
      const day = new Date().toISOString().slice(0, 10)
      const files = await Promise.all(
        EXPORT_CSV_SECTIONS.map(async (section) => ({
          blob: await fetchExportCsv(section, options),
          name: `gestionale-${section}-${day}.csv`,
        })),
      )
      const result = await shareFiles(files)
      if (result === 'unsupported') toast.info(t('export.shareUnsupported'))
      if (result === 'needs-gesture') {
        // The files are ready: a fresh tap on the toast action opens the share sheet at once.
        toast(t('export.shareReady'), {
          duration: 30_000,
          action: {
            label: t('export.shareNow'),
            onClick: () => {
              void shareFiles(files).then((retry) => {
                if (retry === 'unsupported' || retry === 'needs-gesture') {
                  toast.info(t('export.shareUnsupported'))
                }
              })
            },
          },
        })
      }
    } catch {
      toast.error(t('export.error'))
    } finally {
      setBusy(null)
    }
  }

  async function copy() {
    setBusy('copy')
    try {
      await navigator.clipboard.writeText(await (await fetchExportJson(options)).text())
      toast.success(t('export.copied'))
    } catch {
      toast.error(t('export.error'))
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="space-y-5">
      <p className="text-sm text-muted-foreground">{t('export.intro')}</p>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor={fromId} className="mb-1.5 block text-[0.9375rem] font-medium">
            {t('export.from')}
          </label>
          <Input
            id={fromId}
            type="date"
            value={from}
            max={to || undefined}
            onChange={(event) => {
              setFrom(event.target.value)
            }}
          />
        </div>
        <div>
          <label htmlFor={toId} className="mb-1.5 block text-[0.9375rem] font-medium">
            {t('export.to')}
          </label>
          <Input
            id={toId}
            type="date"
            value={to}
            min={from || undefined}
            onChange={(event) => {
              setTo(event.target.value)
            }}
          />
        </div>
        <p className="col-span-2 -mt-1 text-sm text-muted-foreground">{t('export.rangeHint')}</p>
        {invalidRange && (
          <p role="alert" className="col-span-2 text-sm text-destructive">
            {t('export.invalidRange')}
          </p>
        )}
      </div>

      <div>
        <div className="flex items-start justify-between gap-4">
          <label htmlFor={personalId} className="text-[0.9375rem] font-medium">
            {t('export.personal')}
          </label>
          <Switch
            id={personalId}
            size="lg"
            checked={personal}
            aria-describedby={personalHintId}
            onCheckedChange={setPersonal}
          />
        </div>
        <p id={personalHintId} className="mt-1 text-sm text-muted-foreground">
          {t('export.personalHint')}
        </p>
      </div>

      <div className="space-y-2 border-t pt-5">
        <Button
          type="button"
          className="w-full"
          disabled={busy !== null || invalidRange}
          onClick={() => void run('json', 'gestionale-export', 'json', () => fetchExportJson(options))}
        >
          <Download aria-hidden="true" />
          {t('export.json')}
        </Button>
        <p className="text-sm text-muted-foreground">{t('export.jsonHint')}</p>
      </div>

      <div className="space-y-2">
        <h3 className="text-[0.9375rem] font-semibold">{t('export.aiTitle')}</h3>
        <div className="grid grid-cols-2 gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={busy !== null || invalidRange}
            onClick={() => void share()}
          >
            <Share2 aria-hidden="true" />
            {t('export.share')}
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={busy !== null || invalidRange}
            onClick={() => void copy()}
          >
            <Copy aria-hidden="true" />
            {t('export.copy')}
          </Button>
        </div>
        <p className="text-sm text-muted-foreground">{t('export.aiHint')}</p>
      </div>

      <div className="space-y-2">
        <h3 className="text-[0.9375rem] font-semibold">{t('export.csvTitle')}</h3>
        <div className="grid grid-cols-2 gap-2">
          {EXPORT_CSV_SECTIONS.map((section) => (
            <Button
              key={section}
              type="button"
              variant="outline"
              disabled={busy !== null || invalidRange}
              onClick={() =>
                void run(section, `gestionale-${section}`, 'csv', () =>
                  fetchExportCsv(section, options),
                )
              }
            >
              <Download aria-hidden="true" />
              {t(`export.sections.${section}`)}
            </Button>
          ))}
        </div>
      </div>

      <p className="text-sm text-muted-foreground">{t('export.privacyNote')}</p>
    </div>
  )
}
