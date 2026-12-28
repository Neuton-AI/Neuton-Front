import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useState } from 'react'
import { z } from 'zod'
import { recipesKeys } from '@/features/recipes/keys'
import type { RecipePhoto } from '@/features/recipes/types'
import * as store from '@/features/sync/store'
import {
  type Scope,
  type StoredRecipePhotoBlob,
  scopeFor,
} from '@/features/sync/types'
import { ApiError, type RequestOptions } from '@/lib/api'
import { apiFetchJson } from '@/lib/apiResponse'
import { enabled, type ShopId, type UserId } from '@/lib/queryTypes'
import { runInBackground } from '@/lib/runInBackground'

const presignedRecipePhotoResponseSchema = z.looseObject({
  photoId: z.string(),
  status: z.enum(['uploading', 'ready', 'committed']),
  uploadUrl: z.string().optional(),
  method: z.literal('PUT').optional(),
  expiresIn: z.number().optional(),
  contentType: z.literal('image/webp').optional(),
  width: z.number().optional(),
  height: z.number().optional(),
  byteSize: z.number().optional(),
})

const stagedRecipePhotoResponseSchema = z.looseObject({
  photoId: z.string(),
  status: z.enum(['ready', 'committed']),
  contentType: z.literal('image/webp'),
  width: z.number(),
  height: z.number(),
  byteSize: z.number(),
})

type PresignedRecipePhotoResponse = {
  photoId: string
  status: 'uploading' | 'ready' | 'committed'
  uploadUrl?: string
  method?: 'PUT'
  expiresIn?: number
  contentType?: 'image/webp'
  width?: number
  height?: number
  byteSize?: number
}

type StagedRecipePhotoResponse = {
  photoId: string
  status: 'ready' | 'committed'
  contentType: 'image/webp'
  width: number
  height: number
  byteSize: number
}

export function recipePhotoBlobKey(
  scopeKey: string,
  recipeId: string,
  photoId: string,
): string {
  return `photo:${scopeKey}:${recipeId}:${photoId}`
}

export async function readLocalRecipePhotoBlob(
  scopeKey: string,
  recipeId: string,
  photoId: string,
): Promise<StoredRecipePhotoBlob | undefined> {
  return store.getRecipePhotoBlob(
    recipePhotoBlobKey(scopeKey, recipeId, photoId),
  )
}

function presignRecipePhoto(
  recipeId: string,
  body: {
    photoId: string
    contentType: string
    byteSize: number
    originalFilename?: string | null
  },
  context: RequestOptions,
): Promise<PresignedRecipePhotoResponse> {
  return apiFetchJson(
    `/recipes/${recipeId}/photos/presign`,
    {
      ...context,
      method: 'POST',
      body,
    },
    presignedRecipePhotoResponseSchema,
  )
}

function stageRecipePhoto(
  recipeId: string,
  photoId: string,
  context: RequestOptions,
): Promise<StagedRecipePhotoResponse> {
  return apiFetchJson(
    `/recipes/${recipeId}/photos/${photoId}/stage`,
    {
      ...context,
      method: 'POST',
      body: {},
    },
    stagedRecipePhotoResponseSchema,
  )
}

function fetchRecipePhotoDownloadUrl(
  recipeId: string,
  photoId: string,
  context: RequestOptions,
): Promise<{ url: string; expiresIn: number }> {
  return apiFetchJson(
    `/recipes/${recipeId}/photos/${photoId}/download-url`,
    {
      ...context,
      method: 'POST',
      body: {},
    },
    z.looseObject({
      url: z.string(),
      expiresIn: z.number(),
    }),
  )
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
  })
}

export async function stagePendingRecipePhoto(
  scope: Scope,
  recipeId: string,
  photoId: string,
  context: RequestOptions,
): Promise<void> {
  const blobKey = recipePhotoBlobKey(scope.key, recipeId, photoId)
  const stored = await store.getRecipePhotoBlob(blobKey)
  if (!stored) {
    throw new DOMException('Saved photo file unavailable', 'NotFoundError')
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
    )

    if (presign.status === 'ready' || presign.status === 'committed') {
      if (!stored.staged) {
        await store.transaction(['blobs'], (tx) => {
          context.signal?.throwIfAborted()
          tx.objectStore('blobs').put({
            ...stored,
            staged: true,
          } satisfies StoredRecipePhotoBlob)
        })
      }
      return
    }

    if (!presign.uploadUrl) {
      throw new ApiError(
        'Upload URL was not provided',
        502,
        'UPLOAD_URL_MISSING',
      )
    }

    const putResponse = await putBlobToPresignedUrl(
      presign.uploadUrl,
      stored.file,
      stored.contentType,
      context.signal,
    )

    if (putResponse.status === 403 && attempt === 0) {
      continue
    }

    if (!putResponse.ok) {
      throw new ApiError(
        `Photo upload failed (${putResponse.status})`,
        putResponse.status,
        'STORAGE_PUT_FAILED',
      )
    }

    await stageRecipePhoto(recipeId, photoId, context)
    await store.transaction(['blobs'], (tx) => {
      context.signal?.throwIfAborted()
      tx.objectStore('blobs').put({
        ...stored,
        staged: true,
      } satisfies StoredRecipePhotoBlob)
    })
    return
  }
}

function recipePhotoUrlOptions(
  userId: UserId,
  shopId: ShopId,
  recipeId: string,
  photoId: string,
) {
  return {
    queryKey: recipesKeys.photoUrl(shopId, recipeId, photoId),
    queryFn: ({ signal }: { signal: AbortSignal }) =>
      fetchRecipePhotoDownloadUrl(recipeId, photoId, {
        userId,
        shopId,
        signal,
      }),
    staleTime: 50 * 60 * 1000,
    gcTime: 50 * 60 * 1000,
    retry: 1,
  }
}

export type ResolvedPhotoUrl = {
  url: string | null
  isLoading: boolean
  isError: boolean
  refresh: () => void
}

export function useRecipePhotoUrl(
  userId: UserId,
  shopId: ShopId,
  recipeId: string | undefined,
  photo: Pick<RecipePhoto, 'id' | 'localOnly'> | null | undefined,
): ResolvedPhotoUrl {
  const queryClient = useQueryClient()
  const [localUrl, setLocalUrl] = useState<string | null>(null)
  const [localLoading, setLocalLoading] = useState(Boolean(photo?.localOnly))
  const [localError, setLocalError] = useState(false)

  const isLocal = Boolean(photo?.localOnly)
  const photoId = photo?.id ?? ''

  useEffect(() => {
    if (!isLocal || !userId || !shopId || !recipeId || !photoId) {
      setLocalUrl(null)
      setLocalLoading(false)
      setLocalError(false)
      return
    }

    let cancelled = false
    let createdUrl: string | null = null
    setLocalLoading(true)
    setLocalError(false)

    const scope = scopeFor(userId, shopId)
    void readLocalRecipePhotoBlob(scope.key, recipeId, photoId)
      .then((stored) => {
        if (cancelled) return
        const displayBlob = stored?.previewBlob ?? stored?.file ?? null
        if (!displayBlob) {
          setLocalUrl(null)
          setLocalError(true)
          setLocalLoading(false)
          return
        }
        createdUrl = URL.createObjectURL(displayBlob)
        setLocalUrl(createdUrl)
        setLocalError(false)
        setLocalLoading(false)
      })
      .catch(() => {
        if (cancelled) return
        setLocalUrl(null)
        setLocalError(true)
        setLocalLoading(false)
      })

    return () => {
      cancelled = true
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl)
      }
    }
  }, [isLocal, userId, shopId, recipeId, photoId])

  const query = useQuery({
    ...recipePhotoUrlOptions(userId, shopId, recipeId ?? '', photoId),
    enabled:
      !isLocal &&
      enabled(userId, shopId) &&
      Boolean(recipeId) &&
      Boolean(photoId),
  })

  const refresh = useCallback(() => {
    if (isLocal || !shopId || !recipeId || !photoId) return
    runInBackground(
      queryClient.invalidateQueries({
        queryKey: recipesKeys.photoUrl(shopId, recipeId, photoId),
      }),
    )
  }, [isLocal, queryClient, shopId, recipeId, photoId])

  if (!photo || !recipeId) {
    return { url: null, isLoading: false, isError: false, refresh }
  }

  if (isLocal) {
    return {
      url: localUrl,
      isLoading: localLoading,
      isError: localError,
      refresh,
    }
  }

  return {
    url: query.data?.url ?? null,
    isLoading: query.isLoading,
    isError: query.isError,
    refresh,
  }
}
