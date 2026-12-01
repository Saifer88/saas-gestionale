import { Check, Copy, TriangleAlert } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { formatDateTime } from '@/lib/dates'

/** The secret to hand over once, with who it is for. Lives in component state only. */
export interface TemporaryPasswordInfo {
  kind: 'created' | 'reset'
  displayName: string
  email: string
  password: string
  expiresAt: string
}

interface TemporaryPasswordDialogProps {
  info: TemporaryPasswordInfo | null
  onClose: () => void
}

const COPIED_MS = 2500

/**
 * Shows a temporary password once (account creation, reset): monospace, copy button, expiry,
 * and a warning that it will not be shown again. It closes only with the explicit button (no
 * Escape, no click outside, no corner "x"), so it is never dismissed by accident before the
 * admin has copied it. The password is never stored: closing drops it.
 */
export function TemporaryPasswordDialog({ info, onClose }: TemporaryPasswordDialogProps) {
  const { t } = useTranslation('admin')
  return (
    <Dialog
      open={info !== null}
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <DialogContent
        showCloseButton={false}
        className="sm:max-w-md"
        onInteractOutside={(event) => {
          event.preventDefault()
        }}
        onEscapeKeyDown={(event) => {
          event.preventDefault()
        }}
      >
        <DialogHeader className="text-left">
          <DialogTitle className="font-display text-2xl">
            {info?.kind === 'reset'
              ? t('temporaryPassword.titleReset')
              : t('temporaryPassword.titleCreated')}
          </DialogTitle>
          <DialogDescription>
            {info &&
              t('temporaryPassword.description', { name: info.displayName, email: info.email })}
          </DialogDescription>
        </DialogHeader>
        {info && <PasswordPanel key={info.password} info={info} />}
        <DialogFooter>
          <Button type="button" onClick={onClose}>
            {t('temporaryPassword.close')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** The password, the copy action and the warnings (state resets for every new password). */
function PasswordPanel({ info }: { info: TemporaryPasswordInfo }) {
  const { t } = useTranslation('admin')
  const [copied, setCopied] = useState<'idle' | 'copied' | 'failed'>('idle')
  const passwordRef = useRef<HTMLElement>(null)
  const timer = useRef<number | undefined>(undefined)

  useEffect(
    () => () => {
      window.clearTimeout(timer.current)
    },
    [],
  )

  const copy = async () => {
    window.clearTimeout(timer.current)
    try {
      await navigator.clipboard.writeText(info.password)
      setCopied('copied')
      timer.current = window.setTimeout(() => {
        setCopied('idle')
      }, COPIED_MS)
    } catch {
      // Clipboard unavailable (insecure context, denied): select it so it can be copied by hand.
      const node = passwordRef.current
      if (node) {
        const range = document.createRange()
        range.selectNodeContents(node)
        const selection = window.getSelection()
        selection?.removeAllRanges()
        selection?.addRange(range)
      }
      setCopied('failed')
    }
  }

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <p className="text-[0.8125rem] font-semibold tracking-wide text-muted-foreground uppercase">
          {t('temporaryPassword.label')}
        </p>
        <div className="flex items-center gap-2 rounded-xl border bg-muted px-3 py-2.5">
          <code
            ref={passwordRef}
            data-testid="temporary-password"
            className="min-w-0 flex-1 font-mono text-xl tracking-wider break-all select-all"
          >
            {info.password}
          </code>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              void copy()
            }}
          >
            {copied === 'copied' ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
            {copied === 'copied' ? t('temporaryPassword.copied') : t('temporaryPassword.copy')}
          </Button>
        </div>
        <p role="status" aria-live="polite" className="min-h-5 text-sm text-destructive">
          {copied === 'failed' ? t('temporaryPassword.copyFailed') : ''}
        </p>
      </div>
      <p className="flex items-start gap-2 rounded-xl border border-warning/40 bg-warning/10 px-3 py-2.5 text-sm font-medium text-warning">
        <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        {t('temporaryPassword.warning')}
      </p>
      <p className="text-sm text-muted-foreground">
        {t('temporaryPassword.expires', { date: formatDateTime(info.expiresAt) })}
      </p>
    </div>
  )
}
