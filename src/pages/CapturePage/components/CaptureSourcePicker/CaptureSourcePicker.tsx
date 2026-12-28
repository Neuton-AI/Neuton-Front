import type React from 'react'
import { formatUploadSize } from '@/features/uploads/uploadSources'
import type { CapturePageModel } from '../../CapturePage.module'
import { CaptureDialog } from '../CaptureDialog/CaptureDialog'

interface ICaptureSourcePicker
  extends Pick<
    CapturePageModel,
    'sourcePickerOpen' | 'closeSourcePicker' | 'chooseSource' | 'policy'
  > {
  instant: boolean
}

export const CaptureSourcePicker: React.FC<ICaptureSourcePicker> = ({
  sourcePickerOpen,
  closeSourcePicker,
  chooseSource,
  policy,
  instant,
}) => {
  return (
    <CaptureDialog
      open={sourcePickerOpen}
      title="Choose upload source"
      className="capture-source-picker"
      instant={instant}
      onClose={closeSourcePicker}
    >
      <h2>Add a photo or file</h2>
      <p>
        Up to {policy.maxFiles} sources ·{' '}
        {formatUploadSize(policy.maxFileBytes)} each ·{' '}
        {formatUploadSize(policy.maxFiles * policy.maxFileBytes)} total
      </p>
      <button
        type="button"
        onClick={() => {
          chooseSource('gallery')
        }}
      >
        Photo gallery
      </button>
      <button
        type="button"
        onClick={() => {
          chooseSource('file')
        }}
      >
        Browse files
      </button>
      <button
        type="button"
        onClick={() => {
          chooseSource('camera')
        }}
      >
        Native camera (best quality)
      </button>
      <button
        type="button"
        className="capture-picker-cancel"
        onClick={closeSourcePicker}
      >
        Cancel
      </button>
    </CaptureDialog>
  )
}
