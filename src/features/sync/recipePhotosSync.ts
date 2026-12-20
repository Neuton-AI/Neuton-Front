import { apiFetch, ApiError, requestScopeSignal, type RequestOptions } from '@/lib/api';
import type {
  Recipe,
  RecipeGalleryDraftSave,
  RecipeGalleryPatch,
  RecipePhoto,
  RecipeUpdate,
} from '@/features/recipes/types';
import {
  applyLocalGalleryDraft,
  resolveRecipePreviewPhotoId,
  sortRecipePhotos,
} from '@/features/recipes/photoModel';
import { recipePhotoBlobKey } from '@/features/recipes/recipePhotosApi';
import { readUploadPolicy } from '@/features/shops/uploadPolicy';
import { syncDocuments } from './engine';
import { optimisticRecipe } from './optimisticRecipe';
import * as store from './store';
import {
  recordError,
  supersedeLocalErrors,
  type ErrorContext,
  type SyncError,
} from './errors';
import {
  documentKey,
  scopeFor,
  type BlockedGalleryUpload,
  type DocumentData,
  type LocalDocument,
  type PendingWrite,
  type Scope,
  type StoredRecipePhotoBlob,
} from './types';

export function isGalleryFullError(error: unknown): error is ApiError {
  return error instanceof ApiError && error.status === 409 && error.code === 'RECIPE_GALLERY_FULL';
}

export function extractGalleryPatch(body: unknown): RecipeGalleryPatch | null {
  if (!body || typeof body !== 'object') return null;
  const gallery = (body as { gallery?: unknown }).gallery;
  if (!gallery || typeof gallery !== 'object') return null;
  const record = gallery as Record<string, unknown>;
  const addPhotoIds = Array.isArray(record.addPhotoIds)
    ? record.addPhotoIds.filter((id): id is string => typeof id === 'string')
    : [];
  const removePhotoIds = Array.isArray(record.removePhotoIds)
    ? record.removePhotoIds.filter((id): id is string => typeof id === 'string')
    : [];
  const previewPhotoId =
    record.previewPhotoId === null || typeof record.previewPhotoId === 'string'
      ? record.previewPhotoId
      : undefined;
  return { addPhotoIds, removePhotoIds, previewPhotoId };
}

function readPhotos(data: DocumentData | undefined): RecipePhoto[] {
  const photos = data?.photos;
  if (!Array.isArray(photos)) return [];
  return sortRecipePhotos(photos as RecipePhoto[]);
}

function readPreviewId(data: DocumentData | undefined): string | null {
  return typeof data?.previewPhotoId === 'string' ? data.previewPhotoId : null;
}

function localPhotoSaveFailure(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if ((error instanceof Error || error instanceof DOMException) && error.name === 'QuotaExceededError') {
    return 'Device storage is full. Free space and try saving again.';
  }
  return 'Could not save changes locally. Please try again.';
}

/**
 * Persists ordinary recipe edits and/or gallery photo changes together in one scoped
 * IndexedDB transaction. Ordinary edits and gallery changes use separate sync writes so a
 * blocked full-gallery upload never stalls ordinary recipe edits.
 */
export async function saveRecipeWithPhotos(
  recipeId: string,
  input: {
    recipePatch?: Partial<RecipeUpdate>;
    gallery?: RecipeGalleryDraftSave;
  },
  context: RequestOptions,
): Promise<{ recipe: Recipe }> {
  const scope = scopeFor(context.userId, context.shopId);
  const signal = requestScopeSignal(context.userId, context.shopId, context.signal);
  signal?.throwIfAborted();

  const key = documentKey(scope, 'recipe', recipeId);
  const hasRecipePatch =
    input.recipePatch !== undefined && Object.keys(input.recipePatch).length > 0;
  const galleryInput = input.gallery;
  const hasGalleryChange =
    galleryInput !== undefined &&
    (galleryInput.addPhotos.length > 0 ||
      galleryInput.removePhotoIds.length > 0 ||
      galleryInput.previewPhotoId !== undefined);

  if (galleryInput && galleryInput.addPhotos.length > 0) {
    const policy = await readUploadPolicy(scope);
    if (!policy) {
      throw new Error('Reconnect once to load your shop photo limit before uploading photos.');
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
  };

  let savedRecipe: Recipe | undefined;

  try {
    await store.transaction(['documents', 'writes', 'blobs'], async (tx) => {
      const docs = tx.objectStore('documents');
      const writesStore = tx.objectStore('writes');
      const blobsStore = tx.objectStore('blobs');

      const old = (await store.result(docs.get(key))) as LocalDocument | undefined;
      signal?.throwIfAborted();
      if (!old || old.deleted || old.localOnly || old.serverVersion === undefined) {
        throw new ApiError('Sync required', 422, 'SYNC_REQUIRED');
      }

      const allPending = (await store.result<PendingWrite[]>(
        writesStore.index('scope').getAll(scope.key),
      )).filter((write) => write.documentKey === key);
      signal?.throwIfAborted();

      let baseVersion = allPending.reduce(
        (latest, write) => Math.max(latest, write.updatedAt),
        old.serverVersion,
      );
      let nextVersion = Math.max(Date.now(), old.updatedAt + 1, baseVersion + 1);
      let nextData: DocumentData = { ...old.data };

      if (hasRecipePatch && input.recipePatch) {
        const cleanPatch = { ...input.recipePatch };
        delete cleanPatch.gallery;
        const editUpdatedAt = nextVersion;
        nextData = {
          ...optimisticRecipe(nextData, cleanPatch as Record<string, unknown>),
          ...cleanPatch,
          id: recipeId,
          updatedAt: new Date(editUpdatedAt).toISOString(),
        };
        const mutationId = crypto.randomUUID();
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
        } satisfies PendingWrite);
        baseVersion = editUpdatedAt;
        nextVersion = editUpdatedAt + 1;
      }

      if (hasGalleryChange && galleryInput) {
        const nowIso = new Date(nextVersion).toISOString();
        const existingPhotos = readPhotos(nextData);
        const existingPreviewId = readPreviewId(nextData);

        const projected = applyLocalGalleryDraft(
          existingPhotos,
          existingPreviewId,
          galleryInput,
          nowIso,
        );

        nextData = {
          ...nextData,
          photos: projected.photos,
          previewPhotoId: projected.previewPhotoId,
          updatedAt: nowIso,
        };

        for (const added of galleryInput.addPhotos) {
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
          } satisfies StoredRecipePhotoBlob);
        }

        // Coalesce with an unattempted pending gallery write if one exists, so offline
        // add-then-remove never wastes bandwidth or creates spurious capacity conflicts.
        const unattemptedGallery = allPending
          .filter((write) => write.operation === 'gallery' && !write.attempted)
          .sort((a, b) => b.updatedAt - a.updatedAt)[0];

        if (unattemptedGallery) {
          const prior = extractGalleryPatch(unattemptedGallery.body) ?? {
            addPhotoIds: [],
            removePhotoIds: [],
          };
          const removeSet = new Set(galleryInput.removePhotoIds);
          const nextAddIds = prior.addPhotoIds.filter((id) => !removeSet.has(id));
          for (const removedLocal of prior.addPhotoIds) {
            if (removeSet.has(removedLocal)) {
              blobsStore.delete(recipePhotoBlobKey(scope.key, recipeId, removedLocal));
            }
          }
          for (const added of galleryInput.addPhotos) {
            if (!nextAddIds.includes(added.id)) {
              nextAddIds.push(added.id);
            }
          }
          const priorAddSet = new Set(prior.addPhotoIds);
          const nextRemoveIds = [...prior.removePhotoIds];
          for (const removedId of galleryInput.removePhotoIds) {
            if (!priorAddSet.has(removedId) && !nextRemoveIds.includes(removedId)) {
              nextRemoveIds.push(removedId);
            }
          }

          let nextPreviewId = prior.previewPhotoId;
          if (galleryInput.previewPhotoId !== undefined) {
            nextPreviewId = galleryInput.previewPhotoId;
          } else if (nextPreviewId && removeSet.has(nextPreviewId)) {
            nextPreviewId = undefined;
          }

          writesStore.delete(unattemptedGallery.key);
          const hasRemainingChanges =
            nextAddIds.length > 0 ||
            nextRemoveIds.length > 0 ||
            nextPreviewId !== undefined;
          if (hasRemainingChanges) {
            const galleryPatch: RecipeGalleryPatch = {
              addPhotoIds: nextAddIds,
              removePhotoIds: nextRemoveIds,
              ...(nextPreviewId !== undefined ? { previewPhotoId: nextPreviewId } : {}),
            };
            const coalescedBase = hasRecipePatch ? baseVersion : unattemptedGallery.baseVersion;
            const coalescedId = crypto.randomUUID();
            writesStore.put({
              key: coalescedId,
              scope: scope.key,
              documentKey: key,
              id: coalescedId,
              updatedAt: nextVersion,
              path: `/recipes/${recipeId}`,
              method: 'PATCH',
              operation: 'gallery',
              body: { gallery: galleryPatch },
              baseVersion: coalescedBase,
            } satisfies PendingWrite);
          }
        } else {
          // Filter out removing any localOnly photo that was never on the server.
          const serverPhotoIds = new Set(readPhotos(old.serverData ?? old.data).map((p) => p.id));
          const serverRemoveIds = galleryInput.removePhotoIds.filter((id) => serverPhotoIds.has(id));
          for (const removedId of galleryInput.removePhotoIds) {
            if (!serverPhotoIds.has(removedId)) {
              blobsStore.delete(recipePhotoBlobKey(scope.key, recipeId, removedId));
            }
          }

          const galleryPatch: RecipeGalleryPatch = {
            addPhotoIds: galleryInput.addPhotos.map((photo) => photo.id),
            removePhotoIds: serverRemoveIds,
            ...(galleryInput.previewPhotoId !== undefined
              ? { previewPhotoId: galleryInput.previewPhotoId }
              : {}),
          };
          const hasDelta =
            galleryPatch.addPhotoIds.length > 0 ||
            galleryPatch.removePhotoIds.length > 0 ||
            galleryPatch.previewPhotoId !== undefined;
          if (hasDelta) {
            const mutationId = crypto.randomUUID();
            writesStore.put({
              key: mutationId,
              scope: scope.key,
              documentKey: key,
              id: mutationId,
              updatedAt: nextVersion,
              path: `/recipes/${recipeId}`,
              method: 'PATCH',
              operation: 'gallery',
              body: { gallery: galleryPatch },
              baseVersion,
            } satisfies PendingWrite);
          }
        }
      }

      const finalPendingCount = (await store.result<PendingWrite[]>(
        writesStore.index('scope').getAll(scope.key),
      )).filter((write) => write.documentKey === key).length;

      const updatedDoc: LocalDocument = {
        ...old,
        serverData: old.serverData ?? old.data,
        data: nextData,
        updatedAt: nextVersion,
        syncStatus: finalPendingCount > 0 ? 'pending-push' : 'synced',
      };
      docs.put(updatedDoc);
      savedRecipe = updatedDoc.data as unknown as Recipe;
    });
  } catch (error) {
    signal?.throwIfAborted();
    await recordError(error, identity);
    throw new Error(localPhotoSaveFailure(error));
  }

  await supersedeLocalErrors({ ...identity, revision: Date.now() });
  signal?.throwIfAborted();
  store.changed();
  void syncDocuments(scope, context).catch(() => undefined);
  return { recipe: savedRecipe! };
}

/**
 * Moves a gallery write rejected with 409 RECIPE_GALLERY_FULL into document.blockedGallery,
 * restoring the synced gallery while preserving ordinary edits and local photo blobs.
 */
export async function recordBlockedGalleryUpload(
  scope: Scope,
  write: PendingWrite,
  error: ApiError,
  options: { retryError?: string | null } = {},
): Promise<void> {
  const gallery = extractGalleryPatch(write.body);
  if (!gallery) return;
  const details = (error.details ?? {}) as { maxFiles?: number; currentCount?: number };

  await store.transaction(['documents', 'writes'], async (tx) => {
    const docs = tx.objectStore('documents');
    const writesStore = tx.objectStore('writes');

    const current = (await store.result(docs.get(write.documentKey))) as LocalDocument | undefined;
    writesStore.delete(write.key);
    if (!current) return;

    const remainingWrites = (await store.result<PendingWrite[]>(
      writesStore.index('scope').getAll(scope.key),
    ))
      .filter((row) => row.documentKey === write.documentKey)
      .sort((a, b) => a.updatedAt - b.updatedAt);

    // Rebase any ordinary pending writes queued after the blocked gallery write so they sync freely.
    if (remainingWrites.length > 0 && current.serverVersion !== undefined) {
      let nextBase = current.serverVersion;
      let nextRevision = Math.max(Date.now(), current.updatedAt + 1, nextBase + 1);
      for (const pendingWrite of remainingWrites) {
        if (pendingWrite.baseVersion !== nextBase) {
          writesStore.delete(pendingWrite.key);
          const rebasedId = crypto.randomUUID();
          writesStore.put({
            ...pendingWrite,
            key: rebasedId,
            id: rebasedId,
            baseVersion: nextBase,
            updatedAt: nextRevision,
            attempted: false,
          } satisfies PendingWrite);
          nextBase = nextRevision;
          nextRevision += 1;
        } else {
          nextBase = pendingWrite.updatedAt;
        }
      }
    }

    const syncedPhotos = readPhotos(current.serverData ?? current.data).filter((p) => !p.localOnly);
    const syncedPreview = resolveRecipePreviewPhotoId(
      syncedPhotos,
      readPreviewId(current.serverData ?? current.data),
    );

    const blockedGallery: BlockedGalleryUpload = {
      mutationId: write.id,
      addPhotoIds: gallery.addPhotoIds,
      removePhotoIds: gallery.removePhotoIds,
      previewPhotoId: gallery.previewPhotoId,
      maxFiles: typeof details.maxFiles === 'number' ? details.maxFiles : 5,
      currentCount: typeof details.currentCount === 'number' ? details.currentCount : syncedPhotos.length,
      detectedAt: current.blockedGallery?.detectedAt ?? Date.now(),
      retryError: options.retryError ?? null,
    };

    const nextDoc: LocalDocument = {
      ...current,
      data: {
        ...current.data,
        photos: syncedPhotos,
        previewPhotoId: syncedPreview,
      },
      blockedGallery,
      syncStatus: remainingWrites.length > 0 ? 'pending-push' : 'synced',
    };
    docs.put(nextDoc);
  });
  store.changed();
}

export async function retryBlockedGalleryUpload(
  scope: Scope,
  recipeId: string,
  context: RequestOptions,
): Promise<{ status: 'synced' | 'still_full' | 'failed'; message?: string }> {
  const key = documentKey(scope, 'recipe', recipeId);
  const current = await store.get<LocalDocument>('documents', key);
  const blocked = current?.blockedGallery;
  if (!current || !blocked) {
    return { status: 'synced' };
  }

  let mutationId = '';
  await store.transaction(['documents', 'writes', 'blobs', 'syncErrors'], async (tx) => {
    const docs = tx.objectStore('documents');
    const writesStore = tx.objectStore('writes');
    const blobsStore = tx.objectStore('blobs');
    const errorsStore = tx.objectStore('syncErrors');

    const latest = (await store.result(docs.get(key))) as LocalDocument | undefined;
    if (!latest?.blockedGallery || latest.serverVersion === undefined) return;

    const pendingForDoc = (await store.result<PendingWrite[]>(
      writesStore.index('scope').getAll(scope.key),
    )).filter((write) => write.documentKey === key);

    const baseVersion = pendingForDoc.reduce(
      (max, write) => Math.max(max, write.updatedAt),
      latest.serverVersion,
    );
    const updatedAt = Math.max(Date.now(), latest.updatedAt + 1, baseVersion + 1);
    const syncedPhotos = readPhotos(latest.serverData ?? latest.data).filter((p) => !p.localOnly);
    const syncedIds = new Set(syncedPhotos.map((p) => p.id));

    const addPhotoIds = latest.blockedGallery.addPhotoIds.filter((id) => !syncedIds.has(id));
    const localPreviewChoice =
      latest.blockedGallery.previewPhotoId &&
      (addPhotoIds.includes(latest.blockedGallery.previewPhotoId) ||
        syncedIds.has(latest.blockedGallery.previewPhotoId))
        ? latest.blockedGallery.previewPhotoId
        : undefined;

    const addedMetas: RecipePhoto[] = [];
    for (const photoId of addPhotoIds) {
      const storedBlob = (await store.result(
        blobsStore.get(recipePhotoBlobKey(scope.key, recipeId, photoId)),
      )) as StoredRecipePhotoBlob | undefined;
      if (storedBlob) {
        addedMetas.push({
          id: photoId,
          contentType: storedBlob.previewBlob ? storedBlob.previewBlob.type : storedBlob.contentType,
          width: storedBlob.width,
          height: storedBlob.height,
          byteSize: storedBlob.byteSize,
          position: syncedPhotos.length + addedMetas.length,
          createdAt: new Date(storedBlob.createdAt).toISOString(),
          localOnly: true,
          originalFilename: storedBlob.filename,
        });
      }
    }

    const nextPhotos = [...syncedPhotos, ...addedMetas].map((photo, index) => ({
      ...photo,
      position: index,
    }));
    const nextPreview = resolveRecipePreviewPhotoId(
      nextPhotos,
      localPreviewChoice ?? readPreviewId(latest.data),
    );

    mutationId = crypto.randomUUID();
    const galleryPatch: RecipeGalleryPatch = {
      addPhotoIds,
      removePhotoIds: [],
      ...(localPreviewChoice !== undefined ? { previewPhotoId: localPreviewChoice } : {}),
    };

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
    } satisfies PendingWrite);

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
    } satisfies LocalDocument);

    const existingErrors = (await store.result<SyncError[]>(
      errorsStore.index('scope').getAll(scope.key),
    )).filter(
      (row) =>
        row.state === 'unresolved' &&
        row.documentId === recipeId &&
        row.technical.code === 'RECIPE_GALLERY_FULL',
    );
    for (const err of existingErrors) {
      errorsStore.put({ ...err, state: 'superseded' });
    }
  });
  store.changed();

  try {
    await syncDocuments(scope, context, { force: true });
  } catch (error) {
    if (isGalleryFullError(error)) {
      await store.transaction(['documents'], async (tx) => {
        const docs = tx.objectStore('documents');
        const latest = (await store.result(docs.get(key))) as LocalDocument | undefined;
        if (!latest?.blockedGallery) return;
        docs.put({
          ...latest,
          blockedGallery: {
            ...latest.blockedGallery,
            retryError: 'Gallery is still full. Remove a photo before retrying.',
          },
        } satisfies LocalDocument);
      });
      store.changed();
      return {
        status: 'still_full',
        message: 'Gallery is still full. Remove a photo before retrying.',
      };
    }
    return {
      status: 'failed',
      message: error instanceof Error ? error.message : 'Retry failed.',
    };
  }

  const after = await store.get<LocalDocument>('documents', key);
  if (after?.blockedGallery) {
    await store.transaction(['documents'], async (tx) => {
      const docs = tx.objectStore('documents');
      const latest = (await store.result(docs.get(key))) as LocalDocument | undefined;
      if (!latest?.blockedGallery) return;
      docs.put({
        ...latest,
        blockedGallery: {
          ...latest.blockedGallery,
          retryError: 'Gallery is still full. Remove a photo before retrying.',
        },
      } satisfies LocalDocument);
    });
    store.changed();
    return {
      status: 'still_full',
      message: 'Gallery is still full. Remove a photo before retrying.',
    };
  }

  return { status: 'synced' };
}

/**
 * Reconciles an uncertain commit with the server before discarding uncommitted photo work.
 * Preserves ordinary recipe edits and removes abandoned local photo blobs and preview references.
 */
export async function abandonBlockedGalleryUpload(
  scope: Scope,
  recipeId: string,
  context: RequestOptions,
): Promise<{ outcome: 'reconciled' | 'abandoned' }> {
  const key = documentKey(scope, 'recipe', recipeId);
  const current = await store.get<LocalDocument>('documents', key);
  const blocked = current?.blockedGallery;
  if (!current || !blocked) {
    return { outcome: 'abandoned' };
  }

  let reconciledServerRecipe: DocumentData | null = null;
  let reconciledServerVersion: number | undefined;
  let alreadyCommitted = false;

  if (navigator.onLine) {
    try {
      const response = await apiFetch<{ recipe: DocumentData; syncVersion?: number }>(
        `/recipes/${recipeId}`,
        { ...context, syncSnapshot: true },
      );
      reconciledServerRecipe = response.recipe;
      reconciledServerVersion = response.syncVersion;
      const serverPhotoIds = new Set(readPhotos(response.recipe).map((photo) => photo.id));
      alreadyCommitted =
        blocked.addPhotoIds.length > 0 &&
        blocked.addPhotoIds.every((photoId) => serverPhotoIds.has(photoId));
    } catch {
      // If offline or snapshot fetch fails, proceed with local abandonment using cached serverData.
    }
  }

  await store.transaction(['documents', 'writes', 'blobs', 'syncErrors'], async (tx) => {
    const docs = tx.objectStore('documents');
    const writesStore = tx.objectStore('writes');
    const blobsStore = tx.objectStore('blobs');
    const errorsStore = tx.objectStore('syncErrors');

    const latest = (await store.result(docs.get(key))) as LocalDocument | undefined;
    if (!latest) return;

    const latestBlocked = latest.blockedGallery ?? blocked;
    for (const photoId of latestBlocked.addPhotoIds) {
      blobsStore.delete(recipePhotoBlobKey(scope.key, recipeId, photoId));
    }

    const pendingWrites = (await store.result<PendingWrite[]>(
      writesStore.index('scope').getAll(scope.key),
    )).filter((write) => write.documentKey === key);

    const serverBase = reconciledServerRecipe ?? latest.serverData;
    const serverSource = serverBase ?? latest.data;
    const syncedPhotos = readPhotos(serverSource).filter((photo) => !photo.localOnly);
    const syncedPreview = resolveRecipePreviewPhotoId(
      syncedPhotos,
      readPreviewId(serverSource),
    );

    // Keep all ordinary local edits intact while restoring gallery & preview from committed state.
    const nextData: DocumentData = {
      ...latest.data,
      photos: syncedPhotos,
      previewPhotoId: syncedPreview,
    };

    const nextServerData = reconciledServerRecipe ?? latest.serverData;
    const nextServerVersion = reconciledServerVersion ?? latest.serverVersion;

    docs.put({
      ...latest,
      data: nextData,
      serverData: nextServerData,
      serverVersion: nextServerVersion,
      blockedGallery: undefined,
      syncStatus: pendingWrites.length > 0 ? 'pending-push' : 'synced',
    } satisfies LocalDocument);

    const matchingErrors = (await store.result<SyncError[]>(
      errorsStore.index('scope').getAll(scope.key),
    )).filter(
      (row) =>
        row.state === 'unresolved' &&
        row.documentId === recipeId &&
        row.technical.code === 'RECIPE_GALLERY_FULL',
    );
    for (const err of matchingErrors) {
      errorsStore.put({ ...err, state: 'resolved' });
    }
  });

  store.changed();
  return { outcome: alreadyCommitted ? 'reconciled' : 'abandoned' };
}
