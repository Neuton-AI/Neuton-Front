import { z } from 'zod'
import {
  applyLocalGalleryDraft,
  resolveRecipePreviewPhotoId,
} from '@/features/recipes/photoModel'
import { recipePhotoBlobKey } from '@/features/recipes/recipePhotosApi'
import type {
  RecipeGalleryDraftSave,
  RecipeGalleryPatch,
  RecipePhoto,
  RecipeUpdate,
} from '@/features/recipes/types'
import { readUploadPolicy } from '@/features/shops/uploadPolicy'
import { documentDataSchema } from '@/features/sync/responseSchemas'
import { ApiError, type RequestOptions, requestScopeSignal } from '@/lib/api'
import { apiFetchJson } from '@/lib/apiResponse'
import { syncDocuments } from './engine'
import {
  type ErrorContext,
  readErrorStates,
  recordError,
  supersedeLocalErrors,
} from './errors'
import {
  extractGalleryPatch,
  galleryDocument,
  isGalleryFullError,
  readPhotos,
  readPreviewId,
} from './galleryStorage'
import { optimisticRecipe } from './optimisticRecipe'
import * as store from './store'
import {
  type DocumentData,
  documentKey,
  type LocalDocument,
  type PendingWrite,
  type Scope,
  type StoredRecipePhotoBlob,
  scopeFor,
} from './types'

function localPhotoSaveFailure(error: unknown): string {
  if (error instanceof ApiError) return error.message
  if (
    (error instanceof Error || error instanceof DOMException) &&
    error.name === 'QuotaExceededError'
  ) {
    return 'Device storage is full. Free space and try saving again.'
  }
  return 'Could not save changes locally. Please try again.'
}

function planGalleryWrite(
  draft: RecipeGalleryDraftSave,
  serverData: DocumentData,
  pending: PendingWrite | undefined,
): { patch: RecipeGalleryPatch; obsoletePhotoIds: string[] } {
  if (!pending) {
    const serverPhotoIds = new Set(
      readPhotos(serverData).map((photo) => photo.id),
    )
    return {
      patch: {
        addPhotoIds: draft.addPhotos.map((photo) => photo.id),
        removePhotoIds: draft.removePhotoIds.filter((id) =>
          serverPhotoIds.has(id),
        ),
        ...(draft.previewPhotoId !== undefined
          ? { previewPhotoId: draft.previewPhotoId }
          : {}),
      },
      obsoletePhotoIds: draft.removePhotoIds.filter(
        (id) => !serverPhotoIds.has(id),
      ),
    }
  }

  const prior = extractGalleryPatch(pending.body) ?? {
    addPhotoIds: [],
    removePhotoIds: [],
  }
  const removedIds = new Set(draft.removePhotoIds)
  const obsoletePhotoIds = prior.addPhotoIds.filter((id) => removedIds.has(id))
  const addPhotoIds = prior.addPhotoIds.filter((id) => !removedIds.has(id))
  for (const photo of draft.addPhotos) {
    if (!addPhotoIds.includes(photo.id)) addPhotoIds.push(photo.id)
  }
  const removePhotoIds = [...prior.removePhotoIds]
  const priorAddIds = new Set(prior.addPhotoIds)
  for (const id of draft.removePhotoIds) {
    if (!priorAddIds.has(id) && !removePhotoIds.includes(id))
      removePhotoIds.push(id)
  }
  let previewPhotoId = prior.previewPhotoId
  if (draft.previewPhotoId !== undefined) {
    previewPhotoId = draft.previewPhotoId
  } else if (previewPhotoId && removedIds.has(previewPhotoId)) {
    previewPhotoId = undefined
  }
  return {
    patch: {
      addPhotoIds,
      removePhotoIds,
      ...(previewPhotoId !== undefined ? { previewPhotoId } : {}),
    },
    obsoletePhotoIds,
  }
}

export async function saveRecipeWithPhotos(
  recipeId: string,
  input: {
    recipePatch?: Partial<RecipeUpdate>
    gallery?: RecipeGalleryDraftSave
  },
  context: RequestOptions,
) {
  const scope = scopeFor(context.userId, context.shopId)
  const signal = requestScopeSignal(
    context.userId,
    context.shopId,
    context.signal,
  )
  signal?.throwIfAborted()

  const key = documentKey(scope, 'recipe', recipeId)
  const hasRecipePatch =
    input.recipePatch !== undefined && Object.keys(input.recipePatch).length > 0
  const galleryInput = input.gallery
  const hasGalleryChange =
    galleryInput !== undefined &&
    (galleryInput.addPhotos.length > 0 ||
      galleryInput.removePhotoIds.length > 0 ||
      galleryInput.previewPhotoId !== undefined)

  if (galleryInput && galleryInput.addPhotos.length > 0) {
    const policy = await readUploadPolicy(scope)
    if (!policy) {
      throw new Error(
        'Reconnect once to load your shop photo limit before uploading photos.',
      )
    }
  }

  const identity: ErrorContext = {
    savedLocally: false,
    scope,
    entity: 'recipe',
    documentId: recipeId,
    operation: hasGalleryChange && !hasRecipePatch ? 'gallery' : 'edit',
    phase: 'local-persistence',
    operationId: key,
    revision: 0,
  }

  function persistGalleryDraft(
    draft: RecipeGalleryDraftSave,
    old: LocalDocument,
    nextData: DocumentData,
    allPending: PendingWrite[],
    writesStore: IDBObjectStore,
    blobsStore: IDBObjectStore,
    baseVersion: number,
    nextVersion: number,
  ): DocumentData {
    const nowIso = new Date(nextVersion).toISOString()
    const existingPhotos = readPhotos(nextData)
    const existingPreviewId = readPreviewId(nextData)

    const projected = applyLocalGalleryDraft(
      existingPhotos,
      existingPreviewId,
      draft,
      nowIso,
    )

    const projectedData = {
      ...nextData,
      photos: projected.photos,
      previewPhotoId: projected.previewPhotoId,
      updatedAt: nowIso,
    }

    for (const added of draft.addPhotos) {
      blobsStore.put({
        key: recipePhotoBlobKey(scope.key, recipeId, added.id),
        scope: scope.key,
        recipeId,
        photoId: added.id,
        file: added.file,
        previewBlob: added.previewBlob,
        filename: added.filename,
        contentType: added.contentType,
        byteSize: added.byteSize,
        width: added.width,
        height: added.height,
        staged: false,
        createdAt: nextVersion,
      } satisfies StoredRecipePhotoBlob)
    }

    const unattemptedGallery = allPending
      .filter((write) => write.operation === 'gallery' && !write.attempted)
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .at(0)

    const { patch, obsoletePhotoIds } = planGalleryWrite(
      draft,
      old.serverData ?? old.data,
      unattemptedGallery,
    )
    for (const photoId of obsoletePhotoIds) {
      blobsStore.delete(recipePhotoBlobKey(scope.key, recipeId, photoId))
    }
    if (unattemptedGallery) writesStore.delete(unattemptedGallery.key)
    if (
      patch.addPhotoIds.length > 0 ||
      patch.removePhotoIds.length > 0 ||
      patch.previewPhotoId !== undefined
    ) {
      const mutationId = crypto.randomUUID()
      const galleryBaseVersion =
        unattemptedGallery && !hasRecipePatch
          ? unattemptedGallery.baseVersion
          : baseVersion
      writesStore.put({
        key: mutationId,
        scope: scope.key,
        documentKey: key,
        id: mutationId,
        updatedAt: nextVersion,
        path: `/recipes/${recipeId}`,
        method: 'PATCH',
        operation: 'gallery',
        body: { gallery: patch },
        baseVersion: galleryBaseVersion,
      } satisfies PendingWrite)
    }
    return projectedData
  }

  let savedRecipe: ReturnType<typeof galleryDocument.parse>

  try {
    savedRecipe = await store.transaction(
      ['documents', 'writes', 'blobs'],
      async (tx) => {
        const docs = tx.objectStore('documents')
        const writesStore = tx.objectStore('writes')
        const blobsStore = tx.objectStore('blobs')

        const old = await store.readDocument(docs, key)
        signal?.throwIfAborted()
        if (
          !old ||
          old.deleted ||
          old.localOnly ||
          old.serverVersion === undefined
        ) {
          throw new ApiError('Sync required', 422, 'SYNC_REQUIRED')
        }

        const allPending = (
          await store.readPendingWrites(writesStore, scope.key)
        ).filter((write) => write.documentKey === key)
        signal?.throwIfAborted()

        let baseVersion = allPending.reduce(
          (latest, write) => Math.max(latest, write.updatedAt),
          old.serverVersion,
        )
        let nextVersion = Math.max(
          Date.now(),
          old.updatedAt + 1,
          baseVersion + 1,
        )
        let nextData: DocumentData = { ...old.data }

        if (hasRecipePatch && input.recipePatch) {
          const cleanPatch = { ...input.recipePatch }
          delete cleanPatch.gallery
          const editUpdatedAt = nextVersion
          nextData = {
            ...optimisticRecipe(nextData, cleanPatch),
            ...cleanPatch,
            id: recipeId,
            updatedAt: new Date(editUpdatedAt).toISOString(),
          }
          const mutationId = crypto.randomUUID()
          writesStore.put({
            key: mutationId,
            scope: scope.key,
            documentKey: key,
            id: mutationId,
            updatedAt: editUpdatedAt,
            path: `/recipes/${recipeId}`,
            method: 'PATCH',
            operation: 'edit',
            body: cleanPatch,
            baseVersion,
          } satisfies PendingWrite)
          baseVersion = editUpdatedAt
          nextVersion = editUpdatedAt + 1
        }

        if (hasGalleryChange) {
          nextData = persistGalleryDraft(
            galleryInput,
            old,
            nextData,
            allPending,
            writesStore,
            blobsStore,
            baseVersion,
            nextVersion,
          )
        }

        const finalPendingCount = (
          await store.readPendingWrites(writesStore, scope.key)
        ).filter((write) => write.documentKey === key).length

        const updatedDoc: LocalDocument = {
          ...old,
          serverData: old.serverData ?? old.data,
          data: nextData,
          updatedAt: nextVersion,
          syncStatus: finalPendingCount > 0 ? 'pending-push' : 'synced',
        }
        docs.put(updatedDoc)
        return galleryDocument.parse(updatedDoc.data)
      },
    )
  } catch (error) {
    signal?.throwIfAborted()
    await recordError(error, identity)
    throw new Error(localPhotoSaveFailure(error), { cause: error })
  }

  await supersedeLocalErrors({ ...identity, revision: Date.now() })
  signal?.throwIfAborted()
  store.changed()
  void syncDocuments(scope, context).catch(() => undefined)
  return { recipe: savedRecipe }
}

export async function retryBlockedGalleryUpload(
  scope: Scope,
  recipeId: string,
  context: RequestOptions,
): Promise<{ status: 'synced' | 'still_full' | 'failed'; message?: string }> {
  const key = documentKey(scope, 'recipe', recipeId)
  const current = await store.getDocument(key)
  const blocked = current?.blockedGallery
  if (!current || !blocked) {
    return { status: 'synced' }
  }

  let mutationId = ''
  await store.transaction(
    ['documents', 'writes', 'blobs', 'syncErrors'],
    async (tx) => {
      const docs = tx.objectStore('documents')
      const writesStore = tx.objectStore('writes')
      const blobsStore = tx.objectStore('blobs')
      const errorsStore = tx.objectStore('syncErrors')

      const latest = await store.readDocument(docs, key)
      if (!latest?.blockedGallery || latest.serverVersion === undefined) return

      const pendingForDoc = (
        await store.readPendingWrites(writesStore, scope.key)
      ).filter((write) => write.documentKey === key)

      const baseVersion = pendingForDoc.reduce(
        (max, write) => Math.max(max, write.updatedAt),
        latest.serverVersion,
      )
      const updatedAt = Math.max(
        Date.now(),
        latest.updatedAt + 1,
        baseVersion + 1,
      )
      const syncedPhotos = readPhotos(latest.serverData ?? latest.data).filter(
        (p) => !p.localOnly,
      )
      const syncedIds = new Set(syncedPhotos.map((p) => p.id))

      const addPhotoIds = latest.blockedGallery.addPhotoIds.filter(
        (id) => !syncedIds.has(id),
      )
      const localPreviewChoice =
        latest.blockedGallery.previewPhotoId &&
        (addPhotoIds.includes(latest.blockedGallery.previewPhotoId) ||
          syncedIds.has(latest.blockedGallery.previewPhotoId))
          ? latest.blockedGallery.previewPhotoId
          : undefined

      const addedMetas: RecipePhoto[] = []
      for (const photoId of addPhotoIds) {
        const storedBlob = await store.readRecipePhotoBlob(
          blobsStore,
          recipePhotoBlobKey(scope.key, recipeId, photoId),
        )
        if (storedBlob) {
          addedMetas.push({
            id: photoId,
            contentType: storedBlob.previewBlob
              ? storedBlob.previewBlob.type
              : storedBlob.contentType,
            width: storedBlob.width,
            height: storedBlob.height,
            byteSize: storedBlob.byteSize,
            position: syncedPhotos.length + addedMetas.length,
            createdAt: new Date(storedBlob.createdAt).toISOString(),
            localOnly: true,
            originalFilename: storedBlob.filename,
          })
        }
      }

      const nextPhotos = [...syncedPhotos, ...addedMetas].map(
        (photo, index) => ({
          ...photo,
          position: index,
        }),
      )
      const nextPreview = resolveRecipePreviewPhotoId(
        nextPhotos,
        localPreviewChoice ?? readPreviewId(latest.data),
      )

      mutationId = crypto.randomUUID()
      const galleryPatch: RecipeGalleryPatch = {
        addPhotoIds,
        removePhotoIds: [],
        ...(localPreviewChoice !== undefined
          ? { previewPhotoId: localPreviewChoice }
          : {}),
      }

      writesStore.put({
        key: mutationId,
        scope: scope.key,
        documentKey: key,
        id: mutationId,
        updatedAt,
        path: `/recipes/${recipeId}`,
        method: 'PATCH',
        operation: 'gallery',
        body: { gallery: galleryPatch },
        baseVersion,
      } satisfies PendingWrite)

      docs.put({
        ...latest,
        data: {
          ...latest.data,
          photos: nextPhotos,
          previewPhotoId: nextPreview,
        },
        blockedGallery: {
          ...latest.blockedGallery,
          retryError: null,
        },
        updatedAt,
        syncStatus: 'pending-push',
      } satisfies LocalDocument)

      const existingErrors = (
        await readErrorStates(errorsStore, scope.key)
      ).filter(
        (row) =>
          row.state === 'unresolved' &&
          row.documentId === recipeId &&
          row.technical.code === 'RECIPE_GALLERY_FULL',
      )
      for (const err of existingErrors) {
        errorsStore.put({ ...err, state: 'superseded' })
      }
    },
  )
  store.changed()

  try {
    await syncDocuments(scope, context, { force: true })
  } catch (error) {
    if (isGalleryFullError(error)) {
      await store.transaction(['documents'], async (tx) => {
        const docs = tx.objectStore('documents')
        const latest = await store.readDocument(docs, key)
        if (!latest?.blockedGallery) return
        docs.put({
          ...latest,
          blockedGallery: {
            ...latest.blockedGallery,
            retryError:
              'Gallery is still full. Remove a photo before retrying.',
          },
        } satisfies LocalDocument)
      })
      store.changed()
      return {
        status: 'still_full',
        message: 'Gallery is still full. Remove a photo before retrying.',
      }
    }
    return {
      status: 'failed',
      message: error instanceof Error ? error.message : 'Retry failed.',
    }
  }

  const after = await store.getDocument(key)
  if (after?.blockedGallery) {
    await store.transaction(['documents'], async (tx) => {
      const docs = tx.objectStore('documents')
      const latest = await store.readDocument(docs, key)
      if (!latest?.blockedGallery) return
      docs.put({
        ...latest,
        blockedGallery: {
          ...latest.blockedGallery,
          retryError: 'Gallery is still full. Remove a photo before retrying.',
        },
      } satisfies LocalDocument)
    })
    store.changed()
    return {
      status: 'still_full',
      message: 'Gallery is still full. Remove a photo before retrying.',
    }
  }

  return { status: 'synced' }
}

export async function abandonBlockedGalleryUpload(
  scope: Scope,
  recipeId: string,
  context: RequestOptions,
): Promise<{ outcome: 'reconciled' | 'abandoned' }> {
  const key = documentKey(scope, 'recipe', recipeId)
  const current = await store.getDocument(key)
  const blocked = current?.blockedGallery
  if (!current || !blocked) {
    return { outcome: 'abandoned' }
  }

  let reconciledServerRecipe: DocumentData | null = null
  let reconciledServerVersion: number | undefined
  let alreadyCommitted = false

  if (navigator.onLine) {
    try {
      const response = await apiFetchJson(
        `/recipes/${recipeId}`,
        { ...context, syncSnapshot: true },
        z.looseObject({
          recipe: documentDataSchema,
          syncVersion: z.number().optional(),
        }),
      )
      reconciledServerRecipe = response.recipe
      reconciledServerVersion = response.syncVersion
      const serverPhotoIds = new Set(
        readPhotos(response.recipe).map((photo) => photo.id),
      )
      alreadyCommitted =
        blocked.addPhotoIds.length > 0 &&
        blocked.addPhotoIds.every((photoId) => serverPhotoIds.has(photoId))
    } catch {
      void 0
    }
  }

  await store.transaction(
    ['documents', 'writes', 'blobs', 'syncErrors'],
    async (tx) => {
      const docs = tx.objectStore('documents')
      const writesStore = tx.objectStore('writes')
      const blobsStore = tx.objectStore('blobs')
      const errorsStore = tx.objectStore('syncErrors')

      const latest = await store.readDocument(docs, key)
      if (!latest) return

      const latestBlocked = latest.blockedGallery ?? blocked
      for (const photoId of latestBlocked.addPhotoIds) {
        blobsStore.delete(recipePhotoBlobKey(scope.key, recipeId, photoId))
      }

      const pendingWrites = (
        await store.readPendingWrites(writesStore, scope.key)
      ).filter((write) => write.documentKey === key)

      const serverBase = reconciledServerRecipe ?? latest.serverData
      const serverSource = serverBase ?? latest.data
      const syncedPhotos = readPhotos(serverSource).filter(
        (photo) => !photo.localOnly,
      )
      const syncedPreview = resolveRecipePreviewPhotoId(
        syncedPhotos,
        readPreviewId(serverSource),
      )

      const nextData: DocumentData = {
        ...latest.data,
        photos: syncedPhotos,
        previewPhotoId: syncedPreview,
      }

      const nextServerData = reconciledServerRecipe ?? latest.serverData
      const nextServerVersion = reconciledServerVersion ?? latest.serverVersion

      docs.put({
        ...latest,
        data: nextData,
        serverData: nextServerData,
        serverVersion: nextServerVersion,
        blockedGallery: undefined,
        syncStatus: pendingWrites.length > 0 ? 'pending-push' : 'synced',
      } satisfies LocalDocument)

      const matchingErrors = (
        await readErrorStates(errorsStore, scope.key)
      ).filter(
        (row) =>
          row.state === 'unresolved' &&
          row.documentId === recipeId &&
          row.technical.code === 'RECIPE_GALLERY_FULL',
      )
      for (const err of matchingErrors) {
        errorsStore.put({ ...err, state: 'resolved' })
      }
    },
  )

  store.changed()
  return { outcome: alreadyCommitted ? 'reconciled' : 'abandoned' }
}
