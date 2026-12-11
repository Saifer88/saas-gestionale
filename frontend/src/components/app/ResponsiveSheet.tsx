import { useState, type CSSProperties, type ReactNode } from 'react'
import { Dialog as DialogPrimitive } from 'radix-ui'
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
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from '@/components/ui/drawer'
import { cn } from '@/lib/cn'
import { useIsDesktop } from '@/lib/useMediaQuery'
import { ConfirmDialog } from './ConfirmDialog'
import './sheet-reveal.css'

/** Last tap: where a "Nuovo" sheet starts its circular reveal. */
let lastTap: { x: number; y: number } | null = null
if (typeof document !== 'undefined') {
  document.addEventListener(
    'pointerdown',
    (event) => {
      lastTap = { x: event.clientX, y: event.clientY }
    },
    { capture: true, passive: true },
  )
}

function revealOrigin(): string {
  // Without a tap (keyboard, deep link): from the floating "+" corner.
  return lastTap ? `${lastTap.x}px ${lastTap.y}px` : 'calc(100% - 44px) calc(100% - 120px)'
}

interface ResponsiveSheetProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  /** Screen-reader description (visually hidden when omitted). */
  description?: string
  /** Unsaved changes: closing asks "Annullare le modifiche?" and swipe-to-dismiss is off. */
  dirty?: boolean
  /** Primary action (usually a submit button with `form="<id>"`). */
  action?: ReactNode
  /** Label of the dismiss button (default "Annulla"; "Chiudi" for read-only sheets). */
  cancelLabel?: string
  /** Override the dismiss button without changing escape or swipe dismissal. */
  onCancel?: () => void
  /**
   * Bottom action bar (Swift `safeAreaInset(edge: .bottom)` save bar): pinned under the content
   * on phones, in the dialog footer after the dismiss button on desktop.
   */
  footer?: ReactNode
  /** Creation sheet: on phones it opens full screen with a circle grown from the tapped point. */
  reveal?: boolean
  children: ReactNode
  className?: string
}

/**
 * Editor container: full-height vaul drawer below `lg`, centred dialog from `lg` up.
 * Mirrors Swift sheets with `interactiveDismissDisabled(isDirty)`.
 */
export function ResponsiveSheet({
  open,
  onOpenChange,
  title,
  description,
  dirty = false,
  action,
  cancelLabel,
  onCancel,
  footer,
  reveal = false,
  children,
  className,
}: ResponsiveSheetProps) {
  const { t } = useTranslation()
  const isDesktop = useIsDesktop()
  const [confirming, setConfirming] = useState(false)
  // Captured when the sheet opens, so the origin stays put while it is shown.
  const [origin, setOrigin] = useState<string | null>(null)
  if (reveal && open && origin === null) setOrigin(revealOrigin())
  if (!open && origin !== null) setOrigin(null)

  const requestClose = () => {
    if (dirty) setConfirming(true)
    else onOpenChange(false)
  }

  const handleOpenChange = (next: boolean) => {
    if (next) onOpenChange(true)
    else requestClose()
  }

  const confirm = (
    <ConfirmDialog
      open={confirming}
      onOpenChange={setConfirming}
      title={t('dirty.title')}
      description={t('dirty.description')}
      confirmLabel={t('dirty.discard')}
      cancelLabel={t('dirty.keepEditing')}
      destructive
      onConfirm={() => {
        setConfirming(false)
        onOpenChange(false)
      }}
    />
  )

  const describedBy = description ?? title

  if (isDesktop) {
    return (
      <>
        <Dialog open={open} onOpenChange={handleOpenChange}>
          <DialogContent
            className={cn(
              'flex max-h-[min(860px,calc(100dvh-4rem))] flex-col gap-0 p-0 sm:max-w-[640px]',
              className,
            )}
            onInteractOutside={(event) => {
              if (dirty) {
                event.preventDefault()
                setConfirming(true)
              }
            }}
            onEscapeKeyDown={(event) => {
              if (dirty) {
                event.preventDefault()
                setConfirming(true)
              }
            }}
          >
            <DialogHeader className="border-b px-6 pt-5 pb-4 text-left">
              <DialogTitle className="pr-10 font-display text-2xl">{title}</DialogTitle>
              <DialogDescription className={cn(!description && 'sr-only')}>
                {describedBy}
              </DialogDescription>
            </DialogHeader>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 py-5">
              {children}
            </div>
            <DialogFooter className="border-t px-6 py-4">
              <Button type="button" variant="ghost" onClick={onCancel ?? requestClose}>
                {cancelLabel ?? t('actions.cancel')}
              </Button>
              {action}
              {footer}
            </DialogFooter>
          </DialogContent>
        </Dialog>
        {confirm}
      </>
    )
  }

  if (reveal) {
    return (
      <>
        <DialogPrimitive.Root open={open} onOpenChange={handleOpenChange}>
          <DialogPrimitive.Portal>
            <DialogPrimitive.Content
              data-testid="sheet-reveal"
              className={cn(
                'sheet-reveal fixed inset-0 z-50 flex h-dvh flex-col bg-card outline-none',
                className,
              )}
              style={{ '--reveal-origin': origin ?? revealOrigin() } as CSSProperties}
              onEscapeKeyDown={(event) => {
                if (dirty) {
                  event.preventDefault()
                  setConfirming(true)
                }
              }}
            >
              <div
                data-reveal-header=""
                className="pt-safe grid grid-cols-[1fr_auto_1fr] items-center gap-2 border-b px-2 pb-2"
              >
                <Button
                  type="button"
                  variant="ghost"
                  className="justify-self-start px-3 text-link"
                  onClick={onCancel ?? requestClose}
                >
                  {cancelLabel ?? t('actions.cancel')}
                </Button>
                <DialogPrimitive.Title className="truncate text-center text-[1.0625rem] font-semibold">
                  {title}
                </DialogPrimitive.Title>
                <div className="justify-self-end">{action}</div>
                <DialogPrimitive.Description
                  className={cn('col-span-3 px-2', !description && 'sr-only')}
                >
                  {describedBy}
                </DialogPrimitive.Description>
              </div>
              <div
                data-reveal-body=""
                className={cn(
                  'min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pt-4',
                  !footer && 'pb-safe',
                )}
              >
                {children}
                <div className="h-6" aria-hidden="true" />
              </div>
              {footer && (
                <div
                  data-reveal-footer=""
                  className="pb-safe border-t bg-card/95 px-4 pt-3 backdrop-blur-sm"
                >
                  <div className="flex items-center justify-end gap-3 pb-3">{footer}</div>
                </div>
              )}
            </DialogPrimitive.Content>
          </DialogPrimitive.Portal>
        </DialogPrimitive.Root>
        {confirm}
      </>
    )
  }

  return (
    <>
      <Drawer
        open={open}
        onOpenChange={handleOpenChange}
        dismissible={!dirty}
        repositionInputs={false}
      >
        <DrawerContent
          className={cn('h-[calc(100dvh-env(safe-area-inset-top)-0.75rem)]', className)}
        >
          <DrawerHeader className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 border-b px-2 pt-1 pb-2 text-left">
            <Button
              type="button"
              variant="ghost"
              className="justify-self-start px-3 text-link"
              onClick={onCancel ?? requestClose}
            >
              {cancelLabel ?? t('actions.cancel')}
            </Button>
            <DrawerTitle className="truncate text-center text-[1.0625rem]">{title}</DrawerTitle>
            <div className="justify-self-end">{action}</div>
            <DrawerDescription className={cn('col-span-3 px-2', !description && 'sr-only')}>
              {describedBy}
            </DrawerDescription>
          </DrawerHeader>
          <div
            className={cn(
              'min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pt-4',
              !footer && 'pb-safe',
            )}
          >
            {children}
            <div className="h-6" aria-hidden="true" />
          </div>
          {footer && (
            <div className="pb-safe border-t bg-card/95 px-4 pt-3 backdrop-blur-sm">
              <div className="flex items-center justify-end gap-3 pb-3">{footer}</div>
            </div>
          )}
        </DrawerContent>
      </Drawer>
      {confirm}
    </>
  )
}
