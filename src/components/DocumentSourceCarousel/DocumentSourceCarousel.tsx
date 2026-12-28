import { type ReactNode, useState } from 'react'
import { Carousel } from '@/components/Carousel/Carousel'
import { useCarousel } from '@/components/Carousel/Carousel.module'
import { Skeleton } from '@/components/feedback'
import {
  IconChevronLeft,
  IconChevronRight,
  IconClose,
  IconDownload,
  IconExpand,
  IconEye,
} from '@/components/icons'
import type { DocumentSource, UploadContext } from '@/features/uploads/types'
import { runInBackground } from '@/lib/runInBackground'
import {
  useDocumentPreview,
  useFullscreenDocumentDialog,
  useOriginalDocument,
} from './DocumentSourceCarousel.module'
import './DocumentSourceCarousel.css'

interface SourceProps extends UploadContext {
  source: DocumentSource
}

interface DocumentSourceCarouselProps extends UploadContext {
  sources: DocumentSource[]
}

const sourceKey = (source: DocumentSource) =>
  `${source.sourceId}:${source.preview?.storagePath ?? source.storagePath}`

const iconButton =
  'pressable flex size-11 shrink-0 items-center justify-center rounded-full disabled:opacity-40'

function DocumentPreview({ source, ...context }: SourceProps) {
  const preview = useDocumentPreview(source, context)
  if (!source.preview || preview.failed) {
    return (
      <span className="flex h-full items-center justify-center px-4 text-center text-label">
        {preview.failed
          ? 'Preview could not be loaded.'
          : 'Preview unavailable.'}
      </span>
    )
  }
  if (!preview.url) return <Skeleton className="h-full w-full rounded-none" />
  return (
    <img
      src={preview.url}
      alt={source.originalFilename ?? 'Document preview'}
      width={source.preview.width}
      height={source.preview.height}
      decoding="async"
      draggable={false}
      onError={preview.handleImageError}
      className="h-full w-full select-none object-contain"
    />
  )
}

function OriginalActions({ source, ...context }: SourceProps) {
  const {
    filename,
    canAccess,
    pending,
    error,
    openOriginal,
    downloadOriginal,
  } = useOriginalDocument(source, context)

  return (
    <>
      <div className="flex min-w-0 flex-1 items-center justify-end gap-1">
        <span className="min-w-0 flex-1 truncate text-label" title={filename}>
          {filename}
        </span>
        <button
          type="button"
          aria-label={`View original ${filename}`}
          title="View original"
          disabled={!canAccess || pending !== null}
          onClick={() => {
            runInBackground(openOriginal())
          }}
          className={iconButton}
        >
          <IconEye className="size-5" />
        </button>
        <button
          type="button"
          aria-label={`Download original ${filename}`}
          title="Download original"
          disabled={!canAccess || pending !== null}
          onClick={() => {
            runInBackground(downloadOriginal())
          }}
          className={iconButton}
        >
          <IconDownload className="size-5" />
        </button>
      </div>
      {pending && (
        <p role="status" className="basis-full text-label">
          {pending === 'download'
            ? 'Downloading original…'
            : 'Opening original…'}
        </p>
      )}
      {error && (
        <p role="alert" className="basis-full text-label">
          {error}
        </p>
      )}
    </>
  )
}

function FullscreenDocumentDialog({
  children,
  onClose,
}: {
  children: ReactNode
  onClose: () => void
}) {
  const ref = useFullscreenDocumentDialog()
  return (
    <dialog
      ref={ref}
      aria-label="Fullscreen document previews"
      className="document-source-fullscreen"
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
    >
      <div className="flex h-full min-h-0 flex-col">
        <button
          type="button"
          aria-label="Close fullscreen previews"
          onClick={onClose}
          className={`${iconButton} mb-2 self-end`}
        >
          <IconClose className="size-5" />
        </button>
        {children}
      </div>
    </dialog>
  )
}

export function DocumentSourceCarousel({
  sources,
  ...context
}: DocumentSourceCarouselProps) {
  const [selectedIndex, setIndex] = useState(0)
  const [fullscreen, setFullscreen] = useState(false)
  const [instant, setInstant] = useState(false)
  const index = Math.min(selectedIndex, sources.length - 1)
  const controls = useCarousel({
    index,
    count: sources.length,
    setIndex,
    setInstant,
  })
  const selected = index < 0 ? undefined : sources.at(index)
  if (!selected) return null

  function renderViewer(selected: DocumentSource, expanded: boolean) {
    return (
      <>
        <Carousel
          label="Document previews"
          className={
            expanded
              ? 'min-h-0 flex-1'
              : 'h-37.5 rounded-card bg-surface-cream-strong'
          }
          items={sources}
          index={index}
          itemKey={sourceKey}
          controls={controls}
          instant={instant}
          renderSlide={(source) => (
            <DocumentPreview source={source} {...context} />
          )}
          overlay={
            !expanded && (
              <button
                type="button"
                aria-label={`Expand preview of ${selected.originalFilename ?? 'document'}`}
                aria-haspopup="dialog"
                onClick={() => {
                  setFullscreen(true)
                }}
                className="absolute inset-0 flex cursor-zoom-in items-start justify-end p-2 focus-visible:-outline-offset-2"
              >
                <span className="rounded-full bg-surface-dark/70 p-2 text-ink-on-dark">
                  <IconExpand className="size-4" />
                </span>
              </button>
            )
          }
        />
        <div className="mt-1 flex flex-wrap items-center gap-x-2">
          {sources.length > 1 && (
            <nav
              aria-label="Navigate document previews"
              className="flex items-center"
            >
              <button
                type="button"
                aria-label="Previous preview"
                disabled={index === 0}
                className={iconButton}
                onKeyDown={controls.gestures.onKeyDown}
                onClick={() => {
                  setInstant(false)
                  controls.step(-1)
                }}
              >
                <IconChevronLeft className="size-4" />
              </button>
              <span
                aria-live="polite"
                className="whitespace-nowrap text-label tabular-nums"
              >
                {index + 1} of {sources.length}
              </span>
              <button
                type="button"
                aria-label="Next preview"
                disabled={index === sources.length - 1}
                className={iconButton}
                onKeyDown={controls.gestures.onKeyDown}
                onClick={() => {
                  setInstant(false)
                  controls.step(1)
                }}
              >
                <IconChevronRight className="size-4" />
              </button>
            </nav>
          )}
          <OriginalActions
            key={sourceKey(selected)}
            source={selected}
            {...context}
          />
        </div>
      </>
    )
  }

  return (
    <>
      {renderViewer(selected, false)}
      {fullscreen && (
        <FullscreenDocumentDialog
          onClose={() => {
            setFullscreen(false)
          }}
        >
          {renderViewer(selected, true)}
        </FullscreenDocumentDialog>
      )}
    </>
  )
}
