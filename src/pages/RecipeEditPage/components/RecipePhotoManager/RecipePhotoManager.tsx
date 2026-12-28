import type React from 'react'
import { useRef } from 'react'
import { IconCamera, IconClose } from '@/components/icons'
import { RecipePhotoImage } from '@/components/RecipePhotoImage/RecipePhotoImage'
import { Button } from '@/components/ui'
import {
  formatPhotoSizeMb,
  RECIPE_PHOTO_ACCEPT,
} from '@/features/recipes/photoModel'
import { runInBackground } from '@/lib/runInBackground'
import type { RecipeEditPageModel } from '../../RecipeEditPage.module'

interface IRecipePhotoManager {
  model: RecipeEditPageModel
}

export const RecipePhotoManager: React.FC<IRecipePhotoManager> = ({
  model,
}) => {
  const inputRef = useRef<HTMLInputElement>(null)
  const photoDraft = model.photoDraft
  const photos = photoDraft?.photos ?? []
  const previewPhotoId = photoDraft?.previewPhotoId ?? null
  const policy = model.uploadPolicy
  const maxFiles = policy?.maxFiles ?? 5
  const maxMb = policy ? formatPhotoSizeMb(policy.maxFileBytes) : 10
  const remainingSlots = Math.max(0, maxFiles - photos.length)
  const atCapacity = remainingSlots === 0
  const canAddPhotos = Boolean(policy) && !atCapacity && !model.busy

  let slotSummary = `${photos.length} of ${maxFiles} photos`
  if (!policy) {
    slotSummary = `${photos.length} photos`
  } else if (atCapacity) {
    slotSummary = `${photos.length} of ${maxFiles} photos · Gallery full`
  } else if (photos.length > 0) {
    const slotWord = remainingSlots === 1 ? 'slot' : 'slots'
    slotSummary = `${photos.length} of ${maxFiles} photos · ${remainingSlots} ${slotWord} left`
  }

  return (
    <section aria-label="Product photos" className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-eyebrow font-medium uppercase tracking-eyebrow text-ink-muted">
            PRODUCT PHOTOS
          </p>
          <p className="text-label text-ink-muted">{slotSummary}</p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          radius="input"
          disabled={!canAddPhotos}
          loading={model.preparingPhotos}
          onClick={() => inputRef.current?.click()}
        >
          <IconCamera className="h-4 w-4" />
          Add photos
        </Button>
        <input
          ref={inputRef}
          type="file"
          multiple
          accept={RECIPE_PHOTO_ACCEPT}
          aria-label="Add product photos"
          className="sr-only"
          disabled={!canAddPhotos}
          onChange={(event) => {
            if (event.target.files?.length) {
              runInBackground(model.addPhotos(event.target.files))
            }
            event.target.value = ''
          }}
        />
      </div>

      {!policy ? (
        <p className="rounded-input border border-hairline bg-surface-soft px-3 py-2 text-label text-ink-muted">
          Reconnect once to load your shop photo limit before adding photos.
        </p>
      ) : null}

      {policy && atCapacity ? (
        <p className="rounded-input border border-hairline bg-surface-soft px-3 py-2 text-label text-ink-muted">
          Remove a photo to add another.
        </p>
      ) : null}

      {model.blockedGallery ? (
        <div
          role="status"
          className="flex flex-col gap-2 rounded-card border border-semantic-warning bg-semantic-warning-soft p-3 text-label text-ink"
        >
          <p className="font-medium">
            Gallery full · {model.blockedGallery.addPhotoIds.length}{' '}
            {model.blockedGallery.addPhotoIds.length === 1 ? 'photo' : 'photos'}{' '}
            waiting to upload
          </p>
          <p className="text-12 text-ink-body">
            {photos.length < model.blockedGallery.maxFiles
              ? 'A slot is free. Save any removals first, then retry your pending upload.'
              : 'Remove a synced photo and save to make room, or abandon the pending upload.'}
          </p>
          {model.blockedGallery.retryError ? (
            <p
              role="alert"
              className="text-12 font-medium text-semantic-error-strong"
            >
              {model.blockedGallery.retryError}
            </p>
          ) : null}
          {model.galleryActionMessage ? (
            <p className="text-12 text-ink-muted">
              {model.galleryActionMessage}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2 pt-1">
            <Button
              type="button"
              size="sm"
              radius="input"
              disabled={model.busy}
              loading={model.galleryActionBusy}
              onClick={() => {
                runInBackground(model.retryBlockedGallery())
              }}
            >
              Retry
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              radius="input"
              disabled={model.busy}
              onClick={() => {
                runInBackground(model.abandonBlockedGallery())
              }}
            >
              Abandon upload
            </Button>
          </div>
        </div>
      ) : null}

      {model.photoError ? (
        <p
          role="alert"
          className="rounded-input border border-semantic-error bg-semantic-error-soft px-3 py-2 text-label text-semantic-error-strong"
        >
          {model.photoError}
        </p>
      ) : null}

      {photos.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-2 rounded-card border border-dashed border-hairline bg-surface-soft px-4 py-5 text-center">
          <IconCamera className="h-6 w-6 text-ink-muted-soft" />
          <p className="text-label font-medium text-ink">
            No finished-product photos yet
          </p>
          <p className="text-12 text-ink-muted">
            Add up to {maxFiles} JPEG, PNG, WebP, or HEIC photos (up to {maxMb}{' '}
            MB each). The first photo becomes the catalog preview.
          </p>
        </div>
      ) : (
        <ul
          className="grid grid-cols-3 gap-2.5"
          aria-label="Selected recipe photos"
        >
          {photos.map((photo, index) => {
            const isPreview = photo.id === previewPhotoId
            const draftUrl = photoDraft?.addedPreviewUrls[photo.id] ?? null
            const label = `Photo ${index + 1}`
            return (
              <li
                key={photo.id}
                className={`relative flex flex-col overflow-hidden rounded-card border bg-surface-card ${
                  isPreview
                    ? 'border-brand-primary ring-1 ring-brand-primary'
                    : 'border-hairline'
                }`}
              >
                <div className="relative aspect-square w-full overflow-hidden bg-surface-cream-strong">
                  <RecipePhotoImage
                    userId={model.userId}
                    shopId={model.activeShopId}
                    recipeId={model.recipeId}
                    photo={photo}
                    draftUrl={draftUrl}
                    alt={`${model.draft?.name || 'Recipe'} ${label}`}
                    className="h-full w-full object-cover"
                  />
                  <button
                    type="button"
                    aria-label={`Remove ${label}`}
                    disabled={model.busy}
                    onClick={() => {
                      model.removePhoto(photo.id)
                    }}
                    className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-pill bg-surface-dark/80 text-ink-on-dark"
                  >
                    <IconClose className="h-3.5 w-3.5" />
                  </button>
                  {photo.localOnly ? (
                    <span className="absolute bottom-1.5 left-1.5 rounded-chip bg-surface-dark/80 px-1.5 py-0.5 text-11 font-medium text-ink-on-dark">
                      Pending
                    </span>
                  ) : null}
                </div>
                <button
                  type="button"
                  disabled={model.busy || isPreview}
                  aria-pressed={isPreview}
                  aria-label={
                    isPreview
                      ? `${label} is card preview`
                      : `Set ${label} as card preview`
                  }
                  onClick={() => {
                    model.selectPreviewPhoto(photo.id)
                  }}
                  className={`w-full px-2 py-1.5 text-center text-11 font-medium transition-colors ${
                    isPreview
                      ? 'bg-brand-primary text-ink-on-primary'
                      : 'bg-surface-card text-ink-muted hover:text-ink'
                  }`}
                >
                  {isPreview ? 'Card preview' : 'Set preview'}
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
