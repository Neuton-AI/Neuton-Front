import { apiFetch, ApiError, requestScopeSignal, type RequestOptions } from '@/lib/api';
import { isQuotaRejection } from '@/features/billing/usage';
import { readCapturePolicy } from '@/features/shops/uploadPolicy';
import {
  resolveRecipePreviewPhotoId,
  sortRecipePhotos,
} from '@/features/recipes/photoModel';
import {
  recipePhotoBlobKey,
  stagePendingRecipePhoto,
} from '@/features/recipes/recipePhotosApi';
import type { RecipePhoto } from '@/features/recipes/types';
import {
  uploadSources,
  UploadSourcesError,
  type UploadSession,
} from '@/features/uploads/uploadSources';
import {
  extractGalleryPatch,
  isGalleryFullError,
  recordBlockedGalleryUpload,
} from './recipePhotosSync';
import * as store from './store';
import { readChanges, type DocumentChange as Meta, type SyncCheckpoint } from './changes';
import { mergeDraft } from './merge';
import { rebaseBody } from './rebaseBody';
import {
  errorsFor,
  isPermissionDenial,
  recordError,
  resolveErrors,
  pruneErrors,
  writeContext,
  type ErrorContext,
} from './errors';
import {
  documentKey,
  type LocalDocument,
  type PendingPull,
  type PendingScan,
  type PendingWrite,
  type Scope,
} from './types';

type PullBatch = { toPull: Meta[]; checkpoint: SyncCheckpoint };
const plural = { receipt: 'receipts', recipe: 'recipes', order: 'orders' };
const running = new Map<string, Promise<void>>();
const queued = new Map<string, Promise<void>>();
const rerun = new Set<string>();
export const syncActivity = new Map<
  string,
  {
    running: boolean;
    entity: string;
    operation: string;
    message: string;
    completedAt?: number;
  }
>();
const authenticatedSessions = new Map<string, string | null | undefined>();

export function syncDocuments(
  scope: Scope,
  context: RequestOptions,
  options: {
    force?: boolean;
    sessionId?: string | null;
    queueIfRunning?: boolean;
    retryQuotaOperationId?: string;
  } = {},
): Promise<void> {
  if (context.userId !== scope.userId || context.shopId !== scope.shopId ||
    scope.key !== `${scope.userId}:${scope.shopId}`) {
    return Promise.reject(new DOMException('The queue belongs to a different account or shop', 'AbortError'));
  }
  if (!navigator.onLine) return Promise.resolve();
  let signal: AbortSignal | undefined;
  try {
    signal = requestScopeSignal(scope.userId, scope.shopId, context.signal);
  } catch (error) {
    return Promise.reject(error);
  }
  if (signal?.aborted) return Promise.reject(signal.reason);
  const previous = running.get(scope.key);
  if (previous) {
    if (options.retryQuotaOperationId) {
      return previous.catch(() => undefined).then(() => syncDocuments(scope, { ...context, signal }, options));
    }
    if (!options.queueIfRunning) return previous;
    const pending = queued.get(scope.key);
    if (pending) return pending;

    // The active run may already have read the durable scan queue.
    const next = previous.catch(() => undefined).then(() => {
      queued.delete(scope.key);
      return syncDocuments(scope, { ...context, signal }, options);
    });
    queued.set(scope.key, next);
    return next;
  }
  const sessionId = options.sessionId ?? context.userId;
  const reauthenticated = !authenticatedSessions.has(scope.key) || authenticatedSessions.get(scope.key) !== sessionId;
  authenticatedSessions.set(scope.key, sessionId);
  const run = (async () => {
    let retryQuotaOperationId = options.retryQuotaOperationId;
    do {
      await synchronize(
        scope,
        // A caller may be saving a PATCH; sync downloads must start as GETs.
        { userId: context.userId, shopId: context.shopId, signal },
        options.force ?? false,
        reauthenticated,
        retryQuotaOperationId,
      );
      retryQuotaOperationId = undefined;
    } while (rerun.delete(scope.key));
  })().finally(() => {
    running.delete(scope.key);
    const activity = syncActivity.get(scope.key);
    if (activity) syncActivity.set(scope.key, { ...activity, running: false });
    store.changed();
  });
  running.set(scope.key, run);
  return run;
}

async function synchronize(
  scope: Scope,
  context: RequestOptions,
  force: boolean,
  reauthenticated: boolean,
  retryQuotaOperationId?: string,
) {
  if (!navigator.onLine) return;
  // Web Locks serialize tabs as well as in-process runs. Server retry receipts also protect older browsers.
  const perform = () => transfer(scope, context, force, reauthenticated, retryQuotaOperationId);
  if (navigator.locks)
    await navigator.locks.request(`neuton-sync:${scope.key}`, perform);
  else await perform();
}

async function transfer(
  scope: Scope,
  context: RequestOptions,
  force: boolean,
  reauthenticated: boolean,
  retryQuotaOperationId?: string,
) {
  context.signal?.throwIfAborted();
  const failures: unknown[] = [];
  let lastSuccess: ReturnType<typeof syncActivity.get>;
  let authenticationFailed = false;
  const metadata: ErrorContext = {
    scope,
    entity: 'sync',
    documentId: null,
    operation: 'metadata-check',
    phase: 'metadata-check',
    operationId: 'metadata',
    revision: 0,
  };
  const existing = await errorsFor(scope.key);
  if (
    existing.some(
      (row) => row.state === 'unresolved' && row.category === 'session_expired',
    ) &&
    !reauthenticated &&
    !force
  )
    return;
  const attempt = async (
    identity: ErrorContext,
    work: () => Promise<void>,
    { notify = true, rejectWork }: {
      notify?: boolean;
      rejectWork?: (signal?: AbortSignal) => Promise<void>;
    } = {},
  ) => {
    if (authenticationFailed) return false;
    context.signal?.throwIfAborted();
    const blocked = (await errorsFor(scope.key)).filter(
      (row) =>
        row.state === 'unresolved' &&
        row.operationId === identity.operationId &&
        row.revision === identity.revision,
    );
    if (rejectWork && blocked.some((row) => row.category === 'permission_denied' && row.phase !== 'storage-put')) {
      await rejectWork(context.signal);
      return false;
    }
    const retryThisOperation = identity.operationId === retryQuotaOperationId;
    if (!retryThisOperation && blocked.some((row) => row.category === 'quota_exceeded')) {
      return false;
    }
    if (
      !force && !retryThisOperation &&
      blocked.some(
        (row) =>
          !(reauthenticated && row.category === 'session_expired') &&
          (!row.retryable || (row.nextRetryAt ?? 0) > Date.now()),
      )
    )
      return false;
    // Comparison and pull attempts are background housekeeping: they must not
    // replace the visible result of the push that just finished, or the success
    // pill is overwritten by "In progress" before React can paint it.
    if (notify) {
      syncActivity.set(scope.key, {
        running: true,
        entity: identity.entity,
        operation: identity.operation,
        message: 'In progress',
      });
      store.changed();
    }
    try {
      context.signal?.throwIfAborted();
      await work();
      await resolveErrors(identity);
      if (notify)
        syncActivity.set(
          scope.key,
          (lastSuccess = {
            running: true,
            entity: identity.entity,
            operation: identity.operation,
            message:
              identity.operation === 'upload'
                ? 'Upload succeeded'
                : 'Sync succeeded',
            completedAt: Date.now(),
          }),
        );
      return true;
    } catch (error) {
      if (
        (error instanceof Error || error instanceof DOMException) &&
        error.name === 'AbortError'
      )
        return false;
      const upload = error instanceof UploadSourcesError ? error : null;
      const denied = isPermissionDenial(error) || upload?.failures.some(
        ({ phase, error }) => (phase === 'presign' || phase === 'completion') && isPermissionDenial(error),
      );
      let currentSignal = context.signal;
      if (denied && rejectWork) {
        // The permission refresh may have rotated the epoch. Roll back only if this shop is still active.
        try {
          currentSignal = requestScopeSignal(scope.userId, scope.shopId);
        } catch {
          failures.push(error);
          return false;
        }
      }
      if (upload?.failures.length) {
        for (const failure of upload.failures)
          await recordError(failure.error, {
            ...identity,
            phase: failure.phase,
            sourceIndex: failure.sourceIndex,
            sourceId: failure.sourceId,
          });
      } else await recordError(upload?.cause ?? error, identity);
      if (denied && rejectWork) await rejectWork(currentSignal);
      if (
        (error instanceof ApiError && error.status === 401) ||
        (upload?.cause instanceof ApiError && upload.cause.status === 401)
      )
        authenticationFailed = true;
      failures.push(error);
      return false;
    }
  };
  try {
    for (const scan of await store.scans(scope.key)) {
      const identity: ErrorContext = {
        scope,
        entity: scan.kind,
        savedLocally: true,
        documentId: scan.id,
        operation: 'upload',
        phase: 'completion',
        operationId: scan.id,
        revision: scan.createdAt,
      };
      await attempt(
        identity,
        () => pushScan(scope, context, scan),
        { rejectWork: (signal) => store.rejectScan(scan, signal) },
      );
    }
    const settings = await store.get<{ checkpoint?: SyncCheckpoint }>('settings', scope.key);
    const checkpoint = settings?.checkpoint;
    const findPulls = async (): Promise<PullBatch> => {
      const result = await readChanges(scope, context, checkpoint);
      const toPull: Meta[] = [];
      for (const meta of result.documents) {
        const key = documentKey(scope, meta.kind, meta.id);
        const local = await store.get<LocalDocument>('documents', key);
        if (!local || local.localOnly || result.refreshAll ||
            Boolean(meta.deleted) !== local.deleted ||
            meta.updatedAt !== local.serverVersion) {
          toPull.push(meta);
        }
      }
      return { toPull, checkpoint: result.checkpoint };
    };
    let pulls: PullBatch | undefined;
    await attempt(metadata, async () => { pulls = await findPulls(); }, { notify: false });
    if (!pulls) {
      if (failures.length) throw failures[0];
      return;
    }
    const pending = (await store.writes(scope.key)).sort((a, b) => a.updatedAt - b.updatedAt);
    let attemptedWrite = false;
    let acknowledged = false;
    const failedDocuments = new Set<string>();
    const unconfirmedArchives = new Map<string, number>();
    for (const write of pending) {
      const document = await store.get<LocalDocument>(
        'documents',
        write.documentKey,
      );
      if (document?.conflicts?.length || document?.remoteDeleted || failedDocuments.has(write.documentKey)) continue;
      const identity = writeContext(scope, write);
      // Replay versioned mutations by ID to recover a lost acknowledgement.
      let conflicted = false;
      let galleryFullError: ApiError | null = null;
      let committedRecipe: Record<string, unknown> | undefined;
      const galleryPatch = write.operation === 'gallery' ? extractGalleryPatch(write.body) : null;
      const pushed = await attempt(identity, async () => {
        attemptedWrite = true;
        if (write.operation === 'gallery' && galleryPatch && document) {
          for (const photoId of galleryPatch.addPhotoIds) {
            await stagePendingRecipePhoto(scope, document.id, photoId, context);
          }
          if (!write.attempted) {
            await store.transaction(['writes'], (tx) => {
              context.signal?.throwIfAborted();
              tx.objectStore('writes').put({ ...write, attempted: true } satisfies PendingWrite);
            });
          }
        }
        try {
          const response = await apiFetch<{ syncConflict?: boolean; recipe?: Record<string, unknown> }>(write.path, {
            ...context,
            method: write.method,
            body: write.body,
            sync: {
              id: write.id,
              updatedAt: write.updatedAt,
              baseVersion: write.baseVersion,
            },
          });
          conflicted = response.syncConflict === true;
          committedRecipe = response.recipe;
        } catch (error) {
          if (write.operation === 'gallery' && isGalleryFullError(error)) {
            galleryFullError = error;
          }
          throw error;
        }
      }, { rejectWork: (signal) => store.rejectDocumentWrite(write, signal) });
      if (galleryFullError) {
        await recordBlockedGalleryUpload(scope, write, galleryFullError);
        rerun.add(scope.key);
        continue;
      }
      if (conflicted || !pushed) {
        failedDocuments.add(write.documentKey);
        if (!pushed && write.operation === 'archive') {
          unconfirmedArchives.set(write.documentKey, write.updatedAt);
        }
        continue;
      }
      // Only this revision is acknowledged; newer edits and their durable queue remain untouched.
      const saved = await attempt(
        { ...identity, phase: 'local-persistence' },
        async () => {
          await store.transaction(
            ['writes', 'documents', 'pulls', 'blobs'],
            async (tx) => {
              const current = (await store.result(
                tx.objectStore('documents').get(write.documentKey),
              )) as LocalDocument | undefined;
              context.signal?.throwIfAborted();
              if (current) {
                const latestWrite = current.updatedAt === write.updatedAt;
                const nextData =
                  write.operation === 'gallery' && committedRecipe
                    ? {
                        ...current.data,
                        photos: committedRecipe.photos ?? current.data.photos,
                        previewPhotoId: committedRecipe.previewPhotoId ?? null,
                      }
                    : current.data;
                const nextServerData =
                  write.operation === 'gallery' && committedRecipe && current.serverData
                    ? {
                        ...current.serverData,
                        photos: committedRecipe.photos ?? current.serverData.photos,
                        previewPhotoId: committedRecipe.previewPhotoId ?? null,
                      }
                    : current.serverData;
                let nextBlockedGallery = current.blockedGallery;
                if (write.operation === 'gallery' && nextBlockedGallery) {
                  const committedPhotos = Array.isArray(committedRecipe?.photos)
                    ? (committedRecipe.photos as RecipePhoto[])
                    : [];
                  const committedIds = new Set(committedPhotos.map((photo) => photo.id));
                  if (
                    nextBlockedGallery.addPhotoIds.length > 0 &&
                    nextBlockedGallery.addPhotoIds.every((photoId) => committedIds.has(photoId))
                  ) {
                    nextBlockedGallery = undefined;
                  }
                }
                tx.objectStore('documents').put({
                  ...current,
                  data: nextData,
                  serverData: nextServerData,
                  serverVersion: write.updatedAt,
                  blockedGallery: nextBlockedGallery,
                  ...(latestWrite ? { syncStatus: 'synced', lastSyncedAt: Date.now() } : {}),
                });
                if (write.operation === 'gallery' && galleryPatch) {
                  for (const photoId of galleryPatch.addPhotoIds) {
                    tx.objectStore('blobs').delete(recipePhotoBlobKey(scope.key, current.id, photoId));
                  }
                }
              }
              // Recipe PATCH returns the saved row without calculated ingredient costs.
              // Fetch the enriched detail even when revision negotiation now reports equality.
              if (current?.kind === 'recipe' && !current.deleted &&
                write.method === 'PATCH') {
                tx.objectStore('pulls').put({
                  key: current.key,
                  scope: scope.key,
                  kind: current.kind,
                  id: current.id,
                  updatedAt: write.updatedAt,
                } satisfies PendingPull);
              }
              tx.objectStore('writes').delete(write.key);
            },
          );
        },
      );
      if (!saved) {
        failedDocuments.add(write.documentKey);
        continue;
      }
      acknowledged = true;
    }
    let final = pulls;
    if (attemptedWrite) {
      const checked = await attempt(metadata, async () => { final = await findPulls(); }, { notify: false });
      if (!checked) {
        if (failures.length) throw failures[0];
        return;
      }
    }
    if (final.toPull.length) {
      await store.transaction(['pulls', 'documents'], async (tx) => {
        context.signal?.throwIfAborted();
        for (const meta of final.toPull) {
          const key = documentKey(scope, meta.kind, meta.id);
          tx.objectStore('pulls').put({ ...meta, key, scope: scope.key } satisfies PendingPull);
          const current = await store.result<LocalDocument | undefined>(tx.objectStore('documents').get(key));
          context.signal?.throwIfAborted();
          if (current && current.syncStatus !== 'pending-push' && current.serverVersion !== undefined &&
            current.serverVersion <= meta.updatedAt) {
            tx.objectStore('documents').put({ ...current, syncStatus: 'pending-pull' });
          }
        }
      });
    }
    let pullsComplete = true;
    for (const meta of await store.rows<PendingPull>('pulls', scope.key)) {
      // An archive at this revision may be our own write with a lost response.
      // Replay its mutation ID before treating the snapshot as a conflicting edit.
      if (!meta.deleted && unconfirmedArchives.get(meta.key) === meta.updatedAt) {
        pullsComplete = false;
        continue;
      }
      const applied = await attempt(
        {
          scope,
          entity: meta.kind,
          documentId: meta.id,
          operation: 'pull',
          phase: 'pull',
          operationId: meta.key,
          revision: meta.updatedAt,
        },
        () => pull(scope, context, meta),
        { notify: false },
      );
      if (!applied) pullsComplete = false;
    }
    if (pullsComplete && (checkpoint?.cursor !== final.checkpoint.cursor ||
        checkpoint.accessKey !== final.checkpoint.accessKey)) {
      await store.transaction(['settings'], (tx) => {
        context.signal?.throwIfAborted();
        tx.objectStore('settings').put({
          key: scope.key,
          scope: scope.key,
          initialized: true,
          checkpoint: final.checkpoint,
        });
      });
    }
    if (lastSuccess) syncActivity.set(scope.key, lastSuccess);
    if (acknowledged) store.changed();
    await pruneErrors(scope.key);
  } catch (error) {
    if (!context.signal?.aborted && !failures.includes(error))
      await recordError(error, { ...metadata, phase: 'local-persistence' });
    throw error;
  }
  if (failures.length) throw failures[0];
}

async function pull(scope: Scope, context: RequestOptions, meta: Meta) {
  const key = documentKey(scope, meta.kind, meta.id);
  const before = await store.get<LocalDocument>('documents', key);
  let data = before?.data ?? { id: meta.id };
  let deleted = Boolean(meta.deleted);
  if (!deleted) {
    try {
      const response = await apiFetch<Record<string, LocalDocument['data']> & { syncVersion?: number }>(
        `/${plural[meta.kind]}/${meta.id}`,
        { ...context, syncSnapshot: true },
      );
      data = response[meta.kind];
      if (response.syncVersion !== undefined) meta = { ...meta, updatedAt: response.syncVersion };
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) deleted = true;
      else throw error;
    }
  }
  let updated = false;
  await store.transaction(
    ['documents', 'writes', 'pulls', 'syncErrors', 'blobs'],
    async (tx) => {
      const docs = tx.objectStore('documents');
      const blobs = tx.objectStore('blobs');
      const current = (await store.result(docs.get(key))) as
        LocalDocument | undefined;
      tx.objectStore('pulls').delete(key);
      const placeholder = current?.localOnly === true;
      const writes = (await store.result(
        tx.objectStore('writes').index('scope').getAll(scope.key),
      )) as PendingWrite[];
      context.signal?.throwIfAborted();
      const incomingPhotos = Array.isArray(data.photos)
        ? sortRecipePhotos(data.photos as RecipePhoto[])
        : [];
      const incomingPhotoIds = new Set(incomingPhotos.map((photo) => photo.id));
      const allPending = writes.filter((write) => write.documentKey === key);

      // Reconcile any gallery writes that are already reflected in the server snapshot.
      const pending: PendingWrite[] = [];
      for (const write of allPending) {
        if (!deleted && write.operation === 'gallery') {
          const patch = extractGalleryPatch(write.body);
          const alreadyApplied =
            patch !== null &&
            patch.addPhotoIds.every((photoId) => incomingPhotoIds.has(photoId)) &&
            patch.removePhotoIds.every((photoId) => !incomingPhotoIds.has(photoId)) &&
            (patch.previewPhotoId === undefined ||
              data.previewPhotoId === patch.previewPhotoId);
          if (alreadyApplied) {
            tx.objectStore('writes').delete(write.key);
            for (const photoId of patch.addPhotoIds) {
              blobs.delete(recipePhotoBlobKey(scope.key, meta.id, photoId));
            }
            continue;
          }
        }
        pending.push(write);
      }

      let nextBlockedGallery = current?.blockedGallery;
      if (
        nextBlockedGallery &&
        !deleted &&
        nextBlockedGallery.addPhotoIds.length > 0 &&
        nextBlockedGallery.addPhotoIds.every((photoId) => incomingPhotoIds.has(photoId))
      ) {
        for (const photoId of nextBlockedGallery.addPhotoIds) {
          blobs.delete(recipePhotoBlobKey(scope.key, meta.id, photoId));
        }
        nextBlockedGallery = undefined;
      }

      if (current && pending.length) {
        const hasPendingGallery = pending.some((write) => write.operation === 'gallery');
        const base = current.serverData;
        const merged = base
          ? mergeDraft(base, current.data, data)
          : { data: current.data, conflicts: ['$document'] };
        const conflicts = new Set([
          ...(current.conflicts ?? []),
          ...merged.conflicts.filter((field) => {
            if (field === 'updatedAt') return false;
            if (hasPendingGallery && (field === 'photos' || field === 'previewPhotoId')) {
              return false;
            }
            return true;
          }),
        ]);
        if (deleted) conflicts.add('$deleted');
        // Complex domain commands must be reviewed rather than replayed against a changed document.
        if (pending.some((write) => write.operation !== 'edit' && write.operation !== 'gallery')) {
          conflicts.add('$document');
        }
        if (hasPendingGallery && !deleted) {
          const localPhotosById = new Map(
            (Array.isArray(current.data.photos) ? (current.data.photos as RecipePhoto[]) : []).map(
              (photo) => [photo.id, photo],
            ),
          );
          let projectedPhotos = [...incomingPhotos];
          let projectedPreview =
            typeof data.previewPhotoId === 'string' ? data.previewPhotoId : null;
          for (const write of pending
            .filter((row) => row.operation === 'gallery')
            .sort((a, b) => a.updatedAt - b.updatedAt)) {
            const patch = extractGalleryPatch(write.body);
            if (!patch) continue;
            const removeSet = new Set(patch.removePhotoIds);
            projectedPhotos = projectedPhotos.filter((photo) => !removeSet.has(photo.id));
            for (const addId of patch.addPhotoIds) {
              if (projectedPhotos.some((photo) => photo.id === addId)) continue;
              const localMeta = localPhotosById.get(addId);
              if (localMeta) {
                projectedPhotos.push(localMeta);
              }
            }
            projectedPhotos = projectedPhotos.map((photo, index) => ({ ...photo, position: index }));
            const previewCandidate =
              patch.previewPhotoId !== undefined ? patch.previewPhotoId : projectedPreview;
            projectedPreview = resolveRecipePreviewPhotoId(projectedPhotos, previewCandidate);
          }
          merged.data = {
            ...merged.data,
            photos: projectedPhotos,
            previewPhotoId: projectedPreview,
          };
        }
        // A changed server document is rebased atomically with the durable queue.
        let rebasedVersion = current.updatedAt;
        if (!conflicts.size && current.serverVersion !== meta.updatedAt) {
          let revision = Math.max(
            Date.now(),
            meta.updatedAt + 1,
            current.updatedAt + 1,
          );
          let baseVersion = meta.updatedAt;
          for (const write of pending.sort(
            (a, b) => a.updatedAt - b.updatedAt,
          )) {
            const body =
              write.operation === 'gallery' ? write.body : rebaseBody(write.body, merged.data);
            tx.objectStore('writes').delete(write.key);
            const id = crypto.randomUUID();
            tx.objectStore('writes').put({
              ...write,
              key: id,
              id,
              body,
              updatedAt: revision,
              baseVersion,
              attempted: false,
            });
            baseVersion = revision++;
          }
          rebasedVersion = revision - 1;
          rerun.add(scope.key);
        }
        const draft: LocalDocument = {
          ...current,
          data: merged.data,
          serverData: data,
          serverVersion: meta.updatedAt,
          updatedAt: rebasedVersion,
          conflicts: [...conflicts],
          remoteDeleted: deleted,
          blockedGallery: deleted ? undefined : nextBlockedGallery,
          syncStatus: 'pending-push',
        };
        docs.put(draft.kind === 'order' ? store.projectStoredOrder(draft) : draft);
        updated = true;
        return;
      }
      if (
        current &&
        current.serverVersion !== undefined &&
        !deleted &&
        current.serverVersion > meta.updatedAt
      ) {
        return;
      }
      if (
        placeholder &&
        current &&
        !deleted &&
        (data.status === 'pending' || data.status === 'processing')
      )
        data = { ...current.data, ...data };
      const snapshot: LocalDocument = {
        key,
        scope: scope.key,
        kind: meta.kind,
        id: meta.id,
        updatedAt: meta.updatedAt,
        data,
        deleted,
        syncStatus: 'synced',
        lastSyncedAt: Date.now(),
        serverVersion: meta.updatedAt,
        serverData: data,
        ...(deleted ? {} : { blockedGallery: nextBlockedGallery }),
      };
      docs.put(snapshot.kind === 'order' ? store.projectStoredOrder(snapshot) : snapshot);
      const queue = tx.objectStore('writes');
      for (const write of writes)
        if (
          write.documentKey === key &&
          (deleted || write.updatedAt <= meta.updatedAt)
        )
          queue.delete(write.key);
      const errors = (await store.result(
        tx.objectStore('syncErrors').index('scope').getAll(scope.key),
      )) as import('./errors').SyncError[];
      for (const error of errors) {
        if (
          error.entity === meta.kind &&
          error.documentId === meta.id &&
          error.revision <= meta.updatedAt &&
          error.state === 'unresolved'
        ) {
          tx.objectStore('syncErrors').put({ ...error, state: 'superseded' });
        }
      }
      updated = true;
    },
  );
  if (updated) store.changed();
  if (updated && !deleted && data.status === 'failed') {
    await recordError(
      new ApiError(
        typeof data.errorMessage === 'string'
          ? data.errorMessage
          : 'Processing failed',
        422,
        'PROCESSING_FAILED',
      ),
      {
        scope,
        entity: meta.kind,
        documentId: meta.id,
        operation: 'upload',
        phase: 'processing',
        operationId: `job:${key}`,
        revision: meta.updatedAt,
        savedLocally: true,
      },
    );
  }
}

async function pushScan(
  scope: Scope,
  context: RequestOptions,
  scan: PendingScan,
) {
  const binary = await store.get<{ files: Blob[] }>('blobs', scan.key);
  if (!binary)
    throw new DOMException('Saved scan files unavailable', 'NotFoundError');
  const files = binary.files.map(
    (blob, index) =>
      new File([blob], scan.filenames[index], { type: blob.type }),
  );
  // Complete is idempotent, including a response lost before the browser could acknowledge it.
  let completed = false;
  try {
    const response = await apiFetch<{ queued: boolean }>('/uploads/complete', {
      ...context,
      method: 'POST',
      body: { uploadId: scan.upload?.uploadId ?? scan.id },
    });
    completed = response.queued;
  } catch (error) {
    if (isQuotaRejection(error) || !(error instanceof ApiError) || ![400, 404, 409].includes(error.status))
      throw error;
  }
  if (!completed) {
    const session: UploadSession = {
      clientRequestId: scan.id,
      kind: scan.kind,
      uploadId: scan.upload?.uploadId ?? null,
      receiptId: scan.upload?.receiptId ?? null,
      recipeId: scan.upload?.recipeId ?? null,
      phase: 'presigning',
      ratio: null,
      sources: files.map((file, index) => ({
        file,
        status: scan.upload?.sources[index]?.uploaded ? 'uploaded' : 'pending',
        error: null,
        presign: scan.upload?.sources[index]?.sourceId
          ? {
              sourceId: scan.upload.sources[index].sourceId!,
              uploadUrl: '',
              storagePath: '',
              contentType: file.type,
              originalFilename: file.name,
              byteSize: file.size,
            }
          : null,
      })),
    };
    await uploadSources(files, scan.kind, {
      policy: await readCapturePolicy(scope),
      context: { userId: context.userId ?? null, shopId: scope.shopId },
      signal: context.signal,
      session,
      persistProgress: async (progress) => {
        await store.transaction(['scans'], (tx) => {
          context.signal?.throwIfAborted();
          tx.objectStore('scans').put({
            ...scan,
            upload: {
              uploadId: progress.uploadId,
              receiptId: progress.receiptId,
              recipeId: progress.recipeId,
              sources: progress.sources.map((source) => ({
                sourceId: source.presign?.sourceId ?? null,
                uploaded: source.status === 'uploaded',
              })),
            },
          } satisfies PendingScan);
        });
      },
    });
  }
  await store.removeScan(scan, context.signal);
}
