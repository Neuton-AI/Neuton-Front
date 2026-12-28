import type React from 'react'
import { useState } from 'react'
import { Navigate } from 'react-router-dom'
import { ErrorState } from '@/components/feedback'
import { useCapturePage, useIsRetiredCapture } from './CapturePage.module'
import { CaptureControls } from './components/CaptureControls/CaptureControls'
import { CaptureDropzone } from './components/CaptureDropzone/CaptureDropzone'
import { CaptureFileInputs } from './components/CaptureFileInputs/CaptureFileInputs'
import { CaptureHeader } from './components/CaptureHeader/CaptureHeader'
import { CaptureKinds } from './components/CaptureKinds/CaptureKinds'
import { CaptureReview } from './components/CaptureReview/CaptureReview'
import { CaptureSourcePicker } from './components/CaptureSourcePicker/CaptureSourcePicker'
import { CaptureViewport } from './components/CaptureViewport/CaptureViewport'
import './CapturePage.css'

export const CapturePage: React.FC = () => {
  if (useIsRetiredCapture()) {
    return <Navigate to="/orders" replace />
  }
  return <CaptureContent />
}

function CaptureContent() {
  const model = useCapturePage()
  const [instant, setInstant] = useState(false)
  return (
    <main
      className="capture-page"
      data-keyboard={instant || undefined}
      onPointerDownCapture={() => {
        setInstant(false)
      }}
      onKeyDownCapture={() => {
        setInstant(true)
      }}
    >
      <div
        className="capture-layout"
        data-captured={Boolean(model.current) || undefined}
        data-saved={model.stacked.length > 0 || undefined}
      >
        <CaptureHeader
          disabled={model.busy || model.adding}
          onClose={model.handleClose}
        />
        {model.canCapture ? (
          <>
            <CaptureViewport {...model} />
            <CaptureKinds
              kind={model.kind}
              availableKinds={model.availableKinds}
              disabled={model.total > 0 || model.locked}
              onSelect={model.setKind}
            />
            <CaptureControls {...model} instant={instant} />
            {!model.current && <CaptureDropzone {...model} />}
          </>
        ) : (
          !model.loading && (
            <ErrorState message="You don’t have permission to capture this document." />
          )
        )}
        <div className="capture-feedback" aria-live="polite">
          {model.error && <ErrorState message={model.error} />}
          {model.total >= model.policy.maxFiles && !model.busy && (
            <p>
              {model.total} of {model.policy.maxFiles} sources. Send your
              document or review to make changes.
            </p>
          )}
        </div>
      </div>
      <CaptureFileInputs {...model} />
      {model.canCapture && <CaptureSourcePicker {...model} instant={instant} />}
      {model.canCapture && (
        <CaptureReview
          model={model}
          instant={instant}
          setInstant={setInstant}
        />
      )}
    </main>
  )
}
