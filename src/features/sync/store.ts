import { currentOrderCacheAccess, orderCacheAccess, projectOrderCache, type OrderCacheAccess } from '@/features/orders/cacheProjection';
import type { Kind, LocalDocument, PendingPull, PendingScan, PendingWrite, RejectedSyncWork } from './types';

const DATABASE = 'neuton-documents-v2';
const STORES = [
  'documents',
  'writes',
  'pulls',
  'scans',
  'blobs',
  'settings',
  'syncErrors',
  'rejected',
] as const;
type StoreName = (typeof STORES)[number];
const DATABASE_VERSION = 2;
let opening: Promise<IDBDatabase> | undefined;
const events = new EventTarget();
const channel =
  typeof BroadcastChannel !== 'undefined'
    ? new BroadcastChannel(DATABASE)
    : null;
channel?.addEventListener('message', () =>
  events.dispatchEvent(new Event('change')),
);
export function subscribe(listener: () => void) {
  events.addEventListener('change', listener);
  return () => events.removeEventListener('change', listener);
}
export function changed() {
  events.dispatchEvent(new Event('change'));
  channel?.postMessage('change');
}

function discardLegacyRecipeCache(tx: IDBTransaction) {
  const documents = tx.objectStore('documents').openCursor();
  documents.onsuccess = () => {
    const cursor = documents.result;
    if (!cursor) return;
    const row: LocalDocument = cursor.value;
    if (row.kind === 'recipe' && !row.localOnly) cursor.delete();
    cursor.continue();
  };

  const writes = tx.objectStore('writes').openCursor();
  writes.onsuccess = () => {
    const cursor = writes.result;
    if (!cursor) return;
    const row: PendingWrite = cursor.value;
    if (row.path.startsWith('/recipes/')) cursor.delete();
    cursor.continue();
  };

  // The next sync must fetch recipes that predate the previous checkpoint.
  tx.objectStore('settings').clear();
}

export function database() {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE, DATABASE_VERSION);
    request.onupgradeneeded = (event) => {
      if (event.oldVersion === 1) {
        discardLegacyRecipeCache(request.transaction!);
        return;
      }
      for (const name of STORES) {
        const store = request.result.createObjectStore(name, {
          keyPath: 'key',
        });
        store.createIndex('scope', 'scope');
      }
    };
    request.onsuccess = () => {
      request.result.onversionchange = () => {
        request.result.close();
        opening = undefined;
      };
      resolve(request.result);
    };
    request.onerror = () => {
      opening = undefined;
      reject(request.error);
    };
    request.onblocked = () => reject(new Error('Storage blocked'));
  });
  return opening;
}
export function result<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
/** Schedule requests inside this callback; await only IndexedDB requests to keep the transaction alive. */
export async function transaction<T>(
  names: StoreName[],
  write: (tx: IDBTransaction) => Promise<T> | T,
): Promise<T> {
  const db = await database();
  const tx = db.transaction(names, 'readwrite');
  const completed = new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = tx.onabort = () =>
      reject(tx.error ?? new Error('Local storage transaction failed.'));
  });
  try {
    const value = await write(tx);
    await completed;
    return value;
  } catch (error) {
    try {
      tx.abort();
    } catch {
      /* Already aborted or committed. */
    }
    await completed.catch(() => undefined);
    throw error;
  }
}
export async function rows<T>(name: StoreName, scope: string): Promise<T[]> {
  const db = await database();
  return result(
    db.transaction(name).objectStore(name).index('scope').getAll(scope),
  ) as Promise<T[]>;
}
export async function get<T>(
  name: StoreName,
  key: string,
): Promise<T | undefined> {
  const db = await database();
  return result(db.transaction(name).objectStore(name).get(key)) as Promise<
    T | undefined
  >;
}
export function projectStoredOrder(row: LocalDocument, access = currentOrderCacheAccess(row.scope)) {
  return {
    ...row,
    data: projectOrderCache(row.data, access),
    serverData: projectOrderCache(row.serverData, access),
    orderCacheAccess: access,
  };
}

export async function documents(scope: string) {
  const local = await rows<LocalDocument>('documents', scope);
  const access = currentOrderCacheAccess(scope);
  return local.map((row) => row.kind === 'order' ? projectStoredOrder(row, access) : row);
}
export const writes = (scope: string) => rows<PendingWrite>('writes', scope);
export const scans = (scope: string) => rows<PendingScan>('scans', scope);
export const rejectedWork = (scope: string) => rows<RejectedSyncWork>('rejected', scope);

export async function removeUnreadableDocuments(scope: string, kinds: Kind[], signal?: AbortSignal) {
  await transaction(['documents', 'pulls'], async (tx) => {
    for (const name of ['documents', 'pulls'] as const) {
      const objectStore = tx.objectStore(name);
      const rows = await result<Array<LocalDocument | PendingPull>>(objectStore.index('scope').getAll(scope));
      signal?.throwIfAborted();
      for (const row of rows) {
        if (!kinds.includes(row.kind)) objectStore.delete(row.key);
      }
    }
  });
  changed();
}

export async function rejectDocumentWrite(write: PendingWrite, signal?: AbortSignal) {
  await transaction(['writes', 'rejected', 'documents', 'pulls'], async (tx) => {
    const queue = tx.objectStore('writes');
    const docs = tx.objectStore('documents');
    const pending = await result<PendingWrite[]>(queue.index('scope').getAll(write.scope));
    const current = await result<LocalDocument | undefined>(docs.get(write.documentKey));
    signal?.throwIfAborted();
    if (!pending.some((row) => row.key === write.key && row.id === write.id)) return;
    for (const row of pending) {
      if (row.documentKey !== write.documentKey || row.updatedAt < write.updatedAt) continue;
      tx.objectStore('rejected').put({
        key: row.key, scope: row.scope, work: row,
        reason: row.key === write.key ? 'permission_denied' : 'depends_on_denied_write',
      } satisfies RejectedSyncWork);
      queue.delete(row.key);
    }
    if (!current || current.scope !== write.scope) return;
    const version = current.serverVersion;
    if (current.serverData && version !== undefined) {
      const restored: LocalDocument = {
        ...current,
        data: current.serverData, updatedAt: version, deleted: current.remoteDeleted === true,
        syncStatus: 'synced', remoteDeleted: undefined, conflicts: undefined,
      };
      docs.put(restored.kind === 'order' ? projectStoredOrder(restored) : restored);
    } else {
      docs.delete(current.key);
    }
    const pulls = tx.objectStore('pulls');
    const existing = await result<PendingPull | undefined>(pulls.get(current.key));
    signal?.throwIfAborted();
    if (!existing && version !== undefined) {
      pulls.put({
        key: current.key, scope: current.scope, kind: current.kind, id: current.id,
        updatedAt: version,
      } satisfies PendingPull);
    }
  });
  changed();
}

export async function removeScan(scan: PendingScan, signal?: AbortSignal) {
  signal?.throwIfAborted();
  await transaction(['scans', 'blobs'], (tx) => {
    signal?.throwIfAborted();
    tx.objectStore('scans').delete(scan.key);
    tx.objectStore('blobs').delete(scan.key);
  });
  changed();
}

export async function rejectScan(scan: PendingScan, signal?: AbortSignal) {
  await transaction(['scans', 'rejected', 'documents'], async (tx) => {
    const queue = tx.objectStore('scans');
    const docs = tx.objectStore('documents');
    const current = await result<PendingScan | undefined>(queue.get(scan.key));
    const placeholder = await result<LocalDocument | undefined>(docs.get(scan.documentKey));
    signal?.throwIfAborted();
    if (current?.scope !== scan.scope || current.id !== scan.id) return;
    tx.objectStore('rejected').put({
      key: current.key, scope: current.scope, work: current, reason: 'permission_denied',
    } satisfies RejectedSyncWork);
    queue.delete(current.key);
    if (placeholder?.scope === scan.scope && placeholder.localOnly && placeholder.id === scan.id) {
      docs.delete(placeholder.key);
    }
  });
  changed();
}

export async function reconcileOrderCache(scopes: ReadonlyMap<string, OrderCacheAccess>) {
  if (!scopes.size) return;
  let updated = false;
  await transaction(['documents', 'pulls'], async (tx) => {
    const docs = tx.objectStore('documents');
    const pulls = tx.objectStore('pulls');
    for (const [scope, access] of scopes) {
      const local = await result<LocalDocument[]>(docs.index('scope').getAll(scope));
      for (const row of local) {
        if (row.kind !== 'order') continue;
        const prior = row.orderCacheAccess;
        const projected = projectStoredOrder(row, access);
        if (prior?.profit === access.profit && prior.payments === access.payments &&
          row.data === projected.data && row.serverData === projected.serverData) continue;
        const needsRefresh = prior && ((!prior.profit && access.profit) || (!prior.payments && access.payments));
        if (needsRefresh && !row.deleted && row.serverVersion !== undefined) {
          const pull = await result<PendingPull | undefined>(pulls.get(row.key));
          if (!pull) {
            pulls.put({ key: row.key, scope, kind: 'order', id: row.id, updatedAt: row.serverVersion } satisfies PendingPull);
          }
        }
        docs.put(projected);
        updated = true;
      }
    }
  });
  if (updated) changed();
}

/** Remove every local row for one account and shop. Other shops in the same database stay. */
export async function dropShopPartition(userId: string, shopId: string) {
  const scope = `${userId}:${shopId}`;
  await transaction([...STORES], async (tx) => {
    for (const name of STORES) {
      const objectStore = tx.objectStore(name);
      const values = (await result(objectStore.index('scope').getAll(scope))) as { key: string }[];
      for (const value of values) objectStore.delete(value.key);
    }
  });
}

/** Drop local shops the server no longer lists for this account. */
export async function dropUnlistedShopPartitions(userId: string, shopIds: readonly string[]) {
  const keep = new Set(shopIds);
  const prefix = `${userId}:`;
  const present = new Set<string>();
  const db = await database();
  const tx = db.transaction([...STORES], 'readonly');
  const completed = new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = tx.onabort = () => reject(tx.error ?? new Error('Local storage transaction failed.'));
  });
  try {
    for (const name of STORES) {
      const values = (await result(tx.objectStore(name).getAll())) as { scope?: string }[];
      for (const value of values) {
        if (!value.scope?.startsWith(prefix)) continue;
        present.add(value.scope.slice(prefix.length));
      }
    }
    await completed;
  } catch (error) {
    try { tx.abort(); } catch { /* Already aborted or committed. */ }
    await completed.catch(() => undefined);
    throw error;
  }
  for (const shopId of present) {
    if (!keep.has(shopId)) await dropShopPartition(userId, shopId);
  }
}

/** Retain private pending work for the same account; drop synced records on explicit sign-out. */
export async function logoutCleanup(userId: string) {
  await transaction(['documents', 'settings', 'pulls'], async (tx) => {
    for (const name of ['documents', 'settings', 'pulls'] as const) {
      const store = tx.objectStore(name);
      const values = (await result(store.getAll())) as (LocalDocument & {
        scope: string;
      })[];
      for (const value of values) {
        if (!value.scope?.startsWith(`${userId}:`)) continue;
        if (name !== 'documents' || value.syncStatus === 'synced') {
          store.delete(value.key);
        } else if (value.kind === 'order') {
          store.put(projectStoredOrder(value, orderCacheAccess(undefined)));
        }
      }
    }
  });
}
