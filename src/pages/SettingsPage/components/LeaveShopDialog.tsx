import type React from 'react'
import { IconWarning } from '@/components/icons'

interface ILeaveShopDialog {
  open: boolean
  shopName: string
  message: string | null
  pending: boolean
  onConfirm: () => void
  onCancel: () => void
}

export const LeaveShopDialog: React.FC<ILeaveShopDialog> = ({
  open,
  shopName,
  message,
  pending,
  onConfirm,
  onCancel,
}) => {
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-6">
      <button
        type="button"
        aria-label="Close"
        onClick={onCancel}
        className="absolute inset-0 bg-surface-dark/45"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="leave-shop-title"
        aria-describedby="leave-shop-description"
        className="relative flex w-full max-w-dialog flex-col gap-4 rounded-dialog border border-hairline bg-white p-6 shadow-dialog"
      >
        <span className="flex h-11 w-11 items-center justify-center rounded-pill bg-semantic-warning-soft text-ink">
          <IconWarning className="h-5.5 w-5.5" />
        </span>
        <div className="flex flex-col gap-1.5">
          <h2
            id="leave-shop-title"
            className="text-20 font-bold leading-1.2 text-ink"
          >
            Leave this shop?
          </h2>
          <p
            id="leave-shop-description"
            className="text-14 leading-1.5 text-ink-muted"
          >
            You will lose access to {shopName} until an owner or admin invites
            you again.
          </p>
        </div>
        {message ? <p className="text-14 text-ink">{message}</p> : null}
        <div className="flex gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            disabled={pending}
            className="inline-flex h-11 flex-1 items-center justify-center rounded-control border border-hairline text-14 font-semibold text-ink disabled:opacity-40"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={pending}
            className="inline-flex h-11 flex-1 items-center justify-center rounded-control bg-semantic-danger text-14 font-semibold text-white disabled:opacity-40"
          >
            {pending ? 'Leaving…' : 'Leave shop'}
          </button>
        </div>
      </div>
    </div>
  )
}
