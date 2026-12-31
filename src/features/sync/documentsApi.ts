import { z } from 'zod'
import { receiptDetailSchema } from '@/features/receipts/responseSchemas'
import type { ReceiptDetail } from '@/features/receipts/types'
import { readCapturePolicy } from '@/features/shops/uploadPolicy'
import type { MediaKind } from '@/features/uploads/types'
import { validateUploadFiles } from '@/features/uploads/uploadSources'
import {
  ApiError,
  apiFetch,
  type RequestOptions,
  requestScopeSignal,
} from '@/lib/api'
import { recordMutationOutcome, reportSyncEvent } from '@/lib/telemetry'
import { reportSyncFailure } from './diagnostics'
import { syncDocuments } from './engine'
import {
  type ErrorContext,
  errorsFor,
  recordError,
  supersedeLocalErrors,
} from './errors'
import { optimisticRecipe } from './optimisticRecipe'
import * as store from './store'
import {
  type DocumentData,
  documentKey,
  type Kind,
  type LocalDocument,
  type PendingScan,
  type PendingWrite,
  scopeFor,
} from './types'

const receiptDetailResponseSchema = z.looseObject({
  receipt: receiptDetailSchema,
})

const kinds: Partial<Record<string, Kind>> = {
  receipts: 'receipt',
  recipes: 'recipe',
  orders: 'order',
}

function hasReceiptDetails(
  data: DocumentData | ReceiptDetail | undefined,
): boolean {
  return Array.isArray(data?.items) && Array.isArray(data.sources)
}

export async function documentFetch(
  path: string,
  context: RequestOptions,
): Promise<unknown> {
  const url = new URL(path, 'https://local')
  const [collection = '', id, action] = url.pathname.slice(1).split('/')
  const kind = kinds[collection]
  if (!kind) {
    return apiFetch(path, context)
  }
  const method = context.method ?? 'GET'
  const operation = documentOperation(kind, method, id, action)
  if (method !== 'GET' && !operation) return apiFetch(path, context)
  const scope = scopeFor(context.userId, context.shopId)
  const signal = requestScopeSignal(
    context.userId,
    context.shopId,
    context.signal,
  )
  signal?.throwIfAborted()
  if (id && operation && (method === 'PATCH' || method === 'POST'))
    return mutate(path, kind, id, operation, scope, {
      ...context,
      method,
      signal,
    })
  const local = await store.documents(scope.key)
  if (!local.length && !(await store.get('settings', scope.key))) {
    try {
      await syncDocuments(scope, { ...context, signal })
    } catch {
      signal?.throwIfAborted()
      throw new Error(
        (await errorsFor(scope.key)).find((row) => row.state === 'unresolved')
          ?.message ?? 'Sync failed',
      )
    }
  }
  const records = (await store.documents(scope.key)).filter(
    (row) => row.kind === kind && !row.deleted,
  )
  signal?.throwIfAborted()
  const payload = id
    ? await readDocumentDetail(path, kind, id, records, { ...context, signal })
    : readDocumentList(
        collection,
        kind,
        url.searchParams.get('status'),
        records,
        scope.shopId,
      )
  return payload
}

function documentOperation(
  kind: Kind,
  method: NonNullable<RequestOptions['method']>,
  id: string | undefined,
  action: string | undefined,
): PendingWrite['operation'] | undefined {
  if (!id) return undefined
  if (method === 'PATCH' && !action && kind !== 'order') return 'edit'
  if (method === 'POST' && action === 'verify') return 'verify'
  if (method === 'POST' && action === 'archive' && kind === 'recipe') {
    return 'archive'
  }
  return undefined
}

async function readDocumentDetail(
  path: string,
  kind: Kind,
  id: string,
  records: LocalDocument[],
  context: RequestOptions,
) {
  const record = records.find((row) => row.id === id)
  if (!record) throw new Error('Document unavailable')
  if (kind === 'receipt' && !hasReceiptDetails(record.data)) {
    if (!navigator.onLine)
      throw new Error('Receipt details are unavailable offline')
    const response = receiptDetailResponseSchema.safeParse(
      await apiFetch(path, context),
    )
    if (!response.success) {
      throw new Error('Receipt details are unavailable', {
        cause: response.error,
      })
    }
    return response.data
  }
  return { [kind]: projectLocalScanData(record, context.shopId) }
}

function readDocumentList(
  collection: string,
  kind: Kind,
  status: string | null,
  records: LocalDocument[],
  shopId: string,
) {
  const data = records
    .filter((row) => !status || row.data.status === status)
    .sort((a, b) =>
      String(b.data.createdAt).localeCompare(String(a.data.createdAt)),
    )
    .map((row) => {
      const cached = projectLocalScanData(row, shopId)
      if (kind === 'recipe') {
        return {
          ...cached,
          localUpload: row.localOnly === true,
          localServerVersion:
            row.syncStatus === 'synced' ? row.serverVersion : undefined,
        }
      }
      if (kind === 'receipt') {
        const { items, sources: _sources, ...summary } = cached
        return {
          ...summary,
          itemCount: Array.isArray(items) ? items.length : undefined,
          localUpload: row.localOnly === true,
        }
      }
      return cached
    })
  return {
    [collection]: data,
    ...(kind === 'order' ? { total: data.length } : {}),
  }
}

function projectLocalScanData(
  record: LocalDocument,
  shopId: RequestOptions['shopId'],
): DocumentData {
  if (!record.localOnly) return record.data
  if (record.kind === 'recipe') {
    return {
      shopId,
      description: null,
      imageUrl: null,
      categoryId: null,
      targetMarginPct: null,
      isActive: true,
      ...record.data,
    }
  }
  return {
    shopId,
    uploadedBy: null,
    merchantName: null,
    taxAmount: null,
    currency: null,
    processedAt: null,
    ...record.data,
  }
}

async function mutate(
  path: string,
  kind: Kind,
  id: string,
  operation: PendingWrite['operation'],
  scope: ReturnType<typeof scopeFor>,
  context: RequestOptions & { method: PendingWrite['method'] },
): Promise<unknown> {
  const key = documentKey(scope, kind, id)
  const identity: ErrorContext = {
    savedLocally: false,
    scope,
    entity: kind,
    documentId: id,
    operation,
    phase: 'local-persistence',
    operationId: key,
    revision: 0,
  }
  let response: unknown
  let queuedMutationId: string | undefined
  try {
    await store.transaction(['documents', 'writes'], async (tx) => {
      const docs = tx.objectStore('documents')
      const old = await store.readDocument(docs, key)
      context.signal?.throwIfAborted()
      if (
        !old ||
        old.deleted ||
        old.localOnly ||
        old.serverVersion === undefined
      )
        throw new ApiError('Sync required', 422, 'SYNC_REQUIRED')
      if (operation === 'archive' && old.data.isActive === false) {
        response = { ok: true }
        return
      }
      const writes = tx.objectStore('writes')
      const pending = await store.readPendingWrites(writes, scope.key)
      context.signal?.throwIfAborted()
      const baseVersion = pending.reduce(
        (latest, write) =>
          write.documentKey === key
            ? Math.max(latest, write.updatedAt)
            : latest,
        old.serverVersion,
      )
      const updatedAt = Math.max(Date.now(), old.updatedAt + 1, baseVersion + 1)
      const body = z
        .record(z.string(), z.unknown())
        .safeParse(context.body).data
      const data: DocumentData = {
        ...(kind === 'recipe' && context.method === 'PATCH' && body
          ? optimisticRecipe(old.data, body)
          : old.data),
        ...(operation === 'edit' ? body : {}),
        ...(operation === 'archive' ? { isActive: false } : {}),
        id,
        ...(operation === 'verify'
          ? { status: kind === 'order' ? 'delivered' : 'verified' }
          : {}),
        updatedAt: new Date(updatedAt).toISOString(),
      }
      const draft: LocalDocument = {
        ...old,
        serverData: old.serverData ?? old.data,
        data,
        updatedAt,
        syncStatus: 'pending-push',
      }
      const cached = kind === 'order' ? store.projectStoredOrder(draft) : draft
      docs.put(cached)
      const mutationId = crypto.randomUUID()
      writes.put({
        key: mutationId,
        scope: scope.key,
        documentKey: key,
        id: mutationId,
        updatedAt,
        path,
        method: context.method,
        operation,
        body: context.body,
        baseVersion,
      } satisfies PendingWrite)
      queuedMutationId = mutationId
      if (operation === 'archive') {
        response = { ok: true }
      } else if (kind === 'receipt' && operation === 'verify') {
        const items =
          z.array(z.object({ accepted: z.boolean() })).safeParse(body?.items)
            .data ?? []
        response = {
          receiptId: id,
          status: 'verified',
          accepted: items.filter((item) => item.accepted).length,
          rejected: items.filter((item) => !item.accepted).length,
        }
      } else {
        response = { [kind]: cached.data }
      }
    })
  } catch (error) {
    context.signal?.throwIfAborted()
    const diagnosticId =
      error instanceof ApiError
        ? undefined
        : reportSyncFailure(
            error,
            { operation: 'browser.sync.persistence' },
            true,
          )
    await recordError(error, identity, diagnosticId)
    throw new Error(
      error instanceof ApiError ? error.message : localSaveFailure(error),
      { cause: error },
    )
  }
  await supersedeLocalErrors({ ...identity, revision: Date.now() })
  context.signal?.throwIfAborted()
  store.changed()
  if (queuedMutationId && operation === 'verify') {
    if (kind === 'order') {
      recordMutationOutcome({
        operation: 'order.deliver',
        stage: 'queued_local',
        outcome: 'queued',
        mutationId: queuedMutationId,
        orderId: id,
      })
    } else if (kind === 'receipt') {
      recordMutationOutcome({
        operation: 'inventory.change',
        stage: 'queued_local',
        outcome: 'queued',
        mutationId: queuedMutationId,
      })
    }
  }
  if (navigator.onLine) {
    void syncDocuments(scope, context).catch(() => undefined)
  } else if (queuedMutationId) {
    reportSyncEvent({
      operation: 'browser.sync.mutation',
      outcome: 'deferred',
      owner: 'browser',
      reason: 'offline',
      mutationId: queuedMutationId,
    })
  }
  return response
}

function localSaveFailure(error: unknown): string {
  return (error instanceof Error || error instanceof DOMException) &&
    error.name === 'QuotaExceededError'
    ? 'Storage full'
    : 'Save failed'
}

export async function saveScan(
  files: readonly File[],
  kind: MediaKind,
  context: RequestOptions,
) {
  const scope = scopeFor(context.userId, context.shopId)
  const signal = requestScopeSignal(
    context.userId,
    context.shopId,
    context.signal,
  )
  const error = validateUploadFiles(files, await readCapturePolicy(scope))
  if (error) throw new Error(error)
  const firstFile = files.at(0)
  if (!firstFile) throw new Error('Add files')
  const id = crypto.randomUUID()
  const key = documentKey(scope, kind, id)
  const createdAt = Date.now()
  const data = {
    id,
    shopId: scope.shopId,
    name: firstFile.name,
    status: 'pending',
    createdAt: new Date(createdAt).toISOString(),
    updatedAt: new Date(createdAt).toISOString(),
    items: [],
    sources: [],
    steps: [],
    allergens: [],
    yieldQuantity: '1',
    yieldUnit: 'portion',
    prepTimeMinutes: 0,
    receiptDate: null,
    totalAmount: null,
    errorMessage: null,
    orderPricing: null,
    orderPricingError: {
      code: 'ORDER_PRICING_UNAVAILABLE',
      message: 'Recipe pricing requires a synced costing snapshot',
    },
    costing: {
      ingredients: [],
      ingredientsCost: 0,
      laborCost: 0,
      batchCost: null,
      unitCost: null,
      yieldQuantity: 1,
      retailPrice: null,
      appliedMarginPercent: 0,
      inStock: false,
      costComplete: false,
      unresolvedCount: 0,
      linkedCount: 0,
      totalCount: 0,
    },
  }
  try {
    await store.transaction(['documents', 'scans', 'blobs'], (tx) => {
      signal?.throwIfAborted()
      tx.objectStore('documents').put({
        key,
        scope: scope.key,
        kind,
        id,
        updatedAt: createdAt,
        data,
        deleted: false,
        localOnly: true,
        syncStatus: 'pending-push',
      } satisfies LocalDocument)
      tx.objectStore('scans').put({
        key: id,
        scope: scope.key,
        documentKey: key,
        id,
        kind,
        filenames: files.map((file) => file.name),
        createdAt,
      } satisfies PendingScan)
      tx.objectStore('blobs').put({
        key: id,
        scope: scope.key,
        files: files.map((file) => file.slice(0, file.size, file.type)),
      })
    })
  } catch (error) {
    signal?.throwIfAborted()
    await recordError(error, {
      scope,
      entity: kind,
      documentId: null,
      savedLocally: false,
      operation: 'upload',
      phase: 'local-persistence',
      operationId: `local-scan:${kind}`,
      revision: 0,
    })
    throw new Error(localSaveFailure(error), { cause: error })
  }
  await supersedeLocalErrors({
    scope,
    entity: kind,
    documentId: null,
    operation: 'upload',
    phase: 'local-persistence',
    operationId: `local-scan:${kind}`,
    revision: createdAt,
  })
  store.changed()
  void syncDocuments(scope, context, { queueIfRunning: true }).catch(
    () => undefined,
  )
}
