import { apiFetch, ApiError, requestScopeSignal, type RequestOptions } from '@/lib/api';
import type { ReceiptDetail } from '@/features/receipts/types';
import { type MediaKind } from '@/features/uploads/types';
import { validateUploadFiles } from '@/features/uploads/uploadSources';
import { readCapturePolicy } from '@/features/shops/uploadPolicy';
import { syncDocuments } from './engine';
import { optimisticRecipe } from './optimisticRecipe';
import * as store from './store';
import {
  errorsFor,
  recordError,
  supersedeLocalErrors,
  type ErrorContext,
} from './errors';
import {
  documentKey,
  scopeFor,
  type DocumentData,
  type Kind,
  type LocalDocument,
  type PendingWrite,
  type PendingScan,
} from './types';

const kinds: Record<string, Kind> = {
  receipts: 'receipt',
  recipes: 'recipe',
  orders: 'order',
};

function hasReceiptDetails(data: DocumentData | ReceiptDetail | undefined): boolean {
  return Array.isArray(data?.items) && Array.isArray(data?.sources);
}

export async function documentFetch<T>(
  path: string,
  context: RequestOptions,
): Promise<T> {
  const url = new URL(path, 'https://local');
  const [collection, id, action] = url.pathname.slice(1).split('/');
  const kind = kinds[collection];
  if (!kind) {
    return apiFetch<T>(path, context);
  }
  const method = context.method ?? 'GET';
  let operation: PendingWrite['operation'] | undefined;
  if (id && method === 'PATCH' && !action && kind !== 'order') {
    operation = 'edit';
  } else if (id && method === 'POST' && action === 'verify') {
    operation = 'verify';
  } else if (id && method === 'POST' && action === 'archive' && kind === 'recipe') {
    operation = 'archive';
  }
  if (method !== 'GET' && !operation) return apiFetch<T>(path, context);
  const scope = scopeFor(context.userId, context.shopId);
  const signal = requestScopeSignal(context.userId, context.shopId, context.signal);
  signal?.throwIfAborted();
  if (operation && (method === 'PATCH' || method === 'POST'))
    return mutate<T>(path, kind, id, operation, scope, { ...context, method, signal });
  const local = await store.documents(scope.key);
  if (!local.length && !(await store.get('settings', scope.key))) {
    try {
      await syncDocuments(scope, { ...context, signal });
    } catch {
      signal?.throwIfAborted();
      throw new Error(
        (await errorsFor(scope.key)).find((row) => row.state === 'unresolved')
          ?.message ?? 'Sync failed',
      );
    }
  }
  const records = (await store.documents(scope.key)).filter(
    (row) => row.kind === kind && !row.deleted,
  );
  signal?.throwIfAborted();
  if (id) {
    const record = records.find((row) => row.id === id);
    if (!record) throw new Error('Document unavailable');
    if (kind === 'receipt' && !hasReceiptDetails(record.data)) {
      if (!navigator.onLine) throw new Error('Receipt details are unavailable offline');
      const response = await apiFetch<{ receipt: ReceiptDetail }>(path, { ...context, signal });
      if (!hasReceiptDetails(response.receipt)) throw new Error('Receipt details are unavailable');
      return response as T;
    }
    return { [kind]: record.data } as T;
  }
  const status = url.searchParams.get('status');
  const data = records
    .filter((row) => !status || row.data.status === status)
    .sort((a, b) =>
      String(b.data.createdAt).localeCompare(String(a.data.createdAt)),
    )
    .map((row) => {
      if (kind === 'recipe') {
        return {
          ...row.data,
          localUpload: row.localOnly === true,
          localServerVersion: row.syncStatus === 'synced' ? row.serverVersion : undefined,
        };
      }
      if (kind === 'receipt') {
        const { items, sources: _sources, ...summary } = row.data;
        return {
          ...summary,
          itemCount: Array.isArray(items) ? items.length : undefined,
          localUpload: row.localOnly === true,
        };
      }
      return row.data;
    });
  return {
    [collection]: data,
    ...(kind === 'order' ? { total: data.length } : {}),
  } as T;
}

async function mutate<T>(
  path: string,
  kind: Kind,
  id: string,
  operation: PendingWrite['operation'],
  scope: ReturnType<typeof scopeFor>,
  context: RequestOptions & { method: PendingWrite['method'] },
): Promise<T> {
  const key = documentKey(scope, kind, id);
  const identity: ErrorContext = {
    savedLocally: false,
    scope,
    entity: kind,
    documentId: id,
    operation,
    phase: 'local-persistence',
    operationId: key,
    revision: 0,
  };
  let response: unknown;
  try {
    await store.transaction(['documents', 'writes'], async (tx) => {
      const docs = tx.objectStore('documents');
      const old = (await store.result(docs.get(key))) as
        LocalDocument | undefined;
      context.signal?.throwIfAborted();
      if (!old || old.deleted || old.localOnly || old.serverVersion === undefined)
        throw new ApiError('Sync required', 422, 'SYNC_REQUIRED');
      if (operation === 'archive' && old.data.isActive === false) {
        response = { ok: true };
        return;
      }
      const writes = tx.objectStore('writes');
      const pending = await store.result<PendingWrite[]>(writes.index('scope').getAll(scope.key));
      context.signal?.throwIfAborted();
      const baseVersion = pending.reduce((latest, write) =>
        write.documentKey === key ? Math.max(latest, write.updatedAt) : latest, old.serverVersion);
      const updatedAt = Math.max(Date.now(), old.updatedAt + 1, baseVersion + 1);
      const body = context.body as Record<string, unknown> | undefined;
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
      };
      const draft: LocalDocument = {
        ...old,
        serverData: old.serverData ?? old.data,
        data,
        updatedAt,
        syncStatus: 'pending-push',
      };
      const cached = kind === 'order' ? store.projectStoredOrder(draft) : draft;
      docs.put(cached);
      const mutationId = crypto.randomUUID();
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
      } satisfies PendingWrite);
      if (operation === 'archive') {
        response = { ok: true };
      } else if (kind === 'receipt' && operation === 'verify') {
        const items = (body?.items as { accepted: boolean }[]) ?? [];
        response = {
          receiptId: id,
          status: 'verified',
          accepted: items.filter((item) => item.accepted).length,
          rejected: items.filter((item) => !item.accepted).length,
        };
      } else {
        response = { [kind]: cached.data };
      }
    });
  } catch (error) {
    context.signal?.throwIfAborted();
    await recordError(error, identity);
    throw new Error(
      error instanceof ApiError ? error.message : localSaveFailure(error),
      { cause: error },
    );
  }
  await supersedeLocalErrors({ ...identity, revision: Date.now() });
  context.signal?.throwIfAborted();
  store.changed();
  void syncDocuments(scope, context).catch(() => undefined);
  return response as T;
}

function localSaveFailure(error: unknown): string {
  return (error instanceof Error || error instanceof DOMException) && error.name === 'QuotaExceededError'
    ? 'Storage full'
    : 'Save failed';
}

export async function saveScan(
  files: readonly File[],
  kind: MediaKind,
  context: RequestOptions,
) {
  const scope = scopeFor(context.userId, context.shopId);
  const signal = requestScopeSignal(context.userId, context.shopId, context.signal);
  const error = validateUploadFiles(files, await readCapturePolicy(scope));
  if (error) throw new Error(error);
  const id = crypto.randomUUID();
  const key = documentKey(scope, kind, id);
  const createdAt = Date.now();
  const data = {
    id,
    shopId: scope.shopId,
    name: files[0].name,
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
  };
  try {
    await store.transaction(['documents', 'scans', 'blobs'], (tx) => {
      signal?.throwIfAborted();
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
      } satisfies LocalDocument);
      tx.objectStore('scans').put({
        key: id,
        scope: scope.key,
        documentKey: key,
        id,
        kind,
        filenames: files.map((file) => file.name),
        createdAt,
      } satisfies PendingScan);
      tx.objectStore('blobs').put({
        key: id,
        scope: scope.key,
        files: files.map((file) => file.slice(0, file.size, file.type)),
      });
    });
  } catch (error) {
    signal?.throwIfAborted();
    await recordError(error, {
      scope,
      entity: kind,
      documentId: null,
      savedLocally: false,
      operation: 'upload',
      phase: 'local-persistence',
      operationId: `local-scan:${kind}`,
      revision: 0,
    });
    throw new Error(localSaveFailure(error), { cause: error });
  }
  await supersedeLocalErrors({
    scope,
    entity: kind,
    documentId: null,
    operation: 'upload',
    phase: 'local-persistence',
    operationId: `local-scan:${kind}`,
    revision: createdAt,
  });
  store.changed();
  void syncDocuments(scope, context, { queueIfRunning: true }).catch(
    () => undefined,
  );
}
