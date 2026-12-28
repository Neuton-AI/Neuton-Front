import { z } from 'zod'
import {
  currentOrderCacheAccess,
  type OrderCacheAccess,
  orderCacheAccess,
  projectOrderCache,
} from '@/features/orders/cacheProjection'
import { documentDataSchema, kindSchema } from './responseSchemas'
import type {
  Kind,
  LocalDocument,
  PendingPull,
  PendingScan,
  PendingWrite,
  RejectedSyncWork,
  StoredRecipePhotoBlob,
} from './types'

const DATABASE = 'neuton-documents-v3'
const STORES = [
  'documents',
  'writes',
  'pulls',
  'scans',
  'blobs',
  'settings',
  'syncErrors',
  'rejected',
] as const
type StoreName = (typeof STORES)[number]
const pendingWrite = z.looseObject({
  operation: z.enum(['edit', 'gallery', 'verify', 'archive']),
  key: z.string(),
  scope: z.string(),
  documentKey: z.string(),
  id: z.string(),
  updatedAt: z.number(),
  path: z.string(),
  method: z.enum(['PATCH', 'POST']),
  body: z.unknown().optional(),
  baseVersion: z.number(),
  attempted: z.boolean().optional(),
}) satisfies z.ZodType<PendingWrite>
const storeKey = z.object({ key: z.string() })
const scopedKey = storeKey.extend({ scope: z.string().optional() })
const storedDocumentKeys = z.array(
  z.object({
    key: z.string(),
    kind: kindSchema,
  }),
)
const storedDocument = z.looseObject({
  key: z.string(),
  scope: z.string(),
  kind: kindSchema,
  id: z.string(),
  updatedAt: z.number(),
  data: documentDataSchema,
  deleted: z.boolean(),
  localOnly: z.boolean().optional(),
  syncStatus: z.enum(['synced', 'pending-push', 'pending-pull']),
  lastSyncedAt: z.number().optional(),
  serverVersion: z.number().optional(),
  serverData: documentDataSchema.optional(),
  orderCacheAccess: z
    .object({ profit: z.boolean(), payments: z.boolean() })
    .optional(),
  conflicts: z.array(z.string()).optional(),
  remoteDeleted: z.boolean().optional(),
  blockedGallery: z
    .looseObject({
      mutationId: z.string(),
      addPhotoIds: z.array(z.string()),
      removePhotoIds: z.array(z.string()),
      previewPhotoId: z.string().nullish(),
      maxFiles: z.number(),
      currentCount: z.number(),
      detectedAt: z.number(),
      retryError: z.string().nullish(),
    })
    .optional(),
}) satisfies z.ZodType<LocalDocument>

const pendingScan = z.looseObject({
  key: z.string(),
  scope: z.string(),
  documentKey: z.string(),
  id: z.string(),
  kind: z.enum(['recipe', 'receipt']),
  filenames: z.array(z.string()),
  createdAt: z.number(),
  upload: z
    .looseObject({
      uploadId: z.string().nullable(),
      receiptId: z.string().nullable(),
      recipeId: z.string().nullable(),
      sources: z.array(
        z.looseObject({
          sourceId: z.string().nullable(),
          uploaded: z.boolean(),
        }),
      ),
    })
    .optional(),
}) satisfies z.ZodType<PendingScan>

const pullSchema = z.looseObject({
  key: z.string(),
  scope: z.string(),
  kind: kindSchema,
  id: z.string(),
  updatedAt: z.number(),
  deleted: z.boolean().optional(),
}) satisfies z.ZodType<PendingPull>

const storedBlob = z.custom<Blob>((value) => value instanceof Blob)
const recipeBlob = z.looseObject({
  key: z.string(),
  scope: z.string(),
  recipeId: z.string(),
  photoId: z.string(),
  file: storedBlob,
  previewBlob: storedBlob.nullable(),
  filename: z.string(),
  contentType: z.string(),
  byteSize: z.number(),
  width: z.number(),
  height: z.number(),
  staged: z.boolean().optional(),
  createdAt: z.number(),
}) satisfies z.ZodType<StoredRecipePhotoBlob>

export async function readRecipePhotoBlob(
  store: IDBObjectStore,
  key: string,
): Promise<StoredRecipePhotoBlob | undefined> {
  return recipeBlob.optional().parse(await result<unknown>(store.get(key)))
}

export async function readDocument(
  store: IDBObjectStore,
  key: string,
): Promise<LocalDocument | undefined> {
  return storedDocument.optional().parse(await result<unknown>(store.get(key)))
}

async function readPull(
  store: IDBObjectStore,
  key: string,
): Promise<PendingPull | undefined> {
  return pullSchema.optional().parse(await result<unknown>(store.get(key)))
}

let opening: Promise<IDBDatabase> | undefined
const events = new EventTarget()
const channel =
  typeof BroadcastChannel !== 'undefined'
    ? new BroadcastChannel(DATABASE)
    : null
channel?.addEventListener('message', () =>
  events.dispatchEvent(new Event('change')),
)
export function subscribe(listener: () => void) {
  events.addEventListener('change', listener)
  return () => {
    events.removeEventListener('change', listener)
  }
}
export function changed() {
  events.dispatchEvent(new Event('change'))
  channel?.postMessage('change')
}

export function database() {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1)
    request.onupgradeneeded = () => {
      for (const name of STORES) {
        const store = request.result.createObjectStore(name, {
          keyPath: 'key',
        })
        store.createIndex('scope', 'scope')
      }
    }
    request.onsuccess = () => {
      request.result.onversionchange = () => {
        request.result.close()
        opening = undefined
      }
      resolve(request.result)
    }
    request.onerror = () => {
      opening = undefined
      reject(request.error ?? new Error('Opening local storage failed.'))
    }
    request.onblocked = () => {
      reject(new Error('Storage blocked'))
    }
  })
  return opening
}
export function result<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => {
      resolve(request.result)
    }
    request.onerror = () => {
      reject(request.error ?? new Error('Local storage request failed.'))
    }
  })
}
export async function transaction<T>(
  names: StoreName[],
  write: (tx: IDBTransaction) => Promise<T> | T,
): Promise<T> {
  const db = await database()
  const tx = db.transaction(names, 'readwrite')
  const completed = new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => {
      resolve()
    }
    tx.onerror = tx.onabort = () => {
      reject(tx.error ?? new Error('Local storage transaction failed.'))
    }
  })
  try {
    const value = await write(tx)
    await completed
    return value
  } catch (error) {
    try {
      tx.abort()
    } catch {
      void 0
    }
    await completed.catch(() => undefined)
    throw error
  }
}
export async function rows<T>(
  name: StoreName,
  scope: string,
  schema: z.ZodType<T>,
): Promise<T[]> {
  const db = await database()
  const records: unknown = await result(
    db.transaction(name).objectStore(name).index('scope').getAll(scope),
  )
  return z.array(schema).parse(records)
}

export async function get(name: StoreName, key: string): Promise<unknown>
export async function get<T>(
  name: StoreName,
  key: string,
  schema: z.ZodType<T>,
): Promise<T | undefined>
export async function get(
  name: StoreName,
  key: string,
  schema?: z.ZodType,
): Promise<unknown> {
  const db = await database()
  const record = await result<unknown>(
    db.transaction(name).objectStore(name).get(key),
  )
  return schema ? schema.optional().parse(record) : record
}

export const getDocument = (key: string) =>
  get('documents', key, storedDocument)
export const getRecipePhotoBlob = (key: string) => get('blobs', key, recipeBlob)
export const pulls = (scope: string) => rows('pulls', scope, pullSchema)

const scanBlob = z.object({ files: z.array(storedBlob) })
export const getScanBlob = (key: string) => get('blobs', key, scanBlob)

const exportBlob = z.object({
  key: z.string(),
  files: z.array(storedBlob).optional(),
  file: storedBlob.optional(),
})
export const blobsForExport = (scope: string) =>
  rows('blobs', scope, exportBlob)

export function projectStoredOrder(
  row: LocalDocument,
  access = currentOrderCacheAccess(row.scope),
) {
  return {
    ...row,
    data: projectOrderCache(row.data, access),
    serverData: projectOrderCache(row.serverData, access),
    orderCacheAccess: access,
  }
}

export async function documents(scope: string) {
  const local = await rows('documents', scope, storedDocument)
  const access = currentOrderCacheAccess(scope)
  return local.map((row) =>
    row.kind === 'order' ? projectStoredOrder(row, access) : row,
  )
}
export async function readPendingWrites(
  store: IDBObjectStore,
  scope: string,
): Promise<PendingWrite[]> {
  const records: unknown = await result(store.index('scope').getAll(scope))
  return z.array(pendingWrite).parse(records)
}

export async function writes(scope: string) {
  const db = await database()
  return readPendingWrites(
    db.transaction('writes').objectStore('writes'),
    scope,
  )
}
export const scans = (scope: string) => rows('scans', scope, pendingScan)
const rejectedSyncWork = z.looseObject({
  key: z.string(),
  scope: z.string(),
  work: z.union([pendingWrite, pendingScan]),
  reason: z.enum(['permission_denied', 'depends_on_denied_write']),
}) satisfies z.ZodType<RejectedSyncWork>
export const rejectedWork = (scope: string) =>
  rows('rejected', scope, rejectedSyncWork)

export async function removeUnreadableDocuments(
  scope: string,
  kinds: Kind[],
  signal?: AbortSignal,
) {
  await transaction(['documents', 'pulls'], async (tx) => {
    for (const name of ['documents', 'pulls'] as const) {
      const objectStore = tx.objectStore(name)
      const records: unknown = await result(
        objectStore.index('scope').getAll(scope),
      )
      signal?.throwIfAborted()
      for (const row of storedDocumentKeys.parse(records)) {
        if (!kinds.includes(row.kind)) objectStore.delete(row.key)
      }
    }
  })
  changed()
}

export async function rejectDocumentWrite(
  write: PendingWrite,
  signal?: AbortSignal,
) {
  await transaction(
    ['writes', 'rejected', 'documents', 'pulls', 'blobs'],
    async (tx) => {
      const queue = tx.objectStore('writes')
      const docs = tx.objectStore('documents')
      const blobs = tx.objectStore('blobs')
      const pending = await readPendingWrites(queue, write.scope)
      const current = await readDocument(docs, write.documentKey)
      signal?.throwIfAborted()
      if (!pending.some((row) => row.key === write.key && row.id === write.id))
        return
      for (const row of pending) {
        if (
          row.documentKey !== write.documentKey ||
          row.updatedAt < write.updatedAt
        )
          continue
        tx.objectStore('rejected').put({
          key: row.key,
          scope: row.scope,
          work: row,
          reason:
            row.key === write.key
              ? 'permission_denied'
              : 'depends_on_denied_write',
        } satisfies RejectedSyncWork)
        queue.delete(row.key)
        if (row.operation === 'gallery' && current) {
          const galleryBody = z
            .object({
              gallery: z
                .object({ addPhotoIds: z.array(z.string()).optional() })
                .optional(),
            })
            .safeParse(row.body).data?.gallery
          for (const photoId of galleryBody?.addPhotoIds ?? []) {
            blobs.delete(`photo:${row.scope}:${current.id}:${photoId}`)
          }
        }
      }
      if (!current || current.scope !== write.scope) return
      const version = current.serverVersion
      if (current.serverData && version !== undefined) {
        const restored: LocalDocument = {
          ...current,
          data: current.serverData,
          updatedAt: version,
          deleted: current.remoteDeleted === true,
          syncStatus: 'synced',
          remoteDeleted: undefined,
          conflicts: undefined,
          blockedGallery: undefined,
        }
        docs.put(
          restored.kind === 'order' ? projectStoredOrder(restored) : restored,
        )
      } else {
        docs.delete(current.key)
      }
      const pulls = tx.objectStore('pulls')
      const existing = await readPull(pulls, current.key)
      signal?.throwIfAborted()
      if (!existing && version !== undefined) {
        pulls.put({
          key: current.key,
          scope: current.scope,
          kind: current.kind,
          id: current.id,
          updatedAt: version,
        } satisfies PendingPull)
      }
    },
  )
  changed()
}

export async function removeScan(scan: PendingScan, signal?: AbortSignal) {
  signal?.throwIfAborted()
  await transaction(['scans', 'blobs'], (tx) => {
    signal?.throwIfAborted()
    tx.objectStore('scans').delete(scan.key)
    tx.objectStore('blobs').delete(scan.key)
  })
  changed()
}

export async function rejectScan(scan: PendingScan, signal?: AbortSignal) {
  await transaction(['scans', 'rejected', 'documents'], async (tx) => {
    const queue = tx.objectStore('scans')
    const docs = tx.objectStore('documents')
    const current = pendingScan
      .optional()
      .parse(await result<unknown>(queue.get(scan.key)))
    const placeholder = await readDocument(docs, scan.documentKey)
    signal?.throwIfAborted()
    if (current?.scope !== scan.scope || current.id !== scan.id) return
    tx.objectStore('rejected').put({
      key: current.key,
      scope: current.scope,
      work: current,
      reason: 'permission_denied',
    } satisfies RejectedSyncWork)
    queue.delete(current.key)
    if (
      placeholder?.scope === scan.scope &&
      placeholder.localOnly &&
      placeholder.id === scan.id
    ) {
      docs.delete(placeholder.key)
    }
  })
  changed()
}

export async function reconcileOrderCache(
  scopes: ReadonlyMap<string, OrderCacheAccess>,
) {
  if (!scopes.size) return
  const updated = await transaction(['documents', 'pulls'], async (tx) => {
    let changedRows = false
    const docs = tx.objectStore('documents')
    const pulls = tx.objectStore('pulls')
    for (const [scope, access] of scopes) {
      const local = z
        .array(storedDocument)
        .parse(await result(docs.index('scope').getAll(scope)))
      for (const row of local) {
        if (row.kind !== 'order') continue
        const prior = row.orderCacheAccess
        const projected = projectStoredOrder(row, access)
        if (
          prior?.profit === access.profit &&
          prior.payments === access.payments &&
          row.data === projected.data &&
          row.serverData === projected.serverData
        )
          continue
        const needsRefresh =
          prior &&
          ((!prior.profit && access.profit) ||
            (!prior.payments && access.payments))
        if (needsRefresh && !row.deleted && row.serverVersion !== undefined) {
          const pull = await readPull(pulls, row.key)
          if (!pull) {
            pulls.put({
              key: row.key,
              scope,
              kind: 'order',
              id: row.id,
              updatedAt: row.serverVersion,
            } satisfies PendingPull)
          }
        }
        docs.put(projected)
        changedRows = true
      }
    }
    return changedRows
  })
  if (updated) changed()
}

export async function dropShopPartition(userId: string, shopId: string) {
  const scope = `${userId}:${shopId}`
  await transaction([...STORES], async (tx) => {
    for (const name of STORES) {
      const objectStore = tx.objectStore(name)
      const values = z
        .array(storeKey)
        .parse(await result(objectStore.index('scope').getAll(scope)))
      for (const value of values) objectStore.delete(value.key)
    }
  })
}

export async function dropUnlistedShopPartitions(
  userId: string,
  shopIds: readonly string[],
) {
  const keep = new Set(shopIds)
  const prefix = `${userId}:`
  const present = new Set<string>()
  const db = await database()
  const tx = db.transaction([...STORES], 'readonly')
  const completed = new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => {
      resolve()
    }
    tx.onerror = tx.onabort = () => {
      reject(tx.error ?? new Error('Local storage transaction failed.'))
    }
  })
  try {
    for (const name of STORES) {
      const values = z
        .array(scopedKey)
        .parse(await result(tx.objectStore(name).getAll()))
      for (const value of values) {
        if (!value.scope?.startsWith(prefix)) continue
        present.add(value.scope.slice(prefix.length))
      }
    }
    await completed
  } catch (error) {
    try {
      tx.abort()
    } catch {
      void 0
    }
    await completed.catch(() => undefined)
    throw error
  }
  for (const shopId of present) {
    if (!keep.has(shopId)) await dropShopPartition(userId, shopId)
  }
}

export async function logoutCleanup(userId: string) {
  await transaction(['documents', 'settings', 'pulls'], async (tx) => {
    for (const name of ['documents', 'settings', 'pulls'] as const) {
      const store = tx.objectStore(name)
      const rows: unknown = await result(store.getAll())
      if (name !== 'documents') {
        for (const row of z.array(scopedKey).parse(rows)) {
          if (row.scope?.startsWith(`${userId}:`)) store.delete(row.key)
        }
        continue
      }
      for (const value of z.array(storedDocument).parse(rows)) {
        if (!value.scope.startsWith(`${userId}:`)) continue
        if (value.syncStatus === 'synced') store.delete(value.key)
        else if (value.kind === 'order')
          store.put(projectStoredOrder(value, orderCacheAccess(undefined)))
      }
    }
  })
}
