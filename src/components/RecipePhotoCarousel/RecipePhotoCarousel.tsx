import type React from 'react'
import type { ReactNode } from 'react'
import { Carousel } from '@/components/Carousel/Carousel'
import {
  IconChevronLeft,
  IconChevronRight,
  IconClose,
  IconExpand,
} from '@/components/icons'
import { RecipePhotoImage } from '@/components/RecipePhotoImage/RecipePhotoImage'
import type { RecipePhoto } from '@/features/recipes/types'
import type { ShopId, UserId } from '@/lib/queryTypes'
import {
  useFullscreenPhotoDialog,
  useRecipePhotoCarousel,
} from './RecipePhotoCarousel.module'
import './RecipePhotoCarousel.css'

interface IRecipePhotoCarousel {
  userId: UserId
  shopId: ShopId
  recipeId: string
  recipeName: string
  photos: readonly RecipePhoto[]
  previewPhotoId?: string | null
}

const overlayArrowButton =
  'pointer-events-auto pressable absolute top-1/2 flex size-11 -translate-y-1/2 items-center justify-center rounded-full bg-surface-dark/80 text-ink-on-dark disabled:opacity-40'

const fullscreenArrowButton =
  'pressable flex size-11 shrink-0 items-center justify-center rounded-full bg-surface-dark-elevated/80 text-ink-on-dark disabled:opacity-40'

function FullscreenPhotoDialog({
  recipeName,
  children,
  onClose,
}: {
  recipeName: string
  children: ReactNode
  onClose: () => void
}) {
  const ref = useFullscreenPhotoDialog()
  return (
    <dialog
      ref={ref}
      aria-label="Fullscreen product photos"
      className="recipe-photo-fullscreen"
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
    >
      <div className="recipe-photo-fullscreen-shell">
        <header className="relative mx-4 mb-4 flex h-9 shrink-0 items-center justify-center">
          <button
            type="button"
            aria-label="Close fullscreen photos"
            onClick={onClose}
            className="pressable absolute left-0 flex size-9 items-center justify-center rounded-full bg-surface-dark-elevated text-ink-on-dark"
          >
            <IconClose className="size-4.5" strokeWidth={1.5} />
          </button>
          <h2 className="truncate px-12 text-18 font-medium leading-140 text-ink-on-dark">
            {recipeName}
          </h2>
        </header>
        {children}
        <div className="mt-auto px-4 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="pressable flex h-14 w-full items-center justify-center rounded-input bg-brand-primary text-16 font-semibold leading-16 text-ink-on-primary"
          >
            Done
          </button>
        </div>
      </div>
    </dialog>
  )
}

export const RecipePhotoCarousel: React.FC<IRecipePhotoCarousel> = ({
  userId,
  shopId,
  recipeId,
  recipeName,
  photos,
  previewPhotoId,
}) => {
  const {
    orderedPhotos,
    index,
    fullscreen,
    setFullscreen,
    instant,
    controls,
    step,
  } = useRecipePhotoCarousel({ photos, previewPhotoId })

  const activePhoto = index < 0 ? undefined : orderedPhotos.at(index)
  if (!activePhoto) return null

  const hasMultiple = orderedPhotos.length > 1

  return (
    <div className="flex flex-col">
      <Carousel
        label="Finished-product photos"
        className="h-44 rounded-input bg-surface-soft"
        items={orderedPhotos}
        index={index}
        itemKey={(photo) => photo.id}
        controls={controls}
        instant={instant}
        renderSlide={(photo, slideIndex) => (
          <RecipePhotoImage
            userId={userId}
            shopId={shopId}
            recipeId={recipeId}
            photo={photo}
            alt={`${recipeName} photo ${slideIndex + 1} of ${orderedPhotos.length}`}
            className="h-full w-full select-none object-cover"
            loading={slideIndex === index ? 'eager' : 'lazy'}
            variant="hero"
          />
        )}
        overlay={
          <>
            <button
              type="button"
              aria-label={`View ${recipeName} photo ${index + 1} full screen`}
              aria-haspopup="dialog"
              onClick={() => {
                setFullscreen(true)
              }}
              className="absolute inset-0 z-0 cursor-zoom-in focus-visible:-outline-offset-2"
            >
              <span className="pressable absolute right-2 top-2 flex size-11 items-center justify-center rounded-full bg-surface-dark/80 text-ink-on-primary">
                <IconExpand className="size-4.5" strokeWidth={1.8} />
              </span>
            </button>
            {hasMultiple ? (
              <nav
                aria-label="Navigate product photos"
                className="pointer-events-none absolute inset-0 z-10"
              >
                <button
                  type="button"
                  aria-label="Previous photo"
                  disabled={index === 0}
                  className={`${overlayArrowButton} left-2`}
                  onClick={() => {
                    step(-1)
                  }}
                >
                  <IconChevronLeft className="size-5" strokeWidth={1.8} />
                </button>
                <button
                  type="button"
                  aria-label="Next photo"
                  disabled={index === orderedPhotos.length - 1}
                  className={`${overlayArrowButton} right-2`}
                  onClick={() => {
                    step(1)
                  }}
                >
                  <IconChevronRight className="size-5" strokeWidth={1.8} />
                </button>
                <span
                  aria-live="polite"
                  className="absolute bottom-2 left-1/2 flex min-w-13 -translate-x-1/2 items-center justify-center whitespace-nowrap rounded-pill bg-surface-dark/80 px-3 py-1 text-12 font-semibold leading-17 text-ink-on-primary tabular-nums"
                >
                  {index + 1} of {orderedPhotos.length}
                </span>
              </nav>
            ) : null}
          </>
        }
      />

      {fullscreen ? (
        <FullscreenPhotoDialog
          recipeName={recipeName}
          onClose={() => {
            setFullscreen(false)
          }}
        >
          <Carousel
            label="Finished-product photos"
            className={
              hasMultiple
                ? 'recipe-photo-fullscreen-carousel'
                : 'recipe-photo-fullscreen-carousel--single'
            }
            items={orderedPhotos}
            index={index}
            itemKey={(photo) => photo.id}
            controls={controls}
            instant={instant}
            renderSlide={(photo, slideIndex) => (
              <RecipePhotoImage
                userId={userId}
                shopId={shopId}
                recipeId={recipeId}
                photo={photo}
                alt={`${recipeName} photo ${slideIndex + 1} of ${orderedPhotos.length}`}
                className="h-full w-full select-none object-contain"
                loading={slideIndex === index ? 'eager' : 'lazy'}
                variant="fullscreen"
              />
            )}
          />
          {hasMultiple ? (
            <nav
              aria-label="Navigate product photos"
              className="my-4 flex shrink-0 items-center justify-center gap-6"
            >
              <button
                type="button"
                aria-label="Previous photo"
                disabled={index === 0}
                className={fullscreenArrowButton}
                onKeyDown={controls.gestures.onKeyDown}
                onClick={() => {
                  step(-1)
                }}
              >
                <IconChevronLeft className="size-5" strokeWidth={1.8} />
              </button>
              <span
                aria-live="polite"
                className="whitespace-nowrap text-14 font-semibold leading-20 text-ink-on-primary tabular-nums"
              >
                {index + 1} of {orderedPhotos.length}
              </span>
              <button
                type="button"
                aria-label="Next photo"
                disabled={index === orderedPhotos.length - 1}
                className={fullscreenArrowButton}
                onKeyDown={controls.gestures.onKeyDown}
                onClick={() => {
                  step(1)
                }}
              >
                <IconChevronRight className="size-5" strokeWidth={1.8} />
              </button>
            </nav>
          ) : null}
        </FullscreenPhotoDialog>
      ) : null}
    </div>
  )
}
