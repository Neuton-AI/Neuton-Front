import type React from 'react';
import type { ReactNode } from 'react';
import { Carousel } from '@/components/Carousel/Carousel';
import {
  IconChevronLeft,
  IconChevronRight,
  IconClose,
  IconExpand,
} from '@/components/icons';
import { RecipePhotoImage } from '@/components/RecipePhotoImage/RecipePhotoImage';
import type { RecipePhoto } from '@/features/recipes/types';
import type { ShopId, UserId } from '@/lib/queryTypes';
import {
  useFullscreenPhotoDialog,
  useRecipePhotoCarousel,
} from './RecipePhotoCarousel.module';
import '@/components/DocumentSourceCarousel/DocumentSourceCarousel.css';

interface IRecipePhotoCarousel {
  userId: UserId;
  shopId: ShopId;
  recipeId: string;
  recipeName: string;
  photos: readonly RecipePhoto[];
  previewPhotoId?: string | null;
}

const iconButton =
  'pressable flex size-11 shrink-0 items-center justify-center rounded-full disabled:opacity-40';

function FullscreenPhotoDialog({
  children,
  onClose,
}: {
  children: ReactNode;
  onClose: () => void;
}) {
  const ref = useFullscreenPhotoDialog();
  return (
    <dialog
      ref={ref}
      role="dialog"
      aria-label="Fullscreen product photos"
      className="document-source-fullscreen"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <div className="flex h-full min-h-0 flex-col">
        <button
          type="button"
          aria-label="Close fullscreen photos"
          onClick={onClose}
          className={`${iconButton} mb-2 self-end`}
        >
          <IconClose className="size-5" />
        </button>
        {children}
      </div>
    </dialog>
  );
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
    jumpTo,
  } = useRecipePhotoCarousel({ photos, previewPhotoId });

  const activePhoto = orderedPhotos[index];
  if (!activePhoto) return null;

  function renderViewer(expanded: boolean) {
    return (
      <>
        <Carousel
          label="Finished-product photos"
          className={
            expanded
              ? 'min-h-0 flex-1'
              : 'h-45 rounded-card bg-surface-cream-strong'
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
              className={
                expanded
                  ? 'h-full w-full select-none object-contain'
                  : 'h-full w-full select-none object-cover'
              }
              loading={slideIndex === index ? 'eager' : 'lazy'}
            />
          )}
          overlay={
            !expanded && (
              <button
                type="button"
                aria-label={`View ${recipeName} photo ${index + 1} full screen`}
                aria-haspopup="dialog"
                onClick={() => setFullscreen(true)}
                className="absolute inset-0 flex cursor-zoom-in items-start justify-end p-2 focus-visible:-outline-offset-2"
              >
                <span className="rounded-full bg-surface-dark/70 p-2 text-ink-on-dark">
                  <IconExpand className="size-4" />
                </span>
              </button>
            )
          }
        />
        {orderedPhotos.length > 1 ? (
          <nav
            aria-label="Navigate product photos"
            className="mt-1.5 flex items-center justify-between gap-2"
          >
            <div className="flex items-center">
              <button
                type="button"
                aria-label="Previous photo"
                disabled={index === 0}
                className={iconButton}
                onClick={() => step(-1)}
              >
                <IconChevronLeft className="size-4" />
              </button>
              <span
                aria-live="polite"
                className="whitespace-nowrap text-label tabular-nums"
              >
                {index + 1} of {orderedPhotos.length}
              </span>
              <button
                type="button"
                aria-label="Next photo"
                disabled={index === orderedPhotos.length - 1}
                className={iconButton}
                onClick={() => step(1)}
              >
                <IconChevronRight className="size-4" />
              </button>
            </div>
            <div className="flex items-center gap-1.5 pr-1">
              {orderedPhotos.map((photo, dotIndex) => {
                let dotClass = 'bg-ink-muted-soft opacity-50';
                if (dotIndex === index && expanded) {
                  dotClass = 'bg-ink-on-dark opacity-100';
                } else if (dotIndex === index) {
                  dotClass = 'bg-brand-primary opacity-100';
                } else if (expanded) {
                  dotClass = 'bg-ink-on-dark opacity-40';
                }
                return (
                  <button
                    key={photo.id}
                    type="button"
                    aria-label={`Show photo ${dotIndex + 1}`}
                    aria-current={dotIndex === index ? 'true' : undefined}
                    onClick={() => jumpTo(dotIndex)}
                    className={`h-2 w-2 rounded-full transition-opacity ${dotClass}`}
                  />
                );
              })}
            </div>
          </nav>
        ) : null}
      </>
    );
  }

  return (
    <div className="flex flex-col">
      {renderViewer(false)}
      {fullscreen ? (
        <FullscreenPhotoDialog onClose={() => setFullscreen(false)}>
          {renderViewer(true)}
        </FullscreenPhotoDialog>
      ) : null}
    </div>
  );
};
