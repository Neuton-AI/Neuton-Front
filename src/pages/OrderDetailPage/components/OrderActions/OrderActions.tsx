import { InlineNotice } from '@/components/feedback'
import { IconEdit } from '@/components/icons'
import { VerificationStatusIcon } from '@/components/VerificationStatus/VerificationStatus'
import { runInBackground } from '@/lib/runInBackground'
import type { OrderDetailPageModel } from '../../OrderDetailPage.module'

const actionClassName =
  'inline-flex h-12 min-w-0 flex-1 items-center justify-center gap-1 rounded-card px-1 text-body font-semibold xs:gap-2'
const iconClassName = 'h-4.5 w-4.5 shrink-0'

export function OrderActions({ model }: { model: OrderDetailPageModel }) {
  const status = model.order?.status
  if (status === 'delivered') {
    if (!model.canUndoDelivery) return null
    return (
      <div className="shrink-0 px-5">
        <fieldset
          aria-label="Order actions"
          className="flex border-t border-hairline-soft pt-3"
        >
          <button
            type="button"
            onClick={model.openUndo}
            className={`${actionClassName} pressable border border-hairline bg-surface-canvas text-ink`}
          >
            Undo delivery
          </button>
        </fieldset>
      </div>
    )
  }
  if (status !== 'processing') return null
  if (!model.canCancel && !model.canEdit && !model.canMarkDelivered) return null

  const actionPending = model.cancellation.pending || model.markOrderPending

  return (
    <div className="shrink-0 px-5">
      <div className="flex flex-col gap-3 border-t border-hairline-soft pt-3">
        {model.canMarkDelivered && model.markError ? (
          <InlineNotice tone="error">{model.markError}</InlineNotice>
        ) : null}
        <fieldset aria-label="Order actions" className="flex gap-3">
          {model.canCancel && (
            <button
              type="button"
              className={`${actionClassName} pressable bg-semantic-error-soft text-semantic-error-strong disabled:opacity-45`}
              disabled={actionPending}
              aria-busy={model.cancellation.pending}
              onClick={model.cancellation.start}
            >
              <svg
                aria-hidden="true"
                className={iconClassName}
                viewBox="0 0 48 48"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M6 4l4 2 4-2 4 2 4-2-2 7 2 7-2 6 2 7-2 7 2 6-4-2-4 2-4-2-4 2Z M17 16h-1a4 4 0 0 0 0 8h1m0 8h-5" />
                <path
                  transform="rotate(9 28 37)"
                  d="M28 4l4 2 4-2 4 2 4-2v40l-4-2-4 2-4-2-4 2-2-6 2-7-2-7 2-6-2-7 2-7Z M31 16h6m-6 8h2a4 4 0 0 1 0 8h-2"
                />
              </svg>
              Cancel
            </button>
          )}
          {model.canEdit && (
            <button
              type="button"
              disabled={actionPending}
              onClick={model.edit}
              className={`${actionClassName} pressable border border-hairline bg-surface-canvas text-ink disabled:cursor-not-allowed disabled:opacity-45`}
            >
              <IconEdit className={iconClassName} strokeWidth={1.5} />
              Edit
            </button>
          )}
          {model.canMarkDelivered && (
            <button
              type="button"
              className={`${actionClassName} pressable bg-brand-teal text-ink disabled:opacity-45`}
              disabled={actionPending}
              aria-busy={model.markOrderPending}
              onClick={() => {
                runInBackground(model.markDelivered())
              }}
            >
              <VerificationStatusIcon verified className={iconClassName} />
              Deliver
            </button>
          )}
        </fieldset>
      </div>
    </div>
  )
}
