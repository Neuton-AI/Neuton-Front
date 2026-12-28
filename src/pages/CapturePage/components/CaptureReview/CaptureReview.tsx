import type React from 'react'
import { Carousel } from '@/components/Carousel/Carousel'
import { useCarousel } from '@/components/Carousel/Carousel.module'
import { IconClose } from '@/components/icons'
import type { CapturePageModel } from '../../CapturePage.module'
import { CaptureDialog } from '../CaptureDialog/CaptureDialog'
import { SourcePreview } from '../SourcePreview/SourcePreview'
import { CaptureReviewActions } from './CaptureReviewActions/CaptureReviewActions'

interface ICaptureReview {
  model: CapturePageModel
  instant: boolean
  setInstant: (instant: boolean) => void
}

export const CaptureReview: React.FC<ICaptureReview> = ({
  model,
  instant,
  setInstant,
}) => {
  const sources = model.reviewSources
  const review = useCarousel({
    index: model.reviewIndex,
    count: sources.length,
    setIndex: model.setReviewIndex,
    setInstant,
  })
  const selected =
    model.reviewIndex === null ? null : (sources.at(model.reviewIndex) ?? null)
  return (
    <CaptureDialog
      open={model.reviewIndex !== null}
      title="Review document sources"
      className="capture-review"
      instant={instant}
      onClose={model.closeReview}
    >
      <header className="capture-header">
        <button
          type="button"
          className="capture-close"
          aria-label="Close review"
          onClick={model.closeReview}
        >
          <IconClose className="h-4.5 w-4.5" />
        </button>
        <h2>Review</h2>
      </header>
      <Carousel
        label="Document sources"
        className="capture-carousel"
        items={sources}
        index={model.reviewIndex}
        itemKey={(source) => source.id}
        controls={review}
        renderSlide={(source, index) => (
          <>
            <SourcePreview source={source} />
            <span className="capture-review-count">
              {index + 1} of {sources.length}
            </span>
          </>
        )}
      />
      <nav className="capture-review-nav" aria-label="Navigate sources">
        <button
          type="button"
          disabled={model.reviewIndex === 0}
          onClick={() => {
            review.step(-1)
          }}
        >
          ← Previous
        </button>
        <span aria-live="polite">
          {(model.reviewIndex ?? 0) + 1} of {sources.length}
        </span>
        <button
          type="button"
          disabled={model.reviewIndex === sources.length - 1}
          onClick={() => {
            review.step(1)
          }}
        >
          Next →
        </button>
      </nav>
      <CaptureReviewActions
        selected={selected}
        reviewIndex={model.reviewIndex}
        count={sources.length}
        disabled={model.locked}
        deleteSource={model.deleteSource}
        replaceSource={model.replaceSource}
        moveSource={model.moveSource}
      />
      <button
        type="button"
        className="capture-review-done"
        onClick={model.closeReview}
      >
        Done
      </button>
    </CaptureDialog>
  )
}
