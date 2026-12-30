import assert from 'node:assert/strict'
import { receiptDetailSchema } from '@/features/receipts/responseSchemas'
import { recipeSchema } from '@/features/recipes/responseSchemas'
import { documentFetchDecoded } from '@/features/sync/documentResponse'
import type * as apiModule from '@/lib/api'
import { asyncMock } from '@/test/asyncMock'
import { requireTestValue } from '../../test/requireTestValue'
import 'fake-indexeddb/auto'
import { Blob as NativeBlob, File as NativeFile } from 'node:buffer'
import { onlineManager } from '@tanstack/react-query'
import { act, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { useUpdateRecipe } from '@/features/recipes/recipesApi'
import {
  cacheUploadPolicy,
  readUploadPolicy,
} from '@/features/shops/uploadPolicy'
import { ApiError, type RequestOptions } from '@/lib/api'
import * as telemetry from '@/lib/telemetry'
import { buildReceiptDetail } from '@/test/factories/receipts.factory'
import { buildRecipe } from '@/test/factories/recipes.factory'
import { renderHookWithProviders } from '@/test/render'
import { documentFetch, saveScan } from './documentsApi'
import { syncActivity, syncDocuments } from './engine'
import { errorsFor, recordError, writeContext } from './errors'
import * as store from './store'
import { documentKey, type LocalDocument, scopeFor } from './types'

const localReceiptListSchema = z.looseObject({
  receipts: z.array(
    z.looseObject({
      localUpload: z.boolean(),
      itemCount: z.number().optional(),
    }),
  ),
})
const storedDocumentSchema = z.object({
  data: z.object({ status: z.unknown() }),
})

function isUnverifiedDocument(value: unknown): boolean {
  const parsed = storedDocumentSchema.safeParse(value)
  return parsed.success && parsed.data.data.status === 'unverified'
}

function prototypeMethod<T, K extends keyof T>(target: T, key: K): T[K] {
  return target[key]
}

vi.unmock('./documentsApi')
const api = vi.hoisted(() => ({
  fetch: vi.fn<(path: string, options: RequestOptions) => Promise<unknown>>(),
}))
vi.mock('@/lib/api', async (original) => ({
  ...(await original<typeof apiModule>()),
  apiFetch: api.fetch,
}))
const userId = 'user-one'
const context = { userId, shopId: 'shop-one' }
const scope = scopeFor(userId, context.shopId)
const id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
const key = documentKey(scope, 'recipe', id)
const originalData = { id, name: 'Original', createdAt: '2026-01-01' }
const original: LocalDocument = {
  key,
  scope: scope.key,
  kind: 'recipe',
  id,
  updatedAt: 100,
  data: originalData,
  serverVersion: 100,
  serverData: originalData,
  deleted: false,
  syncStatus: 'synced',
}

beforeEach(async () => {
  vi.stubGlobal('File', NativeFile)
  vi.stubGlobal('Blob', NativeBlob)
  api.fetch.mockReset()
  Object.defineProperty(navigator, 'onLine', {
    value: false,
    configurable: true,
  })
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
      ])
        tx.objectStore(name).clear()
      tx.objectStore('documents').put(original)
    },
  )
})

const accessKey = 'test-access'
const completeBody = z.object({ uploadId: z.string() })
const presignBody = z.object({
  clientRequestId: z.string(),
  sources: z.array(z.object({ originalFilename: z.string() })),
})
const changesBody = z.looseObject({
  accessKey: z.string().optional(),
  cursor: z.string().optional(),
  page: z.unknown(),
})

it('caches an authenticated upload policy separately from the sync checkpoint and other shops', async () => {
  const policy = { maxFiles: 5, maxFileBytes: 10 * 1024 * 1024 }
  await expect(readUploadPolicy(scope)).resolves.toBeUndefined()
  await cacheUploadPolicy([scope], policy)
  await cacheUploadPolicy([scope], undefined)
  await cacheUploadPolicy([scope], { ...policy, maxFiles: 0 })
  await expect(readUploadPolicy(scope)).resolves.toEqual(policy)
  await expect(
    readUploadPolicy(scopeFor(userId, 'another-shop')),
  ).resolves.toBeUndefined()
  await expect(
    readUploadPolicy(scopeFor('another-user', context.shopId)),
  ).resolves.toBeUndefined()
  await expect(store.get('settings', scope.key)).resolves.toBeUndefined()
  await store.dropUnlistedShopPartitions(userId, [])
  await expect(readUploadPolicy(scope)).resolves.toBeUndefined()
})
const changePage = (documents: unknown[], cursor = '42') => ({
  status: 'changes',
  kinds: ['recipe', 'receipt', 'order'],
  accessKey,
  cursor,
  page: null,
  documents,
})

it('requires a downloaded server revision before saving an edit', async () => {
  await store.transaction(['documents'], (tx) => {
    tx.objectStore('documents').put({
      ...original,
      serverVersion: undefined,
      serverData: undefined,
    } satisfies LocalDocument)
  })
  await expect(
    documentFetch(`/recipes/${id}`, {
      ...context,
      method: 'PATCH',
      body: { name: 'No server revision' },
    }),
  ).rejects.toThrow('Sync required')
  expect(await store.writes(scope.key)).toEqual([])
  expect(await store.get('documents', key)).toMatchObject({
    data: originalData,
  })
})

it('loads receipt details online when the cache only has a summary', async () => {
  const detail = buildReceiptDetail()
  const { items, sources, ...summary } = detail
  const path = `/receipts/${detail.id}`
  const receipt: LocalDocument = {
    ...original,
    id: detail.id,
    key: documentKey(scope, 'receipt', detail.id),
    kind: 'receipt',
    data: summary,
  }
  await store.transaction(['documents'], (tx) => {
    tx.objectStore('documents').put(receipt)
  })

  await expect(documentFetch('/receipts', context)).resolves.toEqual({
    receipts: [{ ...summary, itemCount: undefined, localUpload: false }],
  })
  await expect(documentFetch(path, context)).rejects.toThrow(
    'Receipt details are unavailable offline',
  )
  expect(api.fetch).not.toHaveBeenCalled()

  Object.defineProperty(navigator, 'onLine', {
    value: true,
    configurable: true,
  })
  api.fetch
    .mockResolvedValueOnce({ receipt: summary })
    .mockResolvedValueOnce({ receipt: detail })
  await expect(documentFetch(path, context)).rejects.toThrow(
    'Receipt details are unavailable',
  )
  await expect(documentFetch(path, context)).resolves.toEqual({
    receipt: detail,
  })

  await store.transaction(['documents'], (tx) => {
    tx.objectStore('documents').put({
      ...receipt,
      data: { ...summary, items, sources },
    })
  })
  Object.defineProperty(navigator, 'onLine', {
    value: false,
    configurable: true,
  })
  await expect(documentFetch(path, context)).resolves.toEqual({
    receipt: detail,
  })
  await expect(documentFetch('/receipts', context)).resolves.toEqual({
    receipts: [{ ...summary, itemCount: items.length, localUpload: false }],
  })
  expect(api.fetch).toHaveBeenCalledTimes(2)
})

it('uses a cursor after paging through the initial download and transfers no documents on an unchanged check', async () => {
  const first = { kind: 'recipe', id, updatedAt: 100 }
  const second = { kind: 'recipe', id: 'second-recipe', updatedAt: 200 }
  const page = {
    through: '42',
    after: { revision: '41', kind: first.kind, id: first.id },
  }
  api.fetch.mockImplementation(
    asyncMock((path: string, options: RequestOptions) => {
      if (path === '/sync/changes') {
        const request = changesBody.parse(options.body)
        expect(request).not.toHaveProperty('documents')
        if (request.cursor === '42') return changePage([])
        if (request.page) {
          expect(request.page).toEqual(page)
          expect(request.accessKey).toEqual(accessKey)
          return changePage([second])
        }
        return { ...changePage([first]), page }
      }
      if (path === '/recipes/second-recipe')
        return { recipe: { id: second.id, name: 'New recipe' } }
      throw new Error(path)
    }),
  )
  online()
  await syncDocuments(scope, context)
  expect(await store.documents(scope.key)).toHaveLength(2)
  expect(api.fetch.mock.calls.map(([path]) => path)).toEqual([
    '/sync/changes',
    '/sync/changes',
    '/recipes/second-recipe',
  ])
  api.fetch.mockClear()
  await syncDocuments(scope, context)
  expect(api.fetch.mock.calls.map(([path]) => path)).toEqual(['/sync/changes'])
  expect(requireTestValue(api.fetch.mock.calls[0])[1].body).toMatchObject({
    accessKey,
    cursor: '42',
  })
})

const online = () =>
  Object.defineProperty(navigator, 'onLine', {
    value: true,
    configurable: true,
  })

it('correlates two resets and subsequent pages with a separate IndexedDB failure', async () => {
  const reset = (accessKey: string) => ({
    status: 'reset',
    accessKey,
    kinds: ['recipe'],
  })
  const document = {
    kind: 'recipe',
    id,
    updatedAt: 200,
    name: 'private-document',
  }
  const changes = {
    ...changePage([document], 'private-cursor'),
    accessKey: 'private-access-2',
  }
  const page = {
    through: changes.cursor,
    after: { revision: '200', kind: 'recipe', id },
  }
  api.fetch
    .mockResolvedValueOnce(reset('private-access-1'))
    .mockResolvedValueOnce(reset(changes.accessKey))
    .mockResolvedValueOnce({ ...changes, page })
    .mockResolvedValueOnce({ ...changes, documents: [] })
    .mockResolvedValueOnce(changePage([]))

  online()
  const report = vi.spyOn(telemetry, 'reportSyncEvent')
  const originalPut = prototypeMethod(IDBObjectStore.prototype, 'put')
  const put = vi
    .spyOn(IDBObjectStore.prototype, 'put')
    .mockImplementation(function (
      this: IDBObjectStore,
      value: unknown,
      key?: IDBValidKey,
    ) {
      if (this.name === 'pulls')
        throw new DOMException('private-storage-key', 'QuotaExceededError')
      return originalPut.call(this, value, key)
    })
  try {
    await expect(syncDocuments(scope, context)).rejects.toThrow(
      'private-storage-key',
    )
    expect(await store.get('settings', scope.key)).toBeUndefined()
    const requests = api.fetch.mock.calls.map(([path, options]) => ({
      path,
      ...options,
    }))
    expect(requests.map(({ path }) => path)).toEqual(
      Array.from({ length: 4 }, () => '/sync/changes'),
    )
    const runId = requests[0]?.syncRunId
    expect(z.uuid().safeParse(runId).success).toBe(true)
    expect(requests.map(({ syncRunId }) => syncRunId)).toEqual([
      runId,
      runId,
      runId,
      runId,
    ])
    expect(requests.map(({ body }) => body)).toEqual([
      { cursor: undefined, accessKey: undefined, page: undefined },
      { cursor: undefined, accessKey: 'private-access-1', page: undefined },
      { cursor: undefined, accessKey: changes.accessKey, page: undefined },
      { cursor: undefined, accessKey: changes.accessKey, page },
    ])

    const failure = requireTestValue((await errorsFor(scope.key)).at(0))
    const diagnosticId = failure.technical.diagnosticId
    expect(z.uuid().safeParse(diagnosticId).success).toBe(true)
    expect(report.mock.calls.map(([event]) => event)).toEqual([
      {
        operation: 'browser.sync.changes',
        outcome: 'succeeded',
        owner: 'http',
        reason: 'none',
        syncRunId: runId,
        resetCount: 2,
        pageCount: 2,
        documentCount: 1,
      },
      {
        operation: 'browser.sync.persistence',
        outcome: 'failed',
        owner: 'browser',
        reason: 'storage',
        syncRunId: runId,
        mutationId: undefined,
        diagnosticId,
      },
    ])
    expect(failure.technical.message).toBe('Storage full')

    put.mockRestore()
    await syncDocuments(scope, context, { force: true })
    const newRunId = api.fetch.mock.calls.at(-1)?.[1].syncRunId
    expect(z.uuid().safeParse(newRunId).success).toBe(true)
    expect(newRunId).not.toBe(runId)
    expect(await store.get('settings', scope.key)).toMatchObject({
      checkpoint: { cursor: '42', accessKey },
    })
  } finally {
    put.mockRestore()
    report.mockRestore()
  }
})

it.each([
  {
    response: {},
    reason: 'reconciliation',
    message: 'Sync response is missing the document',
  },
  {
    response: new DOMException('deadline', 'TimeoutError'),
    reason: 'timeout',
    message: 'deadline',
  },
])(
  'records $reason separately from a successful changes response',
  async ({ response, reason, message }) => {
    online()
    const report = vi.spyOn(telemetry, 'reportSyncEvent')
    api.fetch.mockResolvedValueOnce(
      changePage([{ kind: 'recipe', id, updatedAt: 200 }]),
    )
    if (response instanceof DOMException)
      api.fetch.mockRejectedValueOnce(response)
    else api.fetch.mockResolvedValueOnce(response)
    try {
      await expect(syncDocuments(scope, context)).rejects.toThrow(message)
      const syncRunId = api.fetch.mock.calls[0]?.[1].syncRunId
      expect(api.fetch.mock.calls[1]?.[1].syncRunId).toBe(syncRunId)
      const failure = requireTestValue((await errorsFor(scope.key)).at(0))
      expect(report).toHaveBeenLastCalledWith({
        operation: 'browser.sync.pull',
        outcome: 'failed',
        owner: 'browser',
        reason,
        syncRunId,
        mutationId: undefined,
        diagnosticId: failure.technical.diagnosticId,
      })
      expect(z.uuid().safeParse(failure.technical.diagnosticId).success).toBe(
        true,
      )
      expect(await store.get('settings', scope.key)).toBeUndefined()
    } finally {
      report.mockRestore()
    }
  },
)

it('keeps the saved cursor until all downloads succeed and then applies a permission reset', async () => {
  const revokedId = 'restricted-order'
  const revokedKey = documentKey(scope, 'order', revokedId)
  await store.transaction(['documents', 'settings'], (tx) => {
    tx.objectStore('documents').put({
      ...original,
      key: revokedKey,
      id: revokedId,
      kind: 'order',
    })
    tx.objectStore('settings').put({
      key: scope.key,
      scope: scope.key,
      checkpoint: { cursor: '41', accessKey },
    })
  })
  let fail = true
  const nextAccess = 'changed-grants'
  api.fetch.mockImplementation(
    asyncMock((path: string, options: RequestOptions) => {
      if (path === '/sync/changes') {
        const request = changesBody.parse(options.body)
        if (request.accessKey === accessKey) {
          return { status: 'reset', accessKey: nextAccess, kinds: ['recipe'] }
        }
        expect(request.cursor).toBeUndefined()
        return {
          ...changePage([{ kind: 'recipe', id, updatedAt: 100 }]),
          accessKey: nextAccess,
        }
      }
      if (fail) throw new ApiError('Download failed', 503)
      return { recipe: { ...original.data, name: 'New permission projection' } }
    }),
  )
  online()
  await expect(syncDocuments(scope, context)).rejects.toThrow('Download failed')
  expect(await store.get('documents', revokedKey)).toBeUndefined()
  expect(await store.get('settings', scope.key)).toMatchObject({
    checkpoint: { cursor: '41', accessKey },
  })
  fail = false
  await syncDocuments(scope, context, { force: true })
  expect(await store.get('settings', scope.key)).toMatchObject({
    checkpoint: { cursor: '42', accessKey: nextAccess },
  })
  expect(await store.getDocument(key)).toMatchObject({
    data: { name: 'New permission projection' },
  })
})

it('archives a recipe offline and replays the same mutation after losing its response', async () => {
  const recipe = {
    ...buildRecipe(),
    id,
    sources: [
      {
        sourceId: 'scan',
        storagePath: 'shop-one/recipes/scan.jpg',
        originalFilename: 'scan.jpg',
        contentType: 'image/jpeg',
        byteSize: 100,
      },
    ],
  }
  await store.transaction(['documents'], (tx) => {
    tx.objectStore('documents').put({ ...original, data: recipe })
  })
  const detailPath = `/recipes/${id}`
  const archivePath = `${detailPath}/archive`
  const report = vi.spyOn(telemetry, 'reportSyncEvent')
  try {
    await documentFetch(archivePath, { ...context, method: 'POST' })
    await documentFetch(archivePath, { ...context, method: 'POST' })
    const pendingArchive = requireTestValue(
      (await store.writes(scope.key)).at(0),
    )
    expect(report.mock.calls).toEqual([
      [
        {
          operation: 'browser.sync.mutation',
          outcome: 'deferred',
          owner: 'browser',
          reason: 'offline',
          mutationId: pendingArchive.id,
        },
      ],
    ])
    expect(api.fetch).not.toHaveBeenCalled()
  } finally {
    report.mockRestore()
  }

  expect(await documentFetch(detailPath, context)).toMatchObject({
    recipe: {
      id,
      isActive: false,
      costing: recipe.costing,
      sources: recipe.sources,
    },
  })
  expect(await store.getDocument(key)).toMatchObject({
    deleted: false,
  })
  const writes = await store.writes(scope.key)
  expect(writes).toMatchObject([
    {
      path: archivePath,
      method: 'POST',
      operation: 'archive',
      baseVersion: 100,
    },
  ])
  const archive = requireTestValue(writes[0])
  let committed = false
  const replay = vi.fn((_options: RequestOptions) => {
    if (!committed) {
      committed = true
      return Promise.reject(new ApiError('Response lost', 503))
    }
    return Promise.resolve({ ok: true })
  })
  api.fetch.mockImplementation(async (path: string, options) => {
    if (path === '/sync/changes') {
      const updatedAt = committed ? archive.updatedAt : 100
      return changePage([{ kind: 'recipe', id, updatedAt }])
    }
    if (path === archivePath) return replay(options)
    if (path === detailPath) return { recipe: { ...recipe, isActive: false } }
    throw new Error(path)
  })

  online()
  await expect(syncDocuments(scope, context)).rejects.toThrow('Response lost')
  expect(await store.writes(scope.key)).toEqual(writes)
  const [failure] = await errorsFor(scope.key)
  assert.ok(failure)
  expect(failure.nextRetryAt).toBeGreaterThan(Date.now())
  const clock = vi
    .spyOn(Date, 'now')
    .mockReturnValue(requireTestValue(failure.nextRetryAt) + 1)
  try {
    await syncDocuments(scope, context)
  } finally {
    clock.mockRestore()
  }

  expect(replay).toHaveBeenCalledTimes(2)
  expect(z.uuid().safeParse(archive.id).success).toBe(true)
  const runIds = replay.mock.calls.map(([options]) =>
    z.uuid().parse(options.syncRunId),
  )
  expect(new Set(runIds).size).toBe(2)
  for (const [options] of replay.mock.calls) {
    expect(options).toMatchObject({
      method: 'POST',
      sync: { id: archive.id, updatedAt: archive.updatedAt, baseVersion: 100 },
    })
  }
  expect(await store.writes(scope.key)).toEqual([])
  expect(await documentFetch(detailPath, context)).toMatchObject({
    recipe: { id, isActive: false },
  })
})

it('leaves a receipt in the cache when an unsupported delete returns 404', async () => {
  const receiptKey = documentKey(scope, 'receipt', id)
  const receipt: LocalDocument = {
    ...original,
    key: receiptKey,
    kind: 'receipt',
    data: { ...original.data, status: 'unverified' },
  }
  await store.transaction(['documents'], (tx) => {
    tx.objectStore('documents').put(receipt)
  })
  api.fetch.mockRejectedValue(new ApiError('Route not found', 404))

  await expect(
    documentFetch(`/receipts/${id}`, { ...context, method: 'DELETE' }),
  ).rejects.toMatchObject({ status: 404 })

  expect(await store.get('documents', receiptKey)).toEqual(receipt)
  expect(await store.writes(scope.key)).toEqual([])
})

it('reads cached pricing without an extra download or pricing request', async () => {
  const recipe = { ...buildRecipe(), id }
  await store.transaction(['documents', 'settings'], (tx) => {
    tx.objectStore('documents').put({ ...original, data: recipe })
    tx.objectStore('settings').put({
      key: scope.key,
      scope: scope.key,
      initialized: true,
    })
  })
  online()
  api.fetch.mockResolvedValue(changePage([]))
  await syncDocuments(scope, context)
  const local = await documentFetchDecoded(
    `/recipes/${id}`,
    context,
    z.looseObject({
      recipe: recipeSchema,
    }),
  )
  expect(local.recipe.orderPricing?.unitPrice).toBe('10.50')
  expect(api.fetch.mock.calls.every(([path]) => path === '/sync/changes')).toBe(
    true,
  )
})

it('refreshes cached pricing through normal sync', async () => {
  const recipe = { ...buildRecipe(), id }
  await store.transaction(['documents', 'settings'], (tx) => {
    tx.objectStore('documents').put({ ...original, data: recipe })
    tx.objectStore('settings').put({
      key: scope.key,
      scope: scope.key,
      initialized: true,
    })
  })
  const pricing = { unitPrice: '3.33', unitCost: '3.3333', costComplete: false }
  api.fetch.mockImplementation(
    asyncMock((path: string) => {
      if (path === '/sync/changes') {
        return changePage([{ kind: 'recipe', id, updatedAt: 200 }])
      }
      expect(path).toBe(`/recipes/${id}`)
      return {
        recipe: { ...recipe, orderPricing: pricing, orderPricingError: null },
        syncVersion: 201,
      }
    }),
  )
  online()
  await syncDocuments(scope, context)
  const saved = await store.getDocument(key)
  expect(saved?.updatedAt).toBe(201)
  expect(saved?.data.orderPricing).toEqual(pricing)
  const local = await documentFetchDecoded(
    `/recipes/${id}`,
    context,
    z.looseObject({
      recipe: recipeSchema,
    }),
  )
  expect(local.recipe.orderPricing).toEqual(pricing)
  expect(
    api.fetch.mock.calls.filter(([path]) => path === `/recipes/${id}`),
  ).toHaveLength(1)
})

it('keeps cached partial prices readable when a download fails', async () => {
  const recipe = {
    ...buildRecipe({
      yieldQuantity: '3',
      orderPricing: {
        unitPrice: '3.33',
        unitCost: '3.3333',
        costComplete: false,
      },
    }),
    id,
  }
  await store.transaction(['documents'], (tx) =>
    tx.objectStore('documents').put({ ...original, data: recipe }),
  )
  api.fetch.mockImplementation(
    asyncMock((path: string) => {
      if (path === '/sync/changes')
        return changePage([{ kind: 'recipe', id, updatedAt: 200 }])
      throw new ApiError('Download failed', 0)
    }),
  )
  online()
  await expect(syncDocuments(scope, context)).rejects.toThrow('Download failed')
  const local = await documentFetchDecoded(
    `/recipes/${id}`,
    context,
    z.looseObject({
      recipe: recipeSchema,
    }),
  )
  expect(local.recipe.orderPricing?.unitPrice).toBe('3.33')
  expect((await store.getDocument(key))?.deleted).toBe(false)
})

it.each([
  { yieldQuantity: 2 },
  { prepTimeMinutes: 30 },
  { targetMarginPct: 35 },
  { ingredients: [] },
])(
  'invalidates pricing for local cost edit %j, while preserving it for a rename',
  async (costEdit) => {
    const recipe = {
      ...buildRecipe(),
      id,
      orderPricing: {
        unitPrice: '10.50',
        unitCost: '2.1000',
        costComplete: true,
      },
    }
    await store.transaction(['documents'], (tx) =>
      tx.objectStore('documents').put({ ...original, data: recipe }),
    )
    await documentFetch(`/recipes/${id}`, {
      ...context,
      method: 'PATCH',
      body: { name: 'Renamed' },
    })
    let local = await documentFetchDecoded(
      `/recipes/${id}`,
      context,
      z.looseObject({
        recipe: recipeSchema,
      }),
    )
    expect(local.recipe.orderPricing?.unitPrice).toBe('10.50')
    await documentFetch(`/recipes/${id}`, {
      ...context,
      method: 'PATCH',
      body: costEdit,
    })
    local = await documentFetchDecoded(
      `/recipes/${id}`,
      context,
      z.looseObject({
        recipe: recipeSchema,
      }),
    )
    expect(local.recipe.orderPricing).toBeNull()
    expect(local.recipe.orderPricingError?.code).toBe(
      'ORDER_PRICING_UNAVAILABLE',
    )
  },
)

it('projects local upload state without changing stored statuses or receipt item arrays', async () => {
  const receiptId = 'receipt-count'
  const receiptKey = documentKey(scope, 'receipt', receiptId)
  await store.transaction(['documents'], (tx) => {
    tx.objectStore('documents').put({
      ...original,
      kind: 'receipt',
      id: receiptId,
      key: receiptKey,
      data: { id: receiptId, status: 'unverified', items: [{ id: 'line-1' }] },
    })
    tx.objectStore('documents').put({ ...original, localOnly: true })
  })
  const recipes = await documentFetchDecoded(
    '/recipes',
    context,
    z.looseObject({
      recipes: z.array(
        z.looseObject({
          localUpload: z.boolean(),
        }),
      ),
    }),
  )
  expect(requireTestValue(recipes.recipes[0]).localUpload).toBe(true)
  const receipts = await documentFetchDecoded(
    '/receipts',
    context,
    localReceiptListSchema,
  )
  expect(receipts.receipts[0]).toMatchObject({
    localUpload: false,
    itemCount: 1,
  })
  expect(receipts.receipts[0]).not.toHaveProperty('items')
  expect((await store.getDocument(receiptKey))?.data.items).toEqual([
    { id: 'line-1' },
  ])
  expect((await store.getDocument(key))?.data).not.toHaveProperty('localUpload')
})

it('recipe Save completes offline and persists a pending edit before reconnect', async () => {
  onlineManager.setOnline(false)
  const { result, queryClient } = renderHookWithProviders(() =>
    useUpdateRecipe(context.userId, context.shopId),
  )
  const body = {
    name: 'Saved offline',
    imageUrl: null,
    prepTimeMinutes: 5,
    yieldQuantity: 1,
    yieldUnit: 'portion',
    allergens: [],
    steps: [],
    ingredients: [],
  }
  try {
    act(() => {
      result.current.mutate({ id, body })
    })
    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true)
    })
    expect(result.current.isPaused).toBe(false)
    expect(await store.get('documents', key)).toMatchObject({
      data: { name: 'Saved offline' },
      syncStatus: 'pending-push',
    })
    expect(await store.writes(scope.key)).toMatchObject([
      { path: `/recipes/${id}`, method: 'PATCH', body },
    ])
    expect(api.fetch).not.toHaveBeenCalled()
  } finally {
    queryClient.clear()
    onlineManager.setOnline(true)
  }
})

describe('classified queue recovery', () => {
  it('keeps the success activity visible through a follow-up metadata check', async () => {
    syncActivity.delete(scope.key)
    await documentFetch(`/recipes/${id}`, {
      ...context,
      method: 'PATCH',
      body: { name: 'Synced edit' },
    })
    api.fetch.mockImplementation(
      asyncMock((path: string, options?: { method?: string }) => {
        if (path === '/sync/changes') return changePage([])
        if (options?.method === 'PATCH') return { recipe: { id } }
        return {
          recipe: { id, name: 'Synced edit', costing: { ingredients: [] } },
        }
      }),
    )
    online()
    await syncDocuments(scope, context)
    const success = syncActivity.get(scope.key)
    expect(success?.completedAt).toEqual(expect.any(Number))
    expect(success?.message).toBe('Sync succeeded')

    await syncDocuments(scope, context)
    expect(syncActivity.get(scope.key)).toMatchObject({
      completedAt: requireTestValue(success).completedAt,
      message: 'Sync succeeded',
      running: false,
    })
  })

  it.each([false, true])(
    'refreshes calculated recipe costs after an acknowledged edit (already pushed: %s)',
    async (alreadyPushed) => {
      await documentFetch(`/recipes/${id}`, {
        ...context,
        method: 'PATCH',
        body: {
          ingredients: [
            {
              extractedName: 'Manual butter',
              rawMaterialName: 'Butter',
              quantity: 150,
              rawSrcUnit: 'g',
              inventoryItemId: null,
              generalPriceId: 'manual-price',
            },
          ],
        },
      })
      const [write] = await store.writes(scope.key)
      let pushed = alreadyPushed
      const recipe = {
        id,
        name: 'Original',
        costing: {
          ingredientsCost: 3,
          ingredients: [
            { name: 'Manual butter', baseUnitAmount: '150.000', lineCost: 3 },
          ],
        },
      }
      api.fetch.mockImplementation(
        asyncMock((path: string, options?: { method?: string }) => {
          if (path === '/sync/changes') {
            return changePage(
              pushed
                ? [
                    {
                      kind: 'recipe',
                      id,
                      updatedAt: requireTestValue(write).updatedAt,
                    },
                  ]
                : [],
            )
          }
          if (options?.method === 'PATCH') {
            pushed = true
            return { recipe: { id } }
          }
          return { recipe }
        }),
      )
      online()
      await syncDocuments(scope, {
        ...context,
        method: 'PATCH',
        body: { name: 'Caller edit' },
      })
      expect(await store.get('documents', key)).toMatchObject({
        data: recipe,
        syncStatus: 'synced',
      })
      expect(await store.writes(scope.key)).toHaveLength(0)
      expect(await store.pulls(scope.key)).toHaveLength(0)
    },
  )
  it('retries failed recipe cost refreshes durably without replaying an acknowledged edit', async () => {
    await documentFetch(`/recipes/${id}`, {
      ...context,
      method: 'PATCH',
      body: { name: 'Updated' },
    })
    let failRefresh = true
    api.fetch.mockImplementation(
      asyncMock((path: string, options?: { method?: string }) => {
        if (path === '/sync/changes') return changePage([])
        if (options?.method === 'PATCH') return { recipe: { id } }
        if (failRefresh) throw new ApiError('Refresh unavailable', 503)
        return {
          recipe: { id, name: 'Updated', costing: { ingredientsCost: 3 } },
        }
      }),
    )
    online()
    await expect(syncDocuments(scope, context)).rejects.toThrow(
      'Refresh unavailable',
    )
    expect(await store.writes(scope.key)).toHaveLength(0)
    expect(await store.pulls(scope.key)).toHaveLength(1)
    failRefresh = false
    await syncDocuments(scope, context, { force: true })
    expect(
      api.fetch.mock.calls.filter(([, options]) => options.method === 'PATCH'),
    ).toHaveLength(1)
    expect(await store.get('documents', key)).toMatchObject({
      data: { costing: { ingredientsCost: 3 } },
    })
    expect(await store.pulls(scope.key)).toHaveLength(0)
  })

  it('reports a background processing failure without presenting its technical message as success', async () => {
    online()
    api.fetch.mockImplementation(
      asyncMock((path: string) =>
        path === '/sync/changes'
          ? changePage([{ kind: 'recipe', id, updatedAt: 200 }])
          : {
              recipe: {
                id,
                status: 'failed',
                errorMessage: 'Private processing details',
              },
            },
      ),
    )
    await syncDocuments(scope, context)
    expect(
      (await errorsFor(scope.key)).filter((row) => row.state === 'unresolved'),
    ).toMatchObject([
      {
        entity: 'recipe',
        operation: 'upload',
        phase: 'processing',
        message: 'Scan failed',
        retryable: false,
      },
    ])
    api.fetch.mockImplementation(
      asyncMock((path: string) =>
        path === '/sync/changes'
          ? changePage([{ kind: 'recipe', id, updatedAt: 300 }])
          : { recipe: { id, status: 'unverified' } },
      ),
    )
    await syncDocuments(scope, context)
    expect(
      (await errorsFor(scope.key)).filter((row) => row.state === 'unresolved'),
    ).toEqual([])
  })
  async function queueEdit(
    documentId = id,
    kind: 'recipe' | 'receipt' = 'recipe',
  ) {
    if (documentId !== id)
      await store.transaction(['documents'], (tx) => {
        tx.objectStore('documents').put({
          ...original,
          key: documentKey(scope, kind, documentId),
          id: documentId,
          kind,
          data: { id: documentId },
          updatedAt: 100,
        })
      })
    await documentFetch(`/${kind}s/${documentId}`, {
      ...context,
      method: 'PATCH',
      body: { name: 'Changed' },
    })
  }
  function compareAndPush(fail: (path: string) => Error | undefined) {
    api.fetch.mockImplementation(
      asyncMock((path: string) => {
        if (path === '/sync/changes') return changePage([])
        const error = fail(path)
        if (error) throw error
        return { recipe: { ...original.data, name: 'Changed' } }
      }),
    )
  }
  it('rolls back a denied recipe while allowing an independent receipt and never replays the denied ID', async () => {
    await queueEdit()
    await documentFetch(`/recipes/${id}`, {
      ...context,
      method: 'PATCH',
      body: { name: 'Dependent offline edit' },
    })
    await queueEdit('receipt-two', 'receipt')
    const [denied, dependent] = (await store.writes(scope.key))
      .filter((write) => write.path.endsWith(id))
      .sort((first, second) => first.updatedAt - second.updatedAt)
    assert.ok(dependent)
    assert.ok(denied)
    let denials = 0
    let refreshes = 0
    const verifiedRecipe = { ...original.data, name: 'Latest server recipe' }
    compareAndPush((path) => {
      if (path.includes(id)) {
        denials++
        return new ApiError('private denial', 403)
      }
      return undefined
    })
    const push = requireTestValue(api.fetch.getMockImplementation())
    api.fetch.mockImplementation(
      asyncMock((path: string, options: RequestOptions) => {
        if (path === `/recipes/${id}` && !options.method) {
          refreshes++
          return { recipe: verifiedRecipe, syncVersion: 110 }
        }
        return push(path, options)
      }),
    )
    online()
    await expect(syncDocuments(scope, context)).rejects.toThrow(
      'private denial',
    )
    expect(await store.writes(scope.key)).toEqual([])
    expect(await store.get('documents', key)).toMatchObject({
      data: verifiedRecipe,
      syncStatus: 'synced',
    })
    expect(await store.get('rejected', denied.key)).toMatchObject({
      work: denied,
      reason: 'permission_denied',
    })
    expect(await store.get('rejected', dependent.key)).toMatchObject({
      work: dependent,
      reason: 'depends_on_denied_write',
    })
    expect(
      (await errorsFor(scope.key)).filter((row) => row.state === 'unresolved'),
    ).toMatchObject([
      {
        entity: 'recipe',
        operation: 'edit',
        category: 'permission_denied',
        message: 'Permission denied',
      },
    ])
    await syncDocuments(scope, context)
    await syncDocuments(scope, context, { force: true })
    expect(denials).toBe(1)
    expect(refreshes).toBe(1)
    expect(await store.writes(scope.key)).toEqual([])
    expect(
      (await errorsFor(scope.key)).filter((row) => row.state === 'unresolved'),
    ).toHaveLength(1)
  })
  it('does not transfer a shop queue with a different account or shop context', async () => {
    await queueEdit()
    const [queued] = await store.writes(scope.key)
    online()
    await expect(
      syncDocuments(scope, { ...context, userId: 'other-user' }),
    ).rejects.toMatchObject({ name: 'AbortError' })
    await expect(
      syncDocuments(scope, { ...context, shopId: 'other-shop' }),
    ).rejects.toMatchObject({ name: 'AbortError' })
    expect(api.fetch).not.toHaveBeenCalled()
    expect(await store.writes(scope.key)).toEqual([queued])
  })
  it('pauses authenticated work after 401 until a refreshed session arrives', async () => {
    await queueEdit()
    await queueEdit('receipt-two', 'receipt')
    compareAndPush(() => new ApiError('expired', 401))
    online()
    await expect(syncDocuments(scope, context)).rejects.toThrow('expired')
    const calls = api.fetch.mock.calls.length
    await syncDocuments(scope, context)
    expect(api.fetch).toHaveBeenCalledTimes(calls)
    expect(await store.writes(scope.key)).toHaveLength(2)
    compareAndPush(() => undefined)
    await syncDocuments(scope, context, { sessionId: 'replacement-session' })
    expect(await store.writes(scope.key)).toEqual([])
  })
  it('backs off transient failures without accumulating duplicates', async () => {
    await queueEdit()
    compareAndPush(() => new ApiError('limited', 429, undefined, 90_000))
    online()
    await expect(syncDocuments(scope, context)).rejects.toThrow('limited')
    await syncDocuments(scope, context)
    expect(
      api.fetch.mock.calls.filter(([path]) => path.includes(id)),
    ).toHaveLength(1)
    const [error] = await errorsFor(scope.key)
    assert.ok(error)
    expect(error.attempts).toBe(1)
    expect(requireTestValue(error.nextRetryAt) - error.lastOccurrence).toBe(
      90_000,
    )
    const clock = vi
      .spyOn(Date, 'now')
      .mockReturnValue(requireTestValue(error.nextRetryAt) + 1)
    await expect(syncDocuments(scope, context)).rejects.toThrow('limited')
    clock.mockRestore()
    expect(await errorsFor(scope.key)).toHaveLength(1)
    expect(requireTestValue((await errorsFor(scope.key))[0]).attempts).toBe(2)
  })
  it('does not resolve a newer failed mutation when acknowledging an older revision', async () => {
    await queueEdit()
    await queueEdit()
    const [older, newer] = (await store.writes(scope.key)).sort(
      (a, b) => a.updatedAt - b.updatedAt,
    )
    assert.ok(older)
    assert.ok(newer)
    await recordError(
      new ApiError('newer denied', 403),
      writeContext(scope, newer),
    )
    compareAndPush(() => undefined)
    online()
    await syncDocuments(scope, context)
    expect(await store.writes(scope.key)).toEqual([])
    expect(await store.get('rejected', newer.id)).toMatchObject({
      work: newer,
      reason: 'permission_denied',
    })
    expect(
      requireTestValue(
        (await errorsFor(scope.key)).filter(
          (row) => row.state === 'unresolved',
        )[0],
      ).operationId,
    ).toBe(newer.id)
    expect(
      (await store.writes(scope.key)).some((row) => row.id === older.id),
    ).toBe(false)
  })
  it('keeps cancellation, version negotiation and pull tombstones out of user errors', async () => {
    await queueEdit()
    api.fetch.mockImplementation(
      asyncMock((path: string, options?: { method?: string }) =>
        path === '/sync/changes'
          ? changePage([])
          : options?.method === 'PATCH'
            ? { syncConflict: true }
            : { recipe: original.data },
      ),
    )
    online()
    await syncDocuments(scope, context)
    expect(await errorsFor(scope.key)).toEqual([])
    api.fetch.mockRejectedValue(new DOMException('cancel', 'AbortError'))
    await syncDocuments(scope, context)
    expect(await errorsFor(scope.key)).toEqual([])
  })
})

describe('local-first persistence and synchronization', () => {
  it('renders stored data while the network never resolves, and isolates users and shops', async () => {
    online()
    let release!: (value: unknown) => void
    api.fetch.mockReturnValue(
      new Promise((resolve) => {
        release = resolve
      }),
    )
    expect(await documentFetch(`/recipes/${id}`, context)).toEqual({
      recipe: original.data,
    })
    expect(await store.documents(scopeFor(userId, 'another-shop').key)).toEqual(
      [],
    )
    const another = 'another-user'
    expect(
      await store.documents(scopeFor(another, context.shopId).key),
    ).toEqual([])
    release(changePage([]))
    await syncDocuments(scope, context)
  })

  it('atomically persists offline edits and queue entries across another database connection', async () => {
    await documentFetch(`/recipes/${id}`, {
      ...context,
      method: 'PATCH',
      body: { name: 'Offline' },
    })
    expect((await store.getDocument(key))?.data.name).toBe('Offline')
    expect(await store.writes(scope.key)).toHaveLength(1)
    expect(api.fetch).not.toHaveBeenCalled()
    const { name } = await store.database()
    const db = await store.result(indexedDB.open(name))
    const persisted = await store.result(
      db.transaction('writes').objectStore('writes').getAll(),
    )
    expect(persisted).toEqual([
      expect.objectContaining({ operation: 'edit', baseVersion: 100 }),
    ])
    db.close()
  })

  it('shows ingredient edits offline and marks their prices incomplete until recalculation', async () => {
    await store.transaction(['documents'], (tx) => {
      tx.objectStore('documents').put({
        ...original,
        data: {
          ...original.data,
          costing: {
            ingredients: [
              {
                retrievedName: 'Flour',
                extractedName: 'Flour',
                quantity: 1,
                rawSrcUnit: 'g',
              },
            ],
            unitCost: 2,
            retailPrice: 3,
          },
        },
      })
    })
    await documentFetch(`/recipes/${id}`, {
      ...context,
      method: 'PATCH',
      body: {
        ingredients: [
          {
            extractedName: 'Flour',
            rawMaterialName: 'Flour',
            quantity: 2,
            rawSrcUnit: 'g',
            inventoryItemId: null,
            generalPriceId: null,
          },
        ],
      },
    })
    const data = (await store.getDocument(key))?.data
    expect(data?.costing).toMatchObject({
      ingredients: [{ quantity: 2 }],
      unitCost: null,
      retailPrice: null,
      costComplete: false,
    })
  })

  it('leaves retired scan work in the old cache while replaying current scans and a delivery mutation', async () => {
    const orderId = 'manual-order'
    const orderKey = documentKey(scope, 'order', orderId)
    const order = {
      id: orderId,
      customerName: 'Manual order',
      status: 'processing',
    }
    const retiredScan = {
      key: 'retired-scan',
      id: 'retired-scan',
      scope: scope.key,
      documentKey: orderKey,
      orderId,
      kind: 'order',
      filenames: ['retired.jpg'],
      createdAt: 50,
    }
    const oldCacheRequest = indexedDB.open('neuton-documents-v1')
    oldCacheRequest.onupgradeneeded = () => {
      oldCacheRequest.result.createObjectStore('scans', { keyPath: 'key' })
    }
    const oldCache = await store.result(oldCacheRequest)
    await store.result(
      oldCache
        .transaction('scans', 'readwrite')
        .objectStore('scans')
        .put(retiredScan),
    )
    oldCache.close()
    await store.transaction(['documents'], (tx) => {
      tx.objectStore('documents').put({
        ...original,
        key: orderKey,
        kind: 'order',
        id: orderId,
        data: order,
        serverData: order,
      } satisfies LocalDocument)
    })
    await documentFetch(`/orders/${orderId}/verify`, {
      ...context,
      method: 'POST',
    })
    const photo = new File(['scan'], 'current.jpg', { type: 'image/jpeg' })
    await saveScan([photo], 'recipe', context)
    await saveScan([photo], 'receipt', context)
    const activeScans = await store.scans(scope.key)
    expect(activeScans.map((scan) => scan.kind).sort()).toEqual([
      'receipt',
      'recipe',
    ])
    const completed: string[] = []
    api.fetch.mockImplementation(
      asyncMock((path: string, options: RequestOptions) => {
        if (path === '/uploads/complete') {
          const { uploadId } = completeBody.parse(options.body)
          expect(activeScans.map((scan) => scan.id)).toContain(uploadId)
          completed.push(uploadId)
          return { queued: true }
        }
        if (path === '/sync/changes') return changePage([])
        if (path === `/orders/${orderId}/verify`) {
          expect(options.method).toBe('POST')
          expect(options.sync).toMatchObject({ baseVersion: 100 })
          return { order: { ...order, status: 'delivered' } }
        }
        throw new Error(path)
      }),
    )
    online()
    await syncDocuments(scope, context)
    expect(completed.sort()).toEqual(activeScans.map((scan) => scan.id).sort())
    expect(await store.scans(scope.key)).toEqual([])
    const reopened = await store.result(indexedDB.open('neuton-documents-v1'))
    expect(
      await store.result(
        reopened.transaction('scans').objectStore('scans').get(retiredScan.key),
      ),
    ).toEqual(retiredScan)
    reopened.close()
    expect(await store.writes(scope.key)).toEqual([])
    expect(await store.get('documents', orderKey)).toMatchObject({
      data: { status: 'delivered' },
    })
    api.fetch.mockClear()
    await syncDocuments(scope, context)
    expect(api.fetch.mock.calls.map(([path]) => path)).toEqual([
      '/sync/changes',
    ])
  })

  it('stores binary scans separately and retains both blobs and queue on failure', async () => {
    await saveScan(
      [new File(['scan bytes'], 'scan.jpg', { type: 'image/jpeg' })],
      'receipt',
      context,
    )
    const [scan] = await store.scans(scope.key)
    assert.ok(scan)
    expect(scan.filenames).toEqual(['scan.jpg'])
    expect(await store.get('blobs', scan.key)).toBeDefined()
    expect(
      (await store.documents(scope.key)).find((row) => row.id === scan.id)
        ?.data,
    ).not.toHaveProperty('files')
    online()
    api.fetch.mockRejectedValue(new ApiError('offline', 0))
    await expect(syncDocuments(scope, context)).rejects.toThrow('offline')
    expect(await store.scans(scope.key)).toHaveLength(1)
    expect(await store.get('blobs', scan.key)).toBeDefined()
  })

  it.each(['receipt', 'recipe'] as const)(
    'queues and replays five %s inputs in order using the cached policy',
    async (kind) => {
      await cacheUploadPolicy([scope], {
        maxFiles: 5,
        maxFileBytes: 10 * 1024 * 1024,
      })
      const filenames = [
        'one.jpg',
        'two.jpg',
        'three.jpg',
        'four.jpg',
        'five.jpg',
      ]
      const files = filenames.map(
        (name) => new File(['scan'], name, { type: 'image/jpeg' }),
      )
      await saveScan(files, kind, context)
      const [scan] = await store.scans(scope.key)
      assert.ok(scan)
      expect(scan.filenames).toEqual(filenames)
      online()
      api.fetch.mockImplementation(
        asyncMock((path: string) => {
          if (path === '/uploads/complete') return { queued: false }
          if (path === '/uploads/presign') throw new ApiError('offline', 0)
          if (path === '/sync/changes') return changePage([])
          throw new Error(`Unexpected request: ${path}`)
        }),
      )
      await expect(syncDocuments(scope, context)).rejects.toThrow(
        'Upload failed',
      )
      const presign = api.fetch.mock.calls.find(
        ([path]) => path === '/uploads/presign',
      )
      expect(
        presignBody
          .parse(presign?.[1].body)
          .sources.map(({ originalFilename }) => originalFilename),
      ).toEqual(filenames)
      expect(await store.scans(scope.key)).toHaveLength(1)
    },
  )

  it.each(['/uploads/complete', '/uploads/presign'])(
    'removes a denied scan placeholder and never retries %s',
    async (deniedPath) => {
      await saveScan(
        [new File(['scan'], 'recipe.jpg', { type: 'image/jpeg' })],
        'recipe',
        context,
      )
      const [scan] = await store.scans(scope.key)
      assert.ok(scan)
      api.fetch.mockImplementation(
        asyncMock((path: string) => {
          if (path === deniedPath)
            throw new ApiError('Forbidden', 403, 'FORBIDDEN')
          if (path === '/uploads/complete')
            throw new ApiError('No upload yet', 404)
          return changePage([])
        }),
      )
      online()
      await expect(syncDocuments(scope, context)).rejects.toThrow()
      expect(await store.scans(scope.key)).toEqual([])
      expect(await store.get('documents', scan.documentKey)).toBeUndefined()
      expect(await store.get('blobs', scan.key)).toBeDefined()
      expect(await store.get('rejected', scan.key)).toMatchObject({
        work: scan,
        reason: 'permission_denied',
      })
      await syncDocuments(scope, context, { force: true })
      expect(
        api.fetch.mock.calls.filter(([path]) => path === deniedPath),
      ).toHaveLength(1)
      expect(await errorsFor(scope.key)).toMatchObject([
        { category: 'permission_denied', retryable: false },
      ])
    },
  )

  it.each(['/uploads/complete', '/uploads/presign'])(
    'keeps a quota-blocked draft and retries %s only on request',
    async (blockedPath) => {
      await saveScan(
        [new File(['scan'], 'receipt.jpg', { type: 'image/jpeg' })],
        'receipt',
        context,
      )
      const [scan] = await store.scans(scope.key)
      assert.ok(scan)
      let capacityAvailable = false
      api.fetch.mockImplementation(
        asyncMock((path: string) => {
          if (path === blockedPath && !capacityAvailable)
            throw new ApiError(
              'Monthly receipt limit reached',
              409,
              'QUOTA_EXCEEDED',
              undefined,
              undefined,
              {
                resource: 'receipts',
                limit: 25,
                resetsAt: '2027-01-01T00:00:00.000Z',
              },
            )
          if (path === '/uploads/complete') {
            if (capacityAvailable) return { queued: true }
            throw new ApiError('No upload yet', 404)
          }
          return changePage([])
        }),
      )
      online()
      await expect(syncDocuments(scope, context)).rejects.toThrow()
      expect(await store.get('scans', scan.key)).toBeDefined()
      expect(await store.get('blobs', scan.key)).toBeDefined()
      expect(await store.get('documents', scan.documentKey)).toMatchObject({
        localOnly: true,
      })
      expect(await errorsFor(scope.key)).toMatchObject([
        { category: 'quota_exceeded', retryable: false, nextRetryAt: null },
      ])
      await syncDocuments(scope, context)
      await syncDocuments(scope, context, { force: true })
      expect(
        api.fetch.mock.calls.filter(([path]) => path === blockedPath),
      ).toHaveLength(1)
      capacityAvailable = true
      await syncDocuments(scope, context, { retryQuotaOperationId: scan.id })
      expect(await store.scans(scope.key)).toEqual([])
    },
  )

  it('does not acknowledge or overwrite an edit made while an older push is in flight', async () => {
    await documentFetch(`/recipes/${id}`, {
      ...context,
      method: 'PATCH',
      body: { name: 'First' },
    })
    let release!: () => void
    let started!: () => void
    const pushing = new Promise<void>((resolve) => {
      started = resolve
    })
    const hold = new Promise<void>((resolve) => {
      release = resolve
    })
    api.fetch.mockImplementation(async (path: string) => {
      if (path === '/sync/changes') {
        return changePage([])
      }
      started()
      await hold
      return { recipe: original.data }
    })
    online()
    const sync = syncDocuments(scope, context)
    await pushing
    await documentFetch(`/recipes/${id}`, {
      ...context,
      method: 'PATCH',
      body: { name: 'Newer edit' },
    })
    release()
    await sync
    expect((await store.getDocument(key))?.data.name).toBe('Newer edit')
    expect((await store.getDocument(key))?.syncStatus).toBe('pending-push')
    expect(await store.writes(scope.key)).toHaveLength(1)
  })

  it('preserves competing edits and pending work, including remote deletions', async () => {
    await documentFetch(`/recipes/${id}`, {
      ...context,
      method: 'PATCH',
      body: { name: 'Local edit' },
    })
    const version = Date.now() + 10000
    online()
    api.fetch.mockImplementation(
      asyncMock((path: string, options?: { method?: string }) =>
        path === '/sync/changes'
          ? changePage([{ kind: 'recipe', id, updatedAt: version }])
          : options?.method === 'PATCH'
            ? { syncConflict: true }
            : { recipe: { id, name: 'From device two' } },
      ),
    )
    await syncDocuments(scope, context)
    expect((await store.getDocument(key))?.data.name).toBe('Local edit')
    expect(await store.writes(scope.key)).toHaveLength(1)
    expect((await store.getDocument(key))?.conflicts).toContain('name')
    api.fetch.mockResolvedValue(
      changePage([
        { kind: 'recipe', id, updatedAt: version + 1, deleted: true },
      ]),
    )
    await syncDocuments(scope, context)
    expect((await store.getDocument(key))?.remoteDeleted).toBe(true)
    expect(await store.writes(scope.key)).toHaveLength(1)
  })

  it('does not transfer full documents for equal versions', async () => {
    online()
    api.fetch.mockResolvedValue(changePage([]))
    await syncDocuments(scope, context)
    expect(
      api.fetch.mock.calls.every(([path]) => path === '/sync/changes'),
    ).toBe(true)
  })

  it('replays the same mutation identity before acknowledging an equal queued revision', async () => {
    await documentFetch(`/recipes/${id}`, {
      ...context,
      method: 'PATCH',
      body: { name: 'Already on server' },
    })
    const [queued] = await store.writes(scope.key)
    assert.ok(queued)
    online()
    api.fetch.mockImplementation(
      asyncMock((path: string) =>
        path === '/sync/changes'
          ? changePage([])
          : { recipe: { ...original.data, name: 'Already on server' } },
      ),
    )
    await syncDocuments(scope, context)
    const replay = api.fetch.mock.calls.find(
      ([, options]) => options.method === 'PATCH',
    )
    expect(replay?.[1].sync?.id).toBe(queued.id)
    expect(
      api.fetch.mock.calls.some(([path]) => path === `/recipes/${id}`),
    ).toBe(true)
    expect(await store.writes(scope.key)).toEqual([])
    expect((await store.getDocument(key))?.syncStatus).toBe('synced')
  })

  it('retries a worker-completed recipe from the pull queue when the download backoff expires', async () => {
    online()
    const recipePath = `/recipes/${id}`
    let failed = false
    api.fetch.mockImplementation(
      asyncMock((path: string, options: RequestOptions) => {
        if (path === '/sync/changes') {
          return changePage([{ kind: 'recipe', id, updatedAt: 200 }])
        }
        expect(path).toBe(recipePath)
        expect(options.syncSnapshot).toBe(true)
        if (!failed) {
          failed = true
          throw new ApiError(
            'Recipe snapshot failed',
            500,
            'INTERNAL_ERROR',
            90_000,
          )
        }
        return {
          recipe: {
            ...originalData,
            name: 'Extracted recipe',
            status: 'unverified',
          },
          syncVersion: 200,
        }
      }),
    )
    await expect(syncDocuments(scope, context)).rejects.toThrow(
      'Recipe snapshot failed',
    )
    expect(await store.pulls(scope.key)).toMatchObject([
      { key, updatedAt: 200 },
    ])
    expect(await store.get('documents', key)).toMatchObject({
      data: originalData,
      syncStatus: 'pending-pull',
    })
    const [failure] = await errorsFor(scope.key)
    assert.ok(failure)
    expect(failure.nextRetryAt).toBeGreaterThan(Date.now())
    const clock = vi
      .spyOn(Date, 'now')
      .mockReturnValue(requireTestValue(failure.nextRetryAt) - 1)
    try {
      await syncDocuments(scope, context)
      expect(
        api.fetch.mock.calls.filter(([path]) => path === recipePath),
      ).toHaveLength(1)
      clock.mockReturnValue(requireTestValue(failure.nextRetryAt))
      await syncDocuments(scope, context)
    } finally {
      clock.mockRestore()
    }
    expect(
      api.fetch.mock.calls.filter(([path]) => path === recipePath),
    ).toHaveLength(2)
    expect(await store.pulls(scope.key)).toEqual([])
    expect(await store.get('settings', scope.key)).toMatchObject({
      checkpoint: { cursor: '42', accessKey },
    })
    expect(await store.get('documents', key)).toMatchObject({
      data: { name: 'Extracted recipe', status: 'unverified' },
      serverVersion: 200,
      syncStatus: 'synced',
    })
    expect(
      (await errorsFor(scope.key)).filter((row) => row.state === 'unresolved'),
    ).toEqual([])
  })

  it('drops one shop partition and leaves the other shop in place', async () => {
    const other = scopeFor(userId, 'shop-two')
    const otherDocument = {
      ...original,
      key: documentKey(other, 'recipe', id),
      scope: other.key,
    }
    await store.transaction(['documents', 'writes'], (tx) => {
      tx.objectStore('documents').put(otherDocument)
      tx.objectStore('writes').put({
        key: `${scope.key}:write`,
        scope: scope.key,
        id: 'pending',
      })
    })
    await store.dropShopPartition(userId, context.shopId)
    expect(await store.documents(scope.key)).toEqual([])
    expect(await store.writes(scope.key)).toEqual([])
    expect(await store.documents(other.key)).toEqual([otherDocument])
    await store.dropUnlistedShopPartitions(userId, [context.shopId])
    expect(await store.documents(other.key)).toEqual([])
  })

  it('clears synced records at logout but retains private pending work', async () => {
    await saveScan(
      [new File(['scan'], 'scan.jpg', { type: 'image/jpeg' })],
      'receipt',
      context,
    )
    await store.logoutCleanup(scope.userId)
    expect(await store.get('documents', key)).toBeUndefined()
    expect(await store.scans(scope.key)).toHaveLength(1)
    expect(await store.documents(scope.key)).toHaveLength(1)
  })

  it('rolls back a local edit if the durable queue cannot be stored because of quota', async () => {
    const originalPut = prototypeMethod(IDBObjectStore.prototype, 'put')
    const mock = vi
      .spyOn(IDBObjectStore.prototype, 'put')
      .mockImplementation(function (
        this: IDBObjectStore,
        value: unknown,
        key?: IDBValidKey,
      ) {
        if (this.name === 'writes')
          throw new DOMException('No space', 'QuotaExceededError')
        return originalPut.call(this, value, key)
      })
    await expect(
      documentFetch(`/recipes/${id}`, {
        ...context,
        method: 'PATCH',
        body: { name: 'Unsaved' },
      }),
    ).rejects.toThrow('Storage full')
    mock.mockRestore()
    expect((await store.getDocument(key))?.data.name).toBe('Original')
    expect(await store.writes(scope.key)).toEqual([])
  })

  it('retries a lost scan completion response with the same identity and no duplicate upload', async () => {
    await saveScan(
      [new File(['scan'], 'scan.jpg', { type: 'image/jpeg' })],
      'receipt',
      context,
    )
    const [scan] = await store.scans(scope.key)
    assert.ok(scan)
    let completionCalls = 0
    api.fetch.mockImplementation(
      asyncMock((path: string) => {
        if (path === '/uploads/complete') {
          completionCalls++
          if (completionCalls === 1) throw new ApiError('Not created yet', 404)
          if (completionCalls === 2) throw new ApiError('Response lost', 0)
          return {
            queued: true,
            uploadId: scan.id,
            receiptId: id,
            recipeId: null,
          }
        }
        if (path === '/uploads/presign')
          return {
            uploadId: scan.id,
            receiptId: id,
            recipeId: null,
            method: 'PUT',
            expiresIn: 3600,
            sources: [
              {
                sourceId: 'source',
                uploadUrl: 'https://storage.test/scan',
                contentType: 'image/jpeg',
                storagePath: 'scan',
                originalFilename: 'scan.jpg',
                byteSize: 4,
              },
            ],
          }
        return changePage([])
      }),
    )
    const upload = vi.fn().mockResolvedValue(new Response('', { status: 200 }))
    vi.stubGlobal('fetch', upload)
    online()
    await expect(syncDocuments(scope, context)).rejects.toThrow('Upload failed')
    expect(await store.scans(scope.key)).toHaveLength(1)
    await syncDocuments(scope, context, { force: true })
    expect(upload).toHaveBeenCalledTimes(1)
    expect(
      presignBody.parse(
        api.fetch.mock.calls.find(([path]) => path === '/uploads/presign')?.[1]
          .body,
      ).clientRequestId,
    ).toBe(scan.id)
    expect(await store.scans(scope.key)).toEqual([])
    expect(await store.get('blobs', scan.key)).toBeUndefined()
  })
})

describe('upload document continuity', () => {
  async function queueScan(kind: 'receipt' | 'recipe') {
    await saveScan(
      [new File(['scan'], 'scan.jpg', { type: 'image/jpeg' })],
      kind,
      context,
    )
    const [scan] = await store.scans(scope.key)
    return requireTestValue(scan)
  }

  it.each([false, true])(
    'drains scans saved during a sync without a new sync event (active run fails: %s)',
    async (fails) => {
      let startCheck!: () => void
      let releaseCheck!: () => void
      const checking = new Promise<void>((resolve) => {
        startCheck = resolve
      })
      const holdCheck = new Promise<void>((resolve) => {
        releaseCheck = resolve
      })
      let checks = 0
      const completedIds: string[] = []
      api.fetch.mockImplementation(async (path: string, options) => {
        if (path === '/sync/changes') {
          checks++
          if (checks === 1) {
            startCheck()
            await holdCheck
            if (fails) throw new ApiError('Sync unavailable', 503)
          }
          return changePage([])
        }
        if (path === '/uploads/complete') {
          completedIds.push(completeBody.parse(options.body).uploadId)
          return { queued: true }
        }
        throw new Error(`Unexpected request: ${path}`)
      })
      online()
      const activeSync = syncDocuments(scope, context)
      const settled = fails
        ? expect(activeSync).rejects.toThrow('Sync unavailable')
        : expect(activeSync).resolves.toBeUndefined()
      await checking
      let pendingIds: string[]
      try {
        await queueScan('receipt')
        await queueScan('recipe')
        pendingIds = (await store.scans(scope.key)).map((scan) => scan.id)
        expect(pendingIds).toHaveLength(2)
        expect(completedIds).toEqual([])
      } finally {
        releaseCheck()
        await settled
      }
      await waitFor(async () => {
        expect(completedIds).toEqual(pendingIds)
        expect(await store.scans(scope.key)).toEqual([])
        if (!fails) expect(checks).toBe(2)
      })
    },
  )

  it.each(['receipt', 'recipe'] as const)(
    'keeps the local %s card until extracted server data replaces it in place',
    async (kind) => {
      const scan = await queueScan(kind)
      const collection = kind === 'receipt' ? 'receipts' : 'recipes'
      let seenDuringCheck = false
      api.fetch.mockImplementation(async (path: string) => {
        if (path === '/uploads/complete') return { queued: true }
        if (path === '/sync/changes') {
          const during = await store.getDocument(scan.documentKey)
          expect(during?.deleted).toBe(false)
          expect(during?.id).toBe(scan.id)
          expect(during?.data.name).toBe('scan.jpg')
          seenDuringCheck = true
          return changePage([{ kind, id: scan.id, updatedAt: 50 }])
        }
        if (path === `/${collection}/${scan.id}`) {
          return {
            [kind]: {
              id: scan.id,
              name: 'Extracted',
              status: 'unverified',
              items: [{ name: 'Milk' }],
            },
          }
        }
        throw new Error(path)
      })
      online()
      await syncDocuments(scope, context)
      const saved = await store.getDocument(scan.documentKey)
      expect(seenDuringCheck).toBe(true)
      expect(saved).toMatchObject({
        id: scan.id,
        kind,
        deleted: false,
        data: { id: scan.id, name: 'Extracted', status: 'unverified' },
      })
      expect(saved?.localOnly).toBeUndefined()
      expect(
        (await store.documents(scope.key)).filter((row) => row.id === scan.id),
      ).toHaveLength(1)
      expect(await store.scans(scope.key)).toEqual([])
      expect(await store.get('blobs', scan.key)).toBeUndefined()
    },
  )

  it('updates pending processing on the same card and preserves local fields the server omits', async () => {
    const scan = await queueScan('receipt')
    api.fetch.mockImplementation(
      asyncMock((path: string) => {
        if (path === '/uploads/complete') return { queued: true }
        if (path === '/sync/changes')
          return changePage([{ kind: 'receipt', id: scan.id, updatedAt: 50 }])
        return {
          receipt: {
            id: scan.id,
            status: 'processing',
            progressMessage: 'Reading',
          },
        }
      }),
    )
    online()
    await syncDocuments(scope, context)
    expect(await store.getDocument(scan.documentKey)).toMatchObject({
      id: scan.id,
      deleted: false,
      data: {
        name: 'scan.jpg',
        status: 'processing',
        progressMessage: 'Reading',
      },
    })
  })

  it('keeps a failed extraction on the same card', async () => {
    const scan = await queueScan('recipe')
    api.fetch.mockImplementation(
      asyncMock((path: string) => {
        if (path === '/uploads/complete') return { queued: true }
        if (path === '/sync/changes')
          return changePage([{ kind: 'recipe', id: scan.id, updatedAt: 50 }])
        return {
          recipe: {
            id: scan.id,
            name: 'Unreadable',
            status: 'failed',
            errorMessage: 'Try again',
          },
        }
      }),
    )
    online()
    await syncDocuments(scope, context)
    const saved = await store.getDocument(scan.documentKey)
    expect(saved?.deleted).toBe(false)
    expect(saved?.data).toMatchObject({
      name: 'Unreadable',
      status: 'failed',
      errorMessage: 'Try again',
    })
  })

  it('retains the placeholder when replacement is delayed, then replaces it without a duplicate', async () => {
    const scan = await queueScan('receipt')
    let ready = false
    api.fetch.mockImplementation(
      asyncMock((path: string) => {
        if (path === '/uploads/complete') return { queued: true }
        if (path === '/sync/changes')
          return changePage(
            ready ? [{ kind: 'receipt', id: scan.id, updatedAt: 50 }] : [],
          )
        return {
          receipt: {
            id: scan.id,
            name: 'Extracted later',
            status: 'unverified',
          },
        }
      }),
    )
    online()
    await syncDocuments(scope, context)
    expect(await store.getDocument(scan.documentKey)).toMatchObject({
      localOnly: true,
      deleted: false,
      data: { name: 'scan.jpg', status: 'pending' },
    })
    expect(await store.scans(scope.key)).toEqual([])
    expect(await store.get('blobs', scan.key)).toBeUndefined()
    ready = true
    await syncDocuments(scope, context)
    expect(await store.getDocument(scan.documentKey)).toMatchObject({
      id: scan.id,
      data: { name: 'Extracted later' },
    })
    expect(
      (await store.documents(scope.key)).filter((row) => row.id === scan.id),
    ).toHaveLength(1)
  })

  it('keeps the last saved card when the metadata check fails', async () => {
    const scan = await queueScan('receipt')
    api.fetch.mockImplementation(
      asyncMock((path: string) => {
        if (path === '/uploads/complete') return { queued: true }
        throw new ApiError('metadata failed', 0)
      }),
    )
    online()
    await expect(syncDocuments(scope, context)).rejects.toThrow(
      'metadata failed',
    )
    expect(await store.getDocument(scan.documentKey)).toMatchObject({
      deleted: false,
      data: { name: 'scan.jpg' },
    })
    expect(await store.scans(scope.key)).toEqual([])
  })

  it('keeps the last saved card when the server document download fails', async () => {
    const scan = await queueScan('recipe')
    api.fetch.mockImplementation(
      asyncMock((path: string) => {
        if (path === '/uploads/complete') return { queued: true }
        if (path === '/sync/changes')
          return changePage([
            { kind: 'recipe', id: scan.id, updatedAt: Date.now() + 1000 },
          ])
        throw new ApiError('Connection dropped during pull', 0)
      }),
    )
    online()
    await expect(syncDocuments(scope, context)).rejects.toThrow(
      'Connection dropped during pull',
    )
    expect(await store.getDocument(scan.documentKey)).toMatchObject({
      deleted: false,
      data: { name: 'scan.jpg' },
    })
    expect(await store.pulls(scope.key)).toHaveLength(1)
  })

  it('keeps the last saved card when replacing it in IndexedDB fails', async () => {
    const scan = await queueScan('recipe')
    api.fetch.mockImplementation(
      asyncMock((path: string) => {
        if (path === '/uploads/complete') return { queued: true }
        if (path === '/sync/changes')
          return changePage([
            { kind: 'recipe', id: scan.id, updatedAt: Date.now() + 1000 },
          ])
        return {
          recipe: { id: scan.id, name: 'Saved', status: 'unverified' },
        }
      }),
    )
    const originalPut = prototypeMethod(IDBObjectStore.prototype, 'put')
    const mock = vi
      .spyOn(IDBObjectStore.prototype, 'put')
      .mockImplementation(function (
        this: IDBObjectStore,
        value: unknown,
        key?: IDBValidKey,
      ) {
        if (this.name === 'documents' && isUnverifiedDocument(value))
          throw new DOMException('No space', 'QuotaExceededError')
        return originalPut.call(this, value, key)
      })
    online()
    await expect(syncDocuments(scope, context)).rejects.toThrow('No space')
    mock.mockRestore()
    expect(await store.getDocument(scan.documentKey)).toMatchObject({
      deleted: false,
      localOnly: true,
      data: { name: 'scan.jpg', status: 'pending' },
    })
  })

  it('keeps the placeholder across an offline transition and a reload from IndexedDB', async () => {
    const scan = await queueScan('receipt')
    await syncDocuments(scope, context)
    expect(await store.getDocument(scan.documentKey)).toMatchObject({
      data: { name: 'scan.jpg' },
      deleted: false,
    })
    expect(await store.getDocument(scan.documentKey)).toMatchObject({
      id: scan.id,
    })
    const details = await documentFetchDecoded(
      `/receipts/${scan.id}`,
      context,
      z.object({ receipt: receiptDetailSchema }),
    )
    expect(details.receipt).toMatchObject({
      id: scan.id,
      shopId: context.shopId,
      merchantName: null,
      status: 'pending',
      items: [],
    })
  })

  it('does not report placeholders as owned documents, so a missing server row is not a deletion', async () => {
    const scan = await queueScan('receipt')
    api.fetch.mockImplementation(
      asyncMock((path: string, options: RequestOptions) => {
        if (path === '/uploads/complete') return { queued: true }
        if (path === '/sync/changes') {
          expect(options.body).not.toHaveProperty('documents')
          return changePage([])
        }
        throw new Error(path)
      }),
    )
    online()
    await syncDocuments(scope, context)
    expect((await store.getDocument(scan.documentKey))?.deleted).toBe(false)
  })

  it('preserves a downloaded document when an older server snapshot arrives', async () => {
    await store.transaction(['documents'], (tx) => {
      tx.objectStore('documents').put({
        ...original,
        updatedAt: 500,
        serverVersion: 500,
        serverData: { ...original.data, name: 'Latest snapshot' },
        data: { ...original.data, name: 'Latest snapshot' },
      })
    })
    online()
    api.fetch.mockImplementation(
      asyncMock((path: string) =>
        path === '/sync/changes'
          ? changePage([{ kind: 'recipe', id, updatedAt: 200 }])
          : { recipe: { id, name: 'Stale server' } },
      ),
    )
    await syncDocuments(scope, context)
    expect((await store.getDocument(key))?.data.name).toBe('Latest snapshot')
  })

  it('does not let another account sync remove this shop card', async () => {
    const scan = await queueScan('receipt')
    const otherToken = 'user-two'
    online()
    api.fetch.mockResolvedValue(
      changePage([
        { kind: 'receipt', id: scan.id, updatedAt: 50, deleted: true },
      ]),
    )
    await syncDocuments(scopeFor(otherToken, 'shop-two'), {
      userId: otherToken,
      shopId: 'shop-two',
    })
    expect(await store.getDocument(scan.documentKey)).toMatchObject({
      deleted: false,
      data: { name: 'scan.jpg' },
    })
  })

  it('initializes the cache schema, coordinates changes across two tabs, and closes on version upgrades', async () => {
    const db = await store.database()
    expect(db.name).toBe('neuton-documents-v3')
    expect(db.version).toBe(1)
    const expectedStores = [
      'blobs',
      'documents',
      'pulls',
      'rejected',
      'scans',
      'settings',
      'syncErrors',
      'writes',
    ]
    expect([...db.objectStoreNames].sort()).toEqual(expectedStores)
    const tx = db.transaction(expectedStores, 'readonly')
    for (const storeName of expectedStores) {
      expect([...tx.objectStore(storeName).indexNames]).toContain('scope')
    }

    const secondTab = new BroadcastChannel(db.name)
    try {
      const receivedInSecondTab = new Promise<unknown>((resolve) => {
        secondTab.addEventListener(
          'message',
          (event) => {
            resolve(event.data)
          },
          {
            once: true,
          },
        )
      })
      store.changed()
      await expect(receivedInSecondTab).resolves.toBe('change')

      let notifiedFirstTab = 0
      const unsubscribe = store.subscribe(() => {
        notifiedFirstTab++
      })
      try {
        secondTab.postMessage('change')
        await waitFor(() => {
          expect(notifiedFirstTab).toBe(1)
        })
      } finally {
        unsubscribe()
      }
    } finally {
      secondTab.close()
    }

    const upgraded = await store.result(indexedDB.open(db.name, 2))
    expect(upgraded.version).toBe(2)
    upgraded.close()
    await store.result(indexedDB.deleteDatabase(db.name))
    expect((await store.database()).version).toBe(1)
  })
})
