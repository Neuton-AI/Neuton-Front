import { z } from 'zod'
import {
  resolveRecipePreviewPhotoId,
  sortRecipePhotos,
} from '@/features/recipes/photoModel'
import type { RecipeGalleryPatch, RecipePhoto } from '@/features/recipes/types'
import { ApiError } from '@/lib/api'
import * as store from './store'
import type {
  BlockedGalleryUpload,
  DocumentData,
  LocalDocument,
  PendingWrite,
  Scope,
} from './types'

const photoList = z.array(
  z.looseObject({
    id: z.string(),
    contentType: z.string(),
    width: z.number(),
    height: z.number(),
    byteSize: z.number(),
    position: z.number(),
    createdAt: z.string(),
    localOnly: z.boolean().optional(),
    originalFilename: z.string().nullish(),
  }),
) satisfies z.ZodType<RecipePhoto[]>

export const galleryDocument = z.looseObject({
  id: z.string(),
  photos: photoList.optional(),
  previewPhotoId: z.string().nullish(),
})

export function isGalleryFullError(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    error.status === 409 &&
    error.code === 'RECIPE_GALLERY_FULL'
  )
}

export function extractGalleryPatch(body: unknown): RecipeGalleryPatch | null {
  if (!body || typeof body !== 'object' || !('gallery' in body)) return null
  const { gallery } = body
  if (!gallery || typeof gallery !== 'object') return null
  const idList = (value: unknown) => {
    const items: unknown[] = Array.isArray(value) ? value : []
    return items.filter((item) => typeof item === 'string')
  }
  const addPhotoIds = idList(
    'addPhotoIds' in gallery ? gallery.addPhotoIds : undefined,
  )
  const removePhotoIds = idList(
    'removePhotoIds' in gallery ? gallery.removePhotoIds : undefined,
  )
  const preview =
    'previewPhotoId' in gallery ? gallery.previewPhotoId : undefined
  const previewPhotoId =
    preview === null || typeof preview === 'string' ? preview : undefined
  return { addPhotoIds, removePhotoIds, previewPhotoId }
}

export function readPhotos(
  data: Record<string, unknown> | undefined,
): RecipePhoto[] {
  const photos = data?.photos
  return sortRecipePhotos(photoList.safeParse(photos).data ?? [])
}

export function readPreviewId(data: DocumentData | undefined): string | null {
  return typeof data?.previewPhotoId === 'string' ? data.previewPhotoId : null
}

export async function recordBlockedGalleryUpload(
  scope: Scope,
  write: PendingWrite,
  error: ApiError,
  options: { retryError?: string | null } = {},
): Promise<void> {
  const gallery = extractGalleryPatch(write.body)
  if (!gallery) return
  const details = z
    .object({
      maxFiles: z.number().optional(),
      currentCount: z.number().optional(),
    })
    .safeParse(error.details).data

  await store.transaction(['documents', 'writes'], async (tx) => {
    const docs = tx.objectStore('documents')
    const writesStore = tx.objectStore('writes')

    const current = await store.readDocument(docs, write.documentKey)
    writesStore.delete(write.key)
    if (!current) return

    const remainingWrites = (
      await store.readPendingWrites(writesStore, scope.key)
    )
      .filter((row) => row.documentKey === write.documentKey)
      .sort((a, b) => a.updatedAt - b.updatedAt)

    if (remainingWrites.length > 0 && current.serverVersion !== undefined) {
      let nextBase = current.serverVersion
      let nextRevision = Math.max(
        Date.now(),
        current.updatedAt + 1,
        nextBase + 1,
      )
      for (const pendingWrite of remainingWrites) {
        if (pendingWrite.baseVersion !== nextBase) {
          writesStore.delete(pendingWrite.key)
          const rebasedId = crypto.randomUUID()
          writesStore.put({
            ...pendingWrite,
            key: rebasedId,
            id: rebasedId,
            baseVersion: nextBase,
            updatedAt: nextRevision,
            attempted: false,
          } satisfies PendingWrite)
          nextBase = nextRevision
          nextRevision += 1
        } else {
          nextBase = pendingWrite.updatedAt
        }
      }
    }

    const syncedPhotos = readPhotos(current.serverData ?? current.data).filter(
      (p) => !p.localOnly,
    )
    const syncedPreview = resolveRecipePreviewPhotoId(
      syncedPhotos,
      readPreviewId(current.serverData ?? current.data),
    )

    const blockedGallery: BlockedGalleryUpload = {
      mutationId: write.id,
      addPhotoIds: gallery.addPhotoIds,
      removePhotoIds: gallery.removePhotoIds,
      previewPhotoId: gallery.previewPhotoId,
      maxFiles: typeof details?.maxFiles === 'number' ? details.maxFiles : 5,
      currentCount:
        typeof details?.currentCount === 'number'
          ? details.currentCount
          : syncedPhotos.length,
      detectedAt: current.blockedGallery?.detectedAt ?? Date.now(),
      retryError: options.retryError ?? null,
    }

    const nextDoc: LocalDocument = {
      ...current,
      data: {
        ...current.data,
        photos: syncedPhotos,
        previewPhotoId: syncedPreview,
      },
      blockedGallery,
      syncStatus: remainingWrites.length > 0 ? 'pending-push' : 'synced',
    }
    docs.put(nextDoc)
  })
  store.changed()
}
