import { useEffect, useState } from 'react';
import { useRecipePhotoUrl } from '@/features/recipes/recipePhotosApi';
import type { RecipePhoto } from '@/features/recipes/types';
import type { ShopId, UserId } from '@/lib/queryTypes';

export interface RecipePhotoImageInput {
  userId: UserId;
  shopId: ShopId;
  recipeId: string;
  photo: RecipePhoto;
  draftUrl?: string | null;
  onStatusChange?: (status: 'loading' | 'loaded' | 'error') => void;
}

export function useRecipePhotoImageModel({
  userId,
  shopId,
  recipeId,
  photo,
  draftUrl,
  onStatusChange,
}: RecipePhotoImageInput) {
  const resolved = useRecipePhotoUrl(
    draftUrl ? null : userId,
    draftUrl ? null : shopId,
    draftUrl ? undefined : recipeId,
    draftUrl ? null : photo,
  );
  const src = draftUrl ?? resolved.url;
  const [retriedForSrc, setRetriedForSrc] = useState<string | null>(null);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);

  const isFailed =
    (!draftUrl && resolved.isError) || (src !== null && failedSrc === src);
  const isLoading =
    (!draftUrl && resolved.isLoading) ||
    (src !== null && loadedSrc !== src && !isFailed);

  useEffect(() => {
    if (!onStatusChange) return;
    if (isFailed) onStatusChange('error');
    else if (isLoading) onStatusChange('loading');
    else onStatusChange('loaded');
  }, [isFailed, isLoading, onStatusChange]);

  function onLoad() {
    if (src) setLoadedSrc(src);
  }

  function onError() {
    if (src && !draftUrl && !photo.localOnly && retriedForSrc !== src) {
      setRetriedForSrc(src);
      resolved.refresh();
      return;
    }
    if (src) setFailedSrc(src);
  }

  return { src, isFailed, isLoading, onLoad, onError };
}
