import type React from 'react'
import { DiagnosticId } from '@/components/ErrorBoundary/DiagnosticId'
import { InlineNotice } from '@/components/feedback'
import { runInBackground } from '@/lib/runInBackground'
import type { ReceiptDetailPageModel } from '../../ReceiptDetailPage.module'
import { ReceiptStatusIcon } from '../ReceiptDetailStatus/ReceiptDetailStatus'

interface IReceiptActions {
  model: ReceiptDetailPageModel
}

export const ReceiptActions: React.FC<IReceiptActions> = ({ model }) => {
  const receipt = model.receipt
  const { verifyError, verifyDiagnosticId } = model
  if (!receipt || (!model.canVerify && !verifyError)) return null
  return (
    <div className="flex shrink-0 flex-col gap-3 px-5">
      {verifyError ? (
        <InlineNotice tone="error">
          {verifyError}
          {verifyDiagnosticId && (
            <DiagnosticId
              key={verifyDiagnosticId}
              diagnosticId={verifyDiagnosticId}
            />
          )}
        </InlineNotice>
      ) : null}
      {model.canVerify && (
        <button
          type="button"
          disabled={model.verifyPending || receipt.items.length === 0}
          aria-busy={model.verifyPending}
          aria-describedby="receipt-review-description"
          onClick={() => {
            runInBackground(model.verify())
          }}
          className="pressable inline-flex h-12 items-center justify-center gap-2 rounded-card bg-brand-teal text-body font-semibold text-ink disabled:cursor-not-allowed disabled:opacity-45"
        >
          <ReceiptStatusIcon verified className="h-4.5 w-4.5 shrink-0" />
          {model.verifyPending ? 'Verifying…' : 'Verify Receipt'}
        </button>
      )}
    </div>
  )
}
