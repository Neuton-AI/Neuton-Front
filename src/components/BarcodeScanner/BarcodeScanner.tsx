import type React from 'react'
import { IconClose, IconProductScan } from '@/components/icons'
import { runInBackground } from '@/lib/runInBackground'
import {
  type BarcodeScannerProps,
  useBarcodeScanner,
} from './BarcodeScanner.module'
import { BarcodeCamera } from './components/BarcodeCamera/BarcodeCamera'
import { ManualProductForm } from './components/ManualProductForm/ManualProductForm'

interface IBarcodeScanner extends BarcodeScannerProps {
  onDetected: BarcodeScannerProps['onDetected']
}

export const BarcodeScanner: React.FC<IBarcodeScanner> = ({ ...props }) => {
  const model = useBarcodeScanner(props)
  return (
    <div
      ref={model.dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby={model.titleId}
      className={`fixed inset-0 z-60 flex flex-col items-center overflow-y-auto pt-[max(var(--safe-top)+16px,16px)] ${model.manual ? 'bg-surface-canvas text-ink' : 'bg-surface-dark px-4 pb-[max(var(--safe-bottom)+32px,32px)] text-ink-on-dark'}`}
    >
      <BarcodeHeader {...props} model={model} />
      {model.manual && props.onManualSave ? (
        <ManualProductForm
          onSave={props.onManualSave}
          busy={Boolean(props.busy)}
          error={props.error}
          currency={props.currency ?? 'USD'}
          ingredient={props.ingredient}
        />
      ) : (
        <BarcodeCamera {...props} model={model} />
      )}
    </div>
  )
}

interface IBarcodeHeader extends BarcodeScannerProps {
  model: ReturnType<typeof useBarcodeScanner>
}

const BarcodeHeader: React.FC<IBarcodeHeader> = ({
  busy,
  model,
  startInManualMode,
}) => {
  const backToScanner = model.manual && !startInManualMode
  let closeLabel = model.manual ? 'Close product form' : 'Close barcode scanner'
  if (backToScanner) closeLabel = 'Back to barcode scanner'
  return (
    <header
      className={`relative mb-4 flex min-h-9 w-full items-center gap-3 ${model.manual ? 'max-w-stage px-4' : 'max-w-frame'}`}
    >
      <button
        ref={model.closeRef}
        type="button"
        aria-label={closeLabel}
        disabled={busy}
        onClick={() => {
          if (backToScanner) {
            model.changeMode(false)
          } else {
            model.close()
          }
        }}
        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full disabled:opacity-50 ${model.manual ? 'bg-surface-card' : 'bg-surface-dark-elevated'}`}
      >
        {model.manual ? (
          <span aria-hidden="true">←</span>
        ) : (
          <IconClose className="h-4.5 w-4.5" />
        )}
      </button>
      <h2
        id={model.titleId}
        className={
          model.manual
            ? 'flex-1 font-display text-card-value'
            : 'flex-1 text-center text-18 font-medium'
        }
      >
        {model.manual ? 'Add product' : 'Scan barcode'}
      </h2>
      {model.manual ? (
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            model.changeMode(false)
          }}
          className="flex items-center gap-1.5 text-sm font-medium text-brand-primary-active"
        >
          <IconProductScan />
          Scan
        </button>
      ) : (
        <button
          type="button"
          aria-label="Toggle flashlight"
          disabled={!model.torchAvailable || model.waiting}
          aria-pressed={model.torchOn}
          onClick={() => {
            runInBackground(model.toggleTorch())
          }}
          className="flex h-9 w-9 items-center justify-center rounded-full bg-surface-dark-elevated disabled:opacity-40"
        >
          <svg
            aria-hidden="true"
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <path d="M13 2 4 14h7l-1 8 9-12h-7z" />
          </svg>
        </button>
      )}
    </header>
  )
}
