import { useRef, useState } from 'react'

const feedbackDurationMs = 1500

type ClipboardWrite = (text: string) => Promise<void>

function clipboardWrite(): ClipboardWrite | undefined {
  const clipboard = Reflect.get(navigator, 'clipboard')
  if (
    typeof clipboard === 'object' &&
    'writeText' in clipboard &&
    typeof clipboard.writeText === 'function'
  ) {
    return (text: string) => clipboard.writeText(text)
  }
  return undefined
}

function selectOnly(element: HTMLElement | null): void {
  if (!element) return
  const selection = window.getSelection()
  if (!selection) return
  selection.removeAllRanges()
  const range = document.createRange()
  range.selectNodeContents(element)
  selection.addRange(range)
}

export function DiagnosticId({ diagnosticId }: { diagnosticId: string }) {
  const [feedback, setFeedback] = useState('')
  const identifier = useRef<HTMLSpanElement>(null)

  function handleCopy(): void {
    const writeText = clipboardWrite()
    if (writeText === undefined) {
      selectOnly(identifier.current)
      setFeedback('Copy the ID below')
      return
    }
    void writeText(diagnosticId).then(
      () => {
        setFeedback('Copied')
        setTimeout(() => {
          setFeedback('')
        }, feedbackDurationMs)
      },
      () => {
        selectOnly(identifier.current)
        setFeedback('Copy the ID below')
      },
    )
  }

  return (
    <span
      className="diagnostic-id flex w-full flex-col gap-2"
      data-testid="diagnostic-id"
    >
      <button
        type="button"
        onClick={handleCopy}
        className="inline-flex items-center justify-center gap-2 font-medium text-label border border-hairline rounded-input bg-surface-canvas px-3 h-10"
      >
        Copy diagnostic ID
      </button>
      {feedback !== '' && (
        <span className="text-label text-ink-muted-soft" aria-live="polite">
          {feedback}
        </span>
      )}
      <span
        ref={identifier}
        data-testid="diagnostic-id-value"
        className="text-body text-ink break-words"
      >
        {diagnosticId}
      </span>
    </span>
  )
}
