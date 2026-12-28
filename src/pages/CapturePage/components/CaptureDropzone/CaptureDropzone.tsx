import type React from 'react'
import type { CapturePageModel } from '../../CapturePage.module'
import { IconUpload } from '../IconUpload/IconUpload'

type ICaptureDropzone = Pick<
  CapturePageModel,
  'locked' | 'total' | 'policy' | 'handleBrowse' | 'handleDrop'
>

export const CaptureDropzone: React.FC<ICaptureDropzone> = ({
  locked,
  total,
  policy,
  handleBrowse,
  handleDrop,
}) => {
  return (
    <button
      type="button"
      className="capture-action capture-upload"
      aria-label="Upload"
      disabled={locked || total >= policy.maxFiles}
      onClick={handleBrowse}
      onDragOver={(event) => {
        event.preventDefault()
      }}
      onDrop={handleDrop}
    >
      <span className="capture-action-circle">
        <IconUpload className="h-4.25 w-4.25" aria-hidden="true" />
      </span>
      <span>Upload</span>
    </button>
  )
}
