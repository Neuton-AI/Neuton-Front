import type React from 'react'
import type { Ref } from 'react'
import { Link } from 'react-router-dom'
import { DiagnosticId } from '@/components/ErrorBoundary/DiagnosticId'
import { runInBackground } from '@/lib/runInBackground'
import type { SyncError } from './errors'
import { useSyncPopup } from './SyncPopup.module'

interface ISyncPopup {
  rootRef?: Ref<HTMLElement>
  exiting?: boolean
  onExitEnd?: React.TransitionEventHandler<HTMLElement>
  tone: 'error' | 'success'
  title: string
  message: string
  errors: SyncError[]
  pending: number
  processing: number
  online: boolean
  opened: boolean
  setOpened: (update: (value: boolean) => boolean) => void
  retry: (quotaOperationId?: string) => void
  exportPending: () => Promise<void>
  onSignIn: () => void
  onRetryGallery?: (recipeId: string) => void
  onAbandonGallery?: (recipeId: string) => void
}

export const SyncPopup: React.FC<ISyncPopup> = ({
  rootRef,
  exiting = false,
  onExitEnd,
  tone,
  title,
  message,
  errors,
  opened,
  setOpened,
  retry,
  exportPending,
  onSignIn,
  onRetryGallery,
  onAbandonGallery,
}) => {
  const popup = useSyncPopup({
    title,
    message,
    errors,
    retry,
    exportPending,
    onSignIn,
    onRetryGallery,
    onAbandonGallery,
  })
  const {
    index,
    setIndex,
    selected,
    text,
    context,
    recoveryPath,
    recover,
    recoveryLabel,
    canExportDeniedWork,
    isGalleryFullConflict,
    retryGallery,
    abandonGallery,
  } = popup
  const expanded = opened && !exiting
  return (
    <aside
      ref={rootRef}
      className={`sync-popup sync-popup--${tone}`}
      aria-label="Sync status"
      aria-hidden={exiting || undefined}
      data-exiting={exiting ? 'true' : undefined}
      onTransitionEnd={onExitEnd}
    >
      <button
        type="button"
        className={`sync-popup__pill ${expanded ? 'sync-popup__pill--opened' : ''}`}
        aria-expanded={expanded}
        aria-label={text}
        onClick={() => {
          if (!exiting) setOpened((value) => !value)
        }}
      >
        <span className="sync-popup__disc" aria-hidden="true">
          {tone === 'error' ? (
            <svg
              aria-hidden="true"
              width="12"
              height="12"
              viewBox="0 0 20 20"
              fill="none"
            >
              <path
                d="M10 3.5v8"
                stroke="currentColor"
                strokeWidth="3"
                strokeLinecap="round"
              />
              <circle cx="10" cy="16" r="1.7" fill="currentColor" />
            </svg>
          ) : (
            <svg
              aria-hidden="true"
              width="10"
              height="10"
              viewBox="0 0 20 20"
              fill="none"
            >
              <path
                d="m4.5 10.5 4 4 7-8.5"
                stroke="currentColor"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          )}
        </span>
        {expanded && (
          <>
            <strong>{context}</strong>
            <span className="sync-popup__message">{text}</span>
          </>
        )}
        {!expanded && errors.length > 1 && (
          <span className="sync-popup__count">{errors.length}</span>
        )}
      </button>
      <span className="sr-only" role="status">
        {text}
      </span>
      {expanded && selected && (
        <div className="sync-popup__actions">
          {errors.length > 1 && (
            <button
              type="button"
              aria-label="Next issue"
              onClick={() => {
                setIndex((value) => value + 1)
              }}
            >
              {(index % errors.length) + 1}/{errors.length}
            </button>
          )}
          {selected.sourceIndex != null && (
            <span>File {selected.sourceIndex + 1}</span>
          )}
          {selected.savedLocally === false && <span>Change unsaved</span>}
          {selected.recovery === 'review-usage' && selected.savedLocally && (
            <span>Draft saved on this device</span>
          )}
          {recoveryPath &&
          [
            'request-access',
            'review-document',
            'resolve-conflict',
            'review-usage',
          ].includes(selected.recovery) ? (
            <Link to={recoveryPath}>{recoveryLabel}</Link>
          ) : (
            <button type="button" onClick={recover}>
              {recoveryLabel}
            </button>
          )}
          {isGalleryFullConflict && (
            <>
              <button type="button" onClick={retryGallery}>
                Retry
              </button>
              <button type="button" onClick={abandonGallery}>
                Abandon upload
              </button>
            </>
          )}
          {selected.recovery === 'review-usage' && (
            <button type="button" onClick={recover}>
              Retry draft
            </button>
          )}
          {canExportDeniedWork && (
            <button
              type="button"
              onClick={() => {
                runInBackground(exportPending())
              }}
            >
              Export work
            </button>
          )}
          {selected.technical.diagnosticId && (
            <DiagnosticId diagnosticId={selected.technical.diagnosticId} />
          )}
        </div>
      )}
    </aside>
  )
}
