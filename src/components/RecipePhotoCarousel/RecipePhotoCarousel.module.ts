import { useState } from 'react';
import { useCarousel } from '@/components/Carousel/Carousel.module';
import { useFullscreenDocumentDialog } from '@/components/DocumentSourceCarousel/DocumentSourceCarousel.module';
import {
  resolveRecipePreviewPhotoId,
  sortRecipePhotos,
} from '@/features/recipes/photoModel';
import type { RecipePhoto } from '@/features/recipes/types';

export { useFullscreenDocumentDialog as useFullscreenPhotoDialog };

export function useRecipePhotoCarousel({
  photos,
  previewPhotoId,
}: {
  photos: readonly RecipePhoto[];
  previewPhotoId?: string | null;
}) {
  const orderedPhotos = sortRecipePhotos(photos);
  const resolvedPreviewId = resolveRecipePreviewPhotoId(orderedPhotos, previewPhotoId);
  const initialIndex = Math.max(
    0,
    orderedPhotos.findIndex((photo) => photo.id === resolvedPreviewId),
  );

  const [selectedIndex, setSelectedIndex] = useState(initialIndex);
  const [fullscreen, setFullscreen] = useState(false);
  const [instant, setInstant] = useState(false);

  const index = orderedPhotos.length
    ? Math.min(Math.max(selectedIndex, 0), orderedPhotos.length - 1)
    : 0;

  const controls = useCarousel({
    index,
    count: orderedPhotos.length,
    setIndex: setSelectedIndex,
    setInstant,
  });

  function step(delta: -1 | 1) {
    setInstant(false);
    controls.step(delta);
  }

  function jumpTo(targetIndex: number) {
    setInstant(false);
    setSelectedIndex(targetIndex);
  }

  return {
    orderedPhotos,
    index,
    fullscreen,
    setFullscreen,
    instant,
    controls,
    step,
    jumpTo,
  };
}
