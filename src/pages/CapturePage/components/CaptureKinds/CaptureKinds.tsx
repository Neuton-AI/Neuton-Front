import type React from 'react'
import type { CaptureKind } from '../../CapturePage.module'

const LABELS: Record<CaptureKind, string> = {
  receipt: 'Receipt',
  recipe: 'Recipe',
}

interface ICaptureKinds {
  kind: CaptureKind
  availableKinds: readonly CaptureKind[]
  disabled: boolean
  onSelect: (kind: CaptureKind) => void
}

export const CaptureKinds: React.FC<ICaptureKinds> = ({
  kind,
  availableKinds,
  disabled,
  onSelect,
}) => {
  return (
    <fieldset className="capture-kinds" aria-label="Document type">
      {availableKinds.map((key) => (
        <button
          key={key}
          type="button"
          aria-pressed={kind === key}
          disabled={disabled}
          onClick={() => {
            onSelect(key)
          }}
        >
          {LABELS[key]}
        </button>
      ))}
    </fieldset>
  )
}
