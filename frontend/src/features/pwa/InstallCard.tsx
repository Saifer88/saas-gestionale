import { CheckCircle2, Download, Share, SquarePlus } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { isIosSafari, useDisplayMode } from './useDisplayMode'
import { SettingInfo } from '@/features/settings/SettingInfo'
import { useInstallPrompt } from './useInstallPrompt'

/** «Aggiungi alla schermata Home» steps (iOS Share sheet) or the generic browser-menu hint. */
export function InstallGuidance() {
  const { t } = useTranslation('settings')
  if (!isIosSafari()) {
    return <p className="text-[0.9375rem] text-muted-foreground">{t('install.genericHint')}</p>
  }
  const steps = [
    { icon: Share, text: t('install.iosSteps.share') },
    { icon: SquarePlus, text: t('install.iosSteps.add') },
    { icon: CheckCircle2, text: t('install.iosSteps.confirm') },
  ]
  return (
    <ol className="space-y-3" aria-label={t('install.iosTitle')}>
      {steps.map(({ icon: Icon, text }, index) => (
        <li key={text} className="flex items-start gap-3 text-[0.9375rem]">
          <span
            aria-hidden="true"
            className="grid size-7 shrink-0 place-items-center rounded-full bg-secondary text-sm font-semibold text-secondary-foreground tabular"
          >
            {index + 1}
          </span>
          <span className="flex min-h-7 flex-1 items-center gap-2">
            {text}
            <Icon aria-hidden="true" className="size-4 shrink-0 text-link" />
          </span>
        </li>
      ))}
    </ol>
  )
}

/** Settings › App: install button, iOS guidance, or «App installata». */
export function InstallCard() {
  const { t } = useTranslation('settings')
  const mode = useDisplayMode()
  const { canPrompt, justInstalled, promptInstall } = useInstallPrompt()
  const [busy, setBusy] = useState(false)

  if (mode === 'standalone' || justInstalled) {
    return (
      <div className="flex items-start gap-3" data-testid="install-card" data-state="installed">
        <CheckCircle2 aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-success" />
        <div>
          <p className="text-[0.9375rem] font-semibold">{t('install.installed')}</p>
          <p className="text-sm text-muted-foreground">{t('install.installedBody')}</p>
        </div>
      </div>
    )
  }

  return (
    <div data-testid="install-card" data-state={canPrompt ? 'prompt' : 'guide'}>
      <div className="mb-4 flex items-center gap-1.5">
        <p className="text-[0.9375rem] font-semibold">{t('install.title')}</p>
        <SettingInfo title={t('install.title')} text={t('install.body')} />
      </div>
      {canPrompt ? (
        <Button
          type="button"
          disabled={busy}
          onClick={() => {
            setBusy(true)
            void promptInstall().finally(() => {
              setBusy(false)
            })
          }}
        >
          <Download aria-hidden="true" />
          {t('install.action')}
        </Button>
      ) : (
        <InstallGuidance />
      )}
    </div>
  )
}
