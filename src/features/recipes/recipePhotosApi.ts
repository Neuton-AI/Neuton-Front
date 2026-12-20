import { useCallback, useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch, ApiError, type RequestOptions } from '@/lib/api';
import { recipesKeys } from '@/features/recipes/keys';
import type { RecipePhoto } from '@/features/recipes/types';
import * as store from '@/features/sync/store';
import { scopeFor, type Scope, type StoredRecipePhotoBlob } from '@/features/sync/types';
import { enabled, type ShopId, type UserId } from '@/lib/queryTypes';

export type PresignedRecipePhotoResponse = {
  photoId: string;
  status: 'uploading' | 'ready' | 'committed';
  uploadUrl?: string;
  method?: 'PUT';
  expiresIn?: number;
  contentType?: 'image/webp';
  width?: number;
  height?: number;
  byteSize?: number;
};

export type StagedRecipePhotoResponse = {
  photoId: string;
  status: 'ready' | 'committed';
  contentType: 'image/webp';
  width: number;
  height: number;
  byteSize: number;
};

export function recipePhotoBlobKey(scopeKey: string, recipeId: string, photoId: string): string {
  return `photo:${scopeKey}:${recipeId}:${photoId}`;
}

export async function readLocalRecipePhotoBlob(
  scopeKey: string,
  recipeId: string,
  photoId: string,
): Promise<StoredRecipePhotoBlob | undefined> {
  return store.get<StoredRecipePhotoBlob>('blobs', recipePhotoBlobKey(scopeKey, recipeId, photoId));
}

export function presignRecipePhoto(
  recipeId: string,
  body: {
    photoId: string;
    contentType: string;
    byteSize: number;
    originalFilename?: string | null;
  },
  context: RequestOptions,
): Promise<PresignedRecipePhotoResponse> {
  return apiFetch<PresignedRecipePhotoResponse>(`/recipes/${recipeId}/photos/presign`, {
    ...context,
    method: 'POST',
    body,
  });
}

export function stageRecipePhoto(
  recipeId: string,
  photoId: string,
  context: RequestOptions,
): Promise<StagedRecipePhotoResponse> {
  return apiFetch<StagedRecipePhotoResponse>(`/recipes/${recipeId}/photos/${photoId}/stage`, {
    ...context,
    method: 'POST',
    body: {},
  });
}

export function fetchRecipePhotoDownloadUrl(
  recipeId: string,
  photoId: string,
  context: RequestOptions,
): Promise<{ url: string; expiresIn: number }> {
  return apiFetch<{ url: string; expiresIn: number }>(
    `/recipes/${recipeId}/photos/${photoId}/download-url`,
    {
      ...context,
      method: 'POST',
      body: {},
    },
  );
}

async function putBlobToPresignedUrl(
  uploadUrl: string,
  blob: Blob,
  contentType: string,
  signal?: AbortSignal,
): Promise<Response> {
  return fetch(uploadUrl, {
    method: 'PUT',
    headers: { 'Content-Type': contentType },
    body: blob,
    signal,
  });
}

/**
 * Idempotently presigns, uploads, and stages one pending recipe photo before gallery commit.
 * Handles expired presigned upload URLs (403) by renewing once.
 */
export async function stagePendingRecipePhoto(
  scope: Scope,
  recipeId: string,
  photoId: string,
  context: RequestOptions,
): Promise<void> {
  const blobKey = recipePhotoBlobKey(scope.key, recipeId, photoId);
  const stored = await store.get<StoredRecipePhotoBlob>('blobs', blobKey);
  if (!stored) {
    throw new DOMException('Saved photo file unavailable', 'NotFoundError');
  }

  for (let attempt = 0; attempt < 2; attempt++) {
    const presign = await presignRecipePhoto(
      recipeId,
      {
        photoId,
        contentType: stored.contentType,
        byteSize: stored.byteSize,
        originalFilename: stored.filename,
      },
      context,
    );

    if (presign.status === 'ready' || presign.status === 'committed') {
      if (!stored.staged) {
        await store.transaction(['blobs'], (tx) => {
          context.signal?.throwIfAborted();
          tx.objectStore('blobs').put({ ...stored, staged: true } satisfies StoredRecipePhotoBlob);
        });
      }
      return;
    }

    if (!presign.uploadUrl) {
      throw new ApiError('Upload URL was not provided', 502, 'UPLOAD_URL_MISSING');
    }

    const putResponse = await putBlobToPresignedUrl(
      presign.uploadUrl,
      stored.file,
      stored.contentType,
      context.signal,
    );

    if (putResponse.status === 403 && attempt === 0) {
      continue;
    }

    if (!putResponse.ok) {
      throw new ApiError(
        `Photo upload failed (${putResponse.status})`,
        putResponse.status,
        'STORAGE_PUT_FAILED',
      );
    }

    await stageRecipePhoto(recipeId, photoId, context);
    await store.transaction(['blobs'], (tx) => {
      context.signal?.throwIfAborted();
      tx.objectStore('blobs').put({ ...stored, staged: true } satisfies StoredRecipePhotoBlob);
    });
    return;
  }
}

export function recipePhotoUrlOptions(
  userId: UserId,
  shopId: ShopId,
  recipeId: string,
  photoId: string,
) {
  return {
    queryKey: recipesKeys.photoUrl(shopId, recipeId, photoId),
    queryFn: ({ signal }: { signal: AbortSignal }) =>
      fetchRecipePhotoDownloadUrl(recipeId, photoId, { userId, shopId, signal }),
    staleTime: 50 * 60 * 1000,
    gcTime: 50 * 60 * 1000,
    retry: 1,
  };
}

export type ResolvedPhotoUrl = {
  url: string | null;
  isLoading: boolean;
  isError: boolean;
  refresh: () => void;
};

/**
 * Resolves a recipe photo to an object URL (when saved locally) or a short-lived signed URL.
 * Supports on-demand refresh when a signed URL expires.
 */
export function useRecipePhotoUrl(
  userId: UserId,
  shopId: ShopId,
  recipeId: string | undefined,
  photo: Pick<RecipePhoto, 'id' | 'localOnly'> | null | undefined,
): ResolvedPhotoUrl {
  const queryClient = useQueryClient();
  const [localUrl, setLocalUrl] = useState<string | null>(null);
  const [localLoading, setLocalLoading] = useState(Boolean(photo?.localOnly));
  const [localError, setLocalError] = useState(false);

  const isLocal = Boolean(photo?.localOnly);
  const photoId = photo?.id ?? '';

  useEffect(() => {
    if (!isLocal || !userId || !shopId || !recipeId || !photoId) {
      setLocalUrl(null);
      setLocalLoading(false);
      setLocalError(false);
      return;
    }

    let cancelled = false;
    let createdUrl: string | null = null;
    setLocalLoading(true);
    setLocalError(false);

    const scope = scopeFor(userId, shopId);
    void readLocalRecipePhotoBlob(scope.key, recipeId, photoId)
      .then((stored) => {
        if (cancelled) return;
        const displayBlob = stored?.previewBlob ?? stored?.file ?? null;
        if (!displayBlob) {
          setLocalUrl(null);
          setLocalError(true);
          setLocalLoading(false);
          return;
        }
        createdUrl = URL.createObjectURL(displayBlob);
        setLocalUrl(createdUrl);
        setLocalError(false);
        setLocalLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setLocalUrl(null);
        setLocalError(true);
        setLocalLoading(false);
      });

    return () => {
      cancelled = true;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [isLocal, userId, shopId, recipeId, photoId]);

  const query = useQuery({
    ...recipePhotoUrlOptions(userId, shopId, recipeId ?? '', photoId),
    enabled: !isLocal && enabled(userId, shopId) && Boolean(recipeId) && Boolean(photoId),
  });

  const refresh = useCallback(() => {
    if (isLocal || !shopId || !recipeId || !photoId) return;
    void queryClient.invalidateQueries({
      queryKey: recipesKeys.photoUrl(shopId, recipeId, photoId),
    });
  }, [isLocal, queryClient, shopId, recipeId, photoId]);

  if (!photo || !recipeId) {
    return { url: null, isLoading: false, isError: false, refresh };
  }

  if (isLocal) {
    return {
      url: localUrl,
      isLoading: localLoading,
      isError: localError,
      refresh,
    };
  }

  return {
    url: query.data?.url ?? null,
    isLoading: query.isLoading,
    isError: query.isError,
    refresh,
  };
}
