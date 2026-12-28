import { useId } from 'react'
import { useConfirmDialog } from '@/components/ConfirmDialog/ConfirmDialog.module'
import { IconInfo } from '@/components/icons'

const title = 'Save without unavailable items?'
const description =
  'Some items are no longer available and won’t be included in this order. Do you want to continue with the available items?'

type Props = {
  open: boolean
  onCancel: () => void
  onConfirm: () => void
}

export function UnavailableItemsDialog({ open, onCancel, onConfirm }: Props) {
  const id = useId()
  const { dialogRef, cancelRef, rendered, exiting, requestCancel, finishExit } =
    useConfirmDialog({
      open,
      onCancel,
      onConfirm,
      title,
      description,
      cancelLabel: 'Go back',
      confirmLabel: 'Save order',
    })
  if (!rendered) return null

  return (
    <div
      className={`overlay-scrim fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-ink/40 p-6 animate-fade-in ${exiting ? 'pointer-events-none' : ''}`}
      aria-hidden={exiting || undefined}
      data-exiting={exiting ? 'true' : undefined}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-description`}
        data-exiting={exiting ? 'true' : undefined}
        onTransitionEnd={finishExit}
        className="dialog-panel flex w-full max-w-dialog-sm flex-col gap-4 rounded-dialog border border-hairline bg-surface-canvas p-6 shadow-modal"
      >
        <div className="flex items-center gap-3">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-surface-card text-brand-primary-active">
            <IconInfo className="h-5 w-5" />
          </span>
          <h2
            id={`${id}-title`}
            className="font-display text-28/[30px] font-medium tracking-display-xs"
          >
            {title}
          </h2>
        </div>
        <p id={`${id}-description`} className="text-14/[22px] text-ink-muted">
          {description}
        </p>
        <div className="flex gap-2.5 pt-2 text-14 font-semibold">
          <button
            ref={cancelRef}
            type="button"
            onClick={() => {
              requestCancel()
            }}
            className="h-12 flex-1 rounded-input border border-hairline hover:bg-surface-soft"
          >
            Go back
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="h-12 flex-1 rounded-input bg-brand-primary text-ink-on-primary hover:bg-brand-primary-active"
          >
            Save order
          </button>
        </div>
      </div>
    </div>
  )
}
