import type * as apiModule from '@/lib/api'
import { asyncMock } from '@/test/asyncMock'
import { requireTestValue } from '../../test/requireTestValue'
import 'fake-indexeddb/auto'
import { Blob as NativeBlob, File as NativeFile } from 'node:buffer'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { readLocalRecipePhotoBlob } from '@/features/recipes/recipePhotosApi'
import type {
  PendingRecipePhotoFile,
  RecipePhoto,
} from '@/features/recipes/types'
import { cacheUploadPolicy } from '@/features/shops/uploadPolicy'
import { ApiError } from '@/lib/api'
import { syncDocuments } from './engine'
import { errorsFor } from './errors'
import {
  abandonBlockedGalleryUpload,
  retryBlockedGalleryUpload,
  saveRecipeWithPhotos,
} from './recipePhotosSync'
import * as store from './store'
import { documentKey, type LocalDocument, scopeFor } from './types'

const api = vi.hoisted(() => ({ fetch: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({
  ...(await original<typeof apiModule>()),
  apiFetch: api.fetch,
}))

const documentPhotosSchema = z.array(
  z.looseObject({
    id: z.string(),
    contentType: z.string(),
    width: z.number(),
    height: z.number(),
    byteSize: z.number(),
    position: z.number(),
    createdAt: z.string(),
    localOnly: z.boolean().optional(),
  }),
)

function documentPhotos(doc: LocalDocument | undefined) {
  return documentPhotosSchema.parse(requireTestValue(doc).data.photos)
}

const userId = 'user-photo'
const shopId = 'shop-photo'
const context = { userId, shopId }
const scope = scopeFor(userId, shopId)
const recipeId = '11111111-1111-1111-1111-111111111111'
const docKey = documentKey(scope, 'recipe', recipeId)

function makeSyncedPhoto(id: string, position: number): RecipePhoto {
  return {
    id,
    contentType: 'image/webp',
    width: 1200,
    height: 900,
    byteSize: 42_000,
    position,
    createdAt: `2026-01-01T00:00:0${position}.000Z`,
  }
}

function makePendingFile(
  id: string,
  options: {
    contentType?: string
    withPreview?: boolean
    filename?: string
  } = {},
): PendingRecipePhotoFile {
  const contentType = options.contentType ?? 'image/jpeg'
  const file = new Blob(['fake-image-bytes'], {
    type: contentType,
  })
  const previewBlob = options.withPreview
    ? new Blob(['webp-preview-bytes'], {
        type: 'image/webp',
      })
    : null
  return {
    id,
    file,
    previewBlob,
    filename: options.filename ?? 'cake.jpg',
    contentType,
    byteSize: 16,
    width: 1200,
    height: 1600,
  }
}

async function seedRecipe(
  photos: RecipePhoto[] = [],
  previewPhotoId: string | null = null,
) {
  const data = {
    id: recipeId,
    shopId,
    name: 'Chocolate Cake',
    photos,
    previewPhotoId,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  }
  await store.transaction(
    [
      'documents',
      'writes',
      'pulls',
      'scans',
      'blobs',
      'settings',
      'syncErrors',
      'rejected',
    ],
    (tx) => {
      for (const name of [
        'documents',
        'writes',
        'pulls',
        'scans',
        'blobs',
        'settings',
        'syncErrors',
        'rejected',
      ] as const) {
        tx.objectStore(name).clear()
      }
      tx.objectStore('documents').put({
        key: docKey,
        scope: scope.key,
        kind: 'recipe',
        id: recipeId,
        updatedAt: 100,
        data,
        serverVersion: 100,
        serverData: data,
        deleted: false,
        syncStatus: 'synced',
      } satisfies LocalDocument)
    },
  )
  await cacheUploadPolicy([scope], {
    maxFiles: 5,
    maxFileBytes: 10 * 1024 * 1024,
  })
}

describe('recipe photo offline persistence, replay, and conflict recovery', () => {
  beforeEach(async () => {
    vi.stubGlobal('File', NativeFile)
    vi.stubGlobal('Blob', NativeBlob)
    api.fetch.mockReset()
    Object.defineProperty(navigator, 'onLine', {
      value: false,
      configurable: true,
    })
    await seedRecipe()
  })

  it('saves photos and HEIC preview blobs offline atomically and preserves them across reads', async () => {
    const jpegId = '22222222-2222-2222-2222-222222222221'
    const heicId = '22222222-2222-2222-2222-222222222222'
    const result = await saveRecipeWithPhotos(
      recipeId,
      {
        gallery: {
          addPhotos: [
            makePendingFile(jpegId, { filename: 'front.jpg' }),
            makePendingFile(heicId, {
              filename: 'iphone.heic',
              contentType: 'image/heic',
              withPreview: true,
            }),
          ],
          removePhotoIds: [],
          previewPhotoId: heicId,
        },
      },
      context,
    )

    expect(result.recipe.photos?.map((photo) => photo.id)).toEqual([
      jpegId,
      heicId,
    ])
    expect(result.recipe.previewPhotoId).toBe(heicId)
    expect(result.recipe.photos?.every((photo) => photo.localOnly)).toBe(true)

    const storedJpeg = await readLocalRecipePhotoBlob(
      scope.key,
      recipeId,
      jpegId,
    )
    const storedHeic = await readLocalRecipePhotoBlob(
      scope.key,
      recipeId,
      heicId,
    )
    expect(storedJpeg?.filename).toBe('front.jpg')
    expect(storedHeic?.contentType).toBe('image/heic')
    expect(storedHeic?.previewBlob).not.toBeNull()

    const pendingWrites = await store.writes(scope.key)
    expect(pendingWrites).toHaveLength(1)
    expect(requireTestValue(pendingWrites[0]).operation).toBe('gallery')
  })

  it('leaves the last saved state intact and surfaces an actionable error when local storage fails', async () => {
    const spy = vi
      .spyOn(store, 'transaction')
      .mockRejectedValueOnce(
        new DOMException('Quota exceeded', 'QuotaExceededError'),
      )

    await expect(
      saveRecipeWithPhotos(
        recipeId,
        {
          gallery: {
            addPhotos: [
              makePendingFile('22222222-2222-2222-2222-222222222223'),
            ],
            removePhotoIds: [],
          },
        },
        context,
      ),
    ).rejects.toThrow(/storage is full/i)
    spy.mockRestore()

    const doc = await store.getDocument(docKey)
    expect(doc?.data.photos).toEqual([])
    expect(await store.writes(scope.key)).toEqual([])
  })

  it('stages pending photos on reconnect, renews an expired upload URL, and releases blobs after commit', async () => {
    const photoId = '33333333-3333-3333-3333-333333333331'
    await saveRecipeWithPhotos(
      recipeId,
      {
        gallery: {
          addPhotos: [makePendingFile(photoId)],
          removePhotoIds: [],
        },
      },
      context,
    )

    let putAttempts = 0
    const fetchMock = vi.fn(() => {
      putAttempts += 1
      if (putAttempts === 1) {
        return Promise.resolve(new Response(null, { status: 403 }))
      }
      return Promise.resolve(new Response(null, { status: 200 }))
    })
    vi.stubGlobal('fetch', fetchMock)

    const committedPhoto = makeSyncedPhoto(photoId, 0)
    let patchSyncId = ''
    let patchVersion = 0

    api.fetch.mockImplementation(
      asyncMock(
        (
          path: string,
          options?: {
            method?: string
            sync?: { id: string; updatedAt: number }
          },
        ) => {
          if (path === '/sync/changes') {
            return {
              status: 'changes',
              accessKey: 'ak-1',
              kinds: ['recipe'],
              cursor: '1',
              page: null,
              documents: [],
            }
          }
          if (path === `/recipes/${recipeId}/photos/presign`) {
            return {
              photoId,
              status: 'uploading',
              uploadUrl: `https://r2.test/put/${putAttempts}`,
              method: 'PUT',
              expiresIn: 600,
            }
          }
          if (path === `/recipes/${recipeId}/photos/${photoId}/stage`) {
            return {
              photoId,
              status: 'ready',
              contentType: 'image/webp',
              width: 1200,
              height: 1600,
              byteSize: 22_000,
            }
          }
          if (path === `/recipes/${recipeId}` && options?.method === 'PATCH') {
            patchSyncId = requireTestValue(options.sync).id
            patchVersion = requireTestValue(options.sync).updatedAt
            return {
              recipe: {
                id: recipeId,
                shopId,
                name: 'Chocolate Cake',
                photos: [committedPhoto],
                previewPhotoId: photoId,
              },
            }
          }
          if (path === `/recipes/${recipeId}` && !options?.method) {
            return {
              recipe: {
                id: recipeId,
                shopId,
                name: 'Chocolate Cake',
                photos: [committedPhoto],
                previewPhotoId: photoId,
              },
              syncVersion: patchVersion,
            }
          }
          throw new Error(`Unexpected API call: ${path}`)
        },
      ),
    )

    Object.defineProperty(navigator, 'onLine', {
      value: true,
      configurable: true,
    })
    await syncDocuments(scope, context)

    expect(putAttempts).toBe(2)
    expect(patchSyncId).toBeTruthy()
    expect(await store.writes(scope.key)).toEqual([])
    expect(
      await readLocalRecipePhotoBlob(scope.key, recipeId, photoId),
    ).toBeUndefined()

    const doc = await store.getDocument(docKey)
    expect(doc?.syncStatus).toBe('synced')
    const [photo] = documentPhotos(doc)
    expect(requireTestValue(photo).localOnly).toBeUndefined()
    expect(doc?.data.previewPhotoId).toBe(photoId)
  })

  it('replays a lost gallery commit response with the same mutation ID without duplicating photos', async () => {
    const photoId = '44444444-4444-4444-4444-444444444441'
    await saveRecipeWithPhotos(
      recipeId,
      {
        gallery: { addPhotos: [makePendingFile(photoId)], removePhotoIds: [] },
      },
      context,
    )

    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response(null, { status: 200 }))),
    )

    const seenMutationIds: string[] = []
    let droppedOnce = false
    const committedPhoto = makeSyncedPhoto(photoId, 0)

    api.fetch.mockImplementation(
      asyncMock(
        (
          path: string,
          options?: {
            method?: string
            sync?: { id: string; updatedAt: number }
          },
        ) => {
          if (path === '/sync/changes') {
            return {
              status: 'changes',
              accessKey: 'ak-1',
              kinds: ['recipe'],
              cursor: '1',
              page: null,
              documents: [],
            }
          }
          if (path === `/recipes/${recipeId}/photos/presign`) {
            return droppedOnce
              ? {
                  photoId,
                  status: 'committed',
                  contentType: 'image/webp',
                  width: 1200,
                  height: 1600,
                  byteSize: 22_000,
                }
              : {
                  photoId,
                  status: 'uploading',
                  uploadUrl: 'https://r2.test/put/1',
                  method: 'PUT',
                  expiresIn: 600,
                }
          }
          if (path === `/recipes/${recipeId}/photos/${photoId}/stage`) {
            return {
              photoId,
              status: 'ready',
              contentType: 'image/webp',
              width: 1200,
              height: 1600,
              byteSize: 22_000,
            }
          }
          if (path === `/recipes/${recipeId}` && options?.method === 'PATCH') {
            seenMutationIds.push(requireTestValue(options.sync).id)
            if (!droppedOnce) {
              droppedOnce = true
              throw new TypeError('Network lost after server commit')
            }
            return {
              recipe: {
                id: recipeId,
                shopId,
                name: 'Chocolate Cake',
                photos: [committedPhoto],
                previewPhotoId: photoId,
              },
            }
          }
          if (path === `/recipes/${recipeId}` && !options?.method) {
            return {
              recipe: {
                id: recipeId,
                shopId,
                name: 'Chocolate Cake',
                photos: [committedPhoto],
                previewPhotoId: photoId,
              },
              syncVersion: 101,
            }
          }
          throw new Error(`Unexpected API call: ${path}`)
        },
      ),
    )

    Object.defineProperty(navigator, 'onLine', {
      value: true,
      configurable: true,
    })
    await expect(syncDocuments(scope, context)).rejects.toThrow(/Network lost/)
    await syncDocuments(scope, context, { force: true })

    expect(seenMutationIds).toHaveLength(2)
    expect(seenMutationIds[0]).toBe(seenMutationIds[1])
    const doc = await store.getDocument(docKey)
    expect(documentPhotos(doc).map((p) => p.id)).toEqual([photoId])
    expect(
      await readLocalRecipePhotoBlob(scope.key, recipeId, photoId),
    ).toBeUndefined()
  })

  it('handles full-gallery conflict while keeping ordinary edits synced, then recovers via Retry after freeing a slot', async () => {
    const p1 = '55555555-5555-5555-5555-555555555501'
    const p2 = '55555555-5555-5555-5555-555555555502'
    const p3 = '55555555-5555-5555-5555-555555555503'
    const p4 = '55555555-5555-5555-5555-555555555504'
    const p5Remote = '55555555-5555-5555-5555-555555555505'
    const p5Local = '55555555-5555-5555-5555-555555555506'

    const initialFour = [p1, p2, p3, p4].map((id, idx) =>
      makeSyncedPhoto(id, idx),
    )
    await seedRecipe(initialFour, p1)

    await saveRecipeWithPhotos(
      recipeId,
      {
        recipePatch: { name: 'Dark Chocolate Cake' },
        gallery: {
          addPhotos: [makePendingFile(p5Local, { filename: 'mine.jpg' })],
          removePhotoIds: [],
        },
      },
      context,
    )

    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response(null, { status: 200 }))),
    )

    let serverVersion = 105
    let serverName = 'Chocolate Cake'
    let serverPhotos = [...initialFour, makeSyncedPhoto(p5Remote, 4)]
    let serverPreview: string | null = p1

    api.fetch.mockImplementation(
      asyncMock(
        (
          path: string,
          options?: {
            method?: string
            body?: {
              name?: string
              gallery?: { addPhotoIds?: string[]; removePhotoIds?: string[] }
            }
            sync?: { id: string; updatedAt: number; baseVersion: number }
          },
        ) => {
          if (path === '/sync/changes') {
            return {
              status: 'changes',
              accessKey: 'ak-2',
              kinds: ['recipe'],
              cursor: String(serverVersion),
              page: null,
              documents: [
                {
                  kind: 'recipe',
                  id: recipeId,
                  updatedAt: serverVersion,
                  deleted: false,
                },
              ],
            }
          }
          if (path === `/recipes/${recipeId}/photos/presign`) {
            return {
              photoId: p5Local,
              status: 'ready',
              contentType: 'image/webp',
              width: 1200,
              height: 1600,
              byteSize: 20_000,
            }
          }
          if (path === `/recipes/${recipeId}` && options?.method === 'PATCH') {
            if (requireTestValue(options.sync).baseVersion !== serverVersion) {
              return { syncConflict: true }
            }
            if (options.body?.name) {
              serverName = options.body.name
              serverVersion = requireTestValue(options.sync).updatedAt
              return {
                recipe: {
                  id: recipeId,
                  shopId,
                  name: serverName,
                  photos: serverPhotos,
                  previewPhotoId: serverPreview,
                },
              }
            }
            if (options.body?.gallery) {
              const removeSet = new Set(
                options.body.gallery.removePhotoIds ?? [],
              )
              const kept = serverPhotos.filter((p) => !removeSet.has(p.id))
              const adds = (options.body.gallery.addPhotoIds ?? []).filter(
                (id) => !kept.some((p) => p.id === id),
              )
              if (kept.length + adds.length > 5) {
                throw new ApiError(
                  'A recipe can have at most 5 photos.',
                  409,
                  'RECIPE_GALLERY_FULL',
                  undefined,
                  undefined,
                  { maxFiles: 5, currentCount: serverPhotos.length },
                )
              }
              serverPhotos = [
                ...kept,
                ...adds.map((id, idx) =>
                  makeSyncedPhoto(id, kept.length + idx),
                ),
              ].map((p, idx) => ({ ...p, position: idx }))
              serverPreview = serverPhotos[0]?.id ?? null
              serverVersion = requireTestValue(options.sync).updatedAt
              return {
                recipe: {
                  id: recipeId,
                  shopId,
                  name: serverName,
                  photos: serverPhotos,
                  previewPhotoId: serverPreview,
                },
              }
            }
          }
          if (path === `/recipes/${recipeId}` && !options?.method) {
            return {
              recipe: {
                id: recipeId,
                shopId,
                name: serverName,
                photos: serverPhotos,
                previewPhotoId: serverPreview,
              },
              syncVersion: serverVersion,
            }
          }
          throw new Error(`Unexpected API call: ${path}`)
        },
      ),
    )

    Object.defineProperty(navigator, 'onLine', {
      value: true,
      configurable: true,
    })
    await expect(syncDocuments(scope, context)).rejects.toThrow(
      /at most 5 photos/i,
    )

    expect(serverName).toBe('Dark Chocolate Cake')
    const afterConflict = await store.getDocument(docKey)
    expect(afterConflict?.data.name).toBe('Dark Chocolate Cake')
    expect(documentPhotos(afterConflict).map((p) => p.id)).toEqual([
      p1,
      p2,
      p3,
      p4,
      p5Remote,
    ])
    expect(afterConflict?.blockedGallery?.addPhotoIds).toEqual([p5Local])
    expect(
      await readLocalRecipePhotoBlob(scope.key, recipeId, p5Local),
    ).toBeDefined()

    const unresolvedErrors = (await errorsFor(scope.key)).filter(
      (e) => e.state === 'unresolved',
    )
    expect(unresolvedErrors.some((e) => e.message === 'Gallery full')).toBe(
      true,
    )

    const retryTooEarly = await retryBlockedGalleryUpload(
      scope,
      recipeId,
      context,
    )
    expect(retryTooEarly.status).toBe('still_full')

    await saveRecipeWithPhotos(
      recipeId,
      { gallery: { addPhotos: [], removePhotoIds: [p2] } },
      context,
    )
    await syncDocuments(scope, context, { force: true })
    expect(serverPhotos.map((p) => p.id)).toEqual([p1, p3, p4, p5Remote])

    const retryResult = await retryBlockedGalleryUpload(
      scope,
      recipeId,
      context,
    )
    expect(retryResult.status).toBe('synced')
    expect(serverPhotos.map((p) => p.id)).toEqual([
      p1,
      p3,
      p4,
      p5Remote,
      p5Local,
    ])
    expect(
      await readLocalRecipePhotoBlob(scope.key, recipeId, p5Local),
    ).toBeUndefined()
    const finalDoc = await store.getDocument(docKey)
    expect(finalDoc?.blockedGallery).toBeUndefined()
  })

  it('abandons an uncommitted gallery conflict while preserving ordinary edits, and reconciles if already committed', async () => {
    const p1 = '66666666-6666-6666-6666-666666666601'
    const pLocal = '66666666-6666-6666-6666-666666666609'
    const syncedPhoto = makeSyncedPhoto(p1, 0)
    await seedRecipe([syncedPhoto], p1)

    await store.transaction(['documents', 'blobs'], (tx) => {
      tx.objectStore('documents').put({
        key: docKey,
        scope: scope.key,
        kind: 'recipe',
        id: recipeId,
        updatedAt: 105,
        data: {
          id: recipeId,
          shopId,
          name: 'Local Edited Name',
          photos: [syncedPhoto],
          previewPhotoId: pLocal,
        },
        serverVersion: 100,
        serverData: {
          id: recipeId,
          shopId,
          name: 'Chocolate Cake',
          photos: [syncedPhoto],
          previewPhotoId: p1,
        },
        deleted: false,
        syncStatus: 'pending-push',
        blockedGallery: {
          mutationId: 'm-1',
          addPhotoIds: [pLocal],
          removePhotoIds: [],
          previewPhotoId: pLocal,
          maxFiles: 5,
          currentCount: 5,
          detectedAt: 105,
        },
      } satisfies LocalDocument)
      tx.objectStore('blobs').put({
        key: `photo:${scope.key}:${recipeId}:${pLocal}`,
        scope: scope.key,
        recipeId,
        photoId: pLocal,
        file: new Blob(['bytes'], {
          type: 'image/jpeg',
        }),
        previewBlob: null,
        filename: 'pending.jpg',
        contentType: 'image/jpeg',
        byteSize: 5,
        width: 100,
        height: 100,
        createdAt: 105,
      })
    })

    Object.defineProperty(navigator, 'onLine', {
      value: true,
      configurable: true,
    })
    api.fetch.mockResolvedValueOnce({
      recipe: {
        id: recipeId,
        shopId,
        name: 'Chocolate Cake',
        photos: [syncedPhoto],
        previewPhotoId: p1,
      },
      syncVersion: 100,
    })
    const abandoned = await abandonBlockedGalleryUpload(
      scope,
      recipeId,
      context,
    )
    expect(abandoned.outcome).toBe('abandoned')

    const docAfterAbandon = await store.getDocument(docKey)
    expect(docAfterAbandon?.data.name).toBe('Local Edited Name')
    expect(docAfterAbandon?.data.previewPhotoId).toBe(p1)
    expect(docAfterAbandon?.blockedGallery).toBeUndefined()
    expect(
      await readLocalRecipePhotoBlob(scope.key, recipeId, pLocal),
    ).toBeUndefined()

    await store.transaction(['documents'], (tx) => {
      tx.objectStore('documents').put({
        ...requireTestValue(docAfterAbandon),
        blockedGallery: {
          mutationId: 'm-2',
          addPhotoIds: [pLocal],
          removePhotoIds: [],
          previewPhotoId: pLocal,
          maxFiles: 5,
          currentCount: 5,
          detectedAt: 110,
        },
      })
    })
    const committedLocalPhoto = makeSyncedPhoto(pLocal, 1)
    api.fetch.mockResolvedValueOnce({
      recipe: {
        id: recipeId,
        shopId,
        name: 'Chocolate Cake',
        photos: [syncedPhoto, committedLocalPhoto],
        previewPhotoId: pLocal,
      },
      syncVersion: 112,
    })
    const reconciled = await abandonBlockedGalleryUpload(
      scope,
      recipeId,
      context,
    )
    expect(reconciled.outcome).toBe('reconciled')
    const docAfterReconcile = await store.getDocument(docKey)
    expect(documentPhotos(docAfterReconcile).map((p) => p.id)).toEqual([
      p1,
      pLocal,
    ])
    expect(docAfterReconcile?.data.previewPhotoId).toBe(pLocal)
    expect(docAfterReconcile?.blockedGallery).toBeUndefined()
  })
})
