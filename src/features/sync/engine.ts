import { z } from 'zod'
import { quotaRejection } from '@/features/billing/usage'
import { resolveRecipePreviewPhotoId } from '@/features/recipes/photoModel'
import {
  recipePhotoBlobKey,
  stagePendingRecipePhoto,
} from '@/features/recipes/recipePhotosApi'
import type { RecipePhoto } from '@/features/recipes/types'
import { readCapturePolicy } from '@/features/shops/uploadPolicy'
import {
  type UploadSession,
  UploadSourcesError,
  uploadSources,
} from '@/features/uploads/uploadSources'
import {
  ApiError,
  browserLocks,
  type RequestOptions,
  requestScopeSignal,
} from '@/lib/api'
import { apiFetchJson } from '@/lib/apiResponse'
import {
  recordDocumentConfirmation,
  recordMutationOutcome,
  reportSyncEvent,
} from '@/lib/telemetry'

function reportVerifyMutation(
  write: PendingWrite,
  documentId: string | null | undefined,
  startedAt: number,
  result: { conflicted: boolean } | { error: unknown },
): void {
  if (write.operation !== 'verify') return
  const isOrder = write.path.startsWith('/orders/')
  const isReceipt = write.path.startsWith('/receipts/')
  if (!isOrder && !isReceipt) return
  const operation = isOrder ? 'order.deliver' : 'inventory.change'
  const orderId = isOrder ? (documentId ?? undefined) : undefined
  const durationMs = Date.now() - startedAt
  if ('conflicted' in result) {
    recordMutationOutcome({
      operation,
      stage: result.conflicted ? 'rejected' : 'confirmed',
      outcome: result.conflicted ? 'rejected' : 'succeeded',
      mutationId: write.id,
      orderId,
      durationMs,
    })
    return
  }
  const { error } = result
  const isRejected =
    error instanceof ApiError && error.status >= 400 && error.status < 500
  recordMutationOutcome({
    operation,
    stage: isRejected ? 'rejected' : 'failed',
    outcome: isRejected ? 'rejected' : 'failed',
    mutationId: write.id,
    orderId,
    diagnosticId: error instanceof ApiError ? error.diagnosticId : undefined,
    httpStatus: error instanceof ApiError ? error.status : undefined,
    durationMs,
  })
}

import {
  type DocumentChange as Meta,
  readChanges,
  type SyncCheckpoint,
} from './changes'
import {
  fetchSyncJson,
  reportSyncFailure,
  SyncReconciliationError,
  SyncStorageError,
  syncStorageFailure,
} from './diagnostics'
import {
  type ErrorContext,
  errorsFor,
  isPermissionDenial,
  pruneErrors,
  readErrorStates,
  recordError,
  resolveErrors,
  type SyncError,
  writeContext,
} from './errors'
import {
  extractGalleryPatch,
  isGalleryFullError,
  readPhotos,
  recordBlockedGalleryUpload,
} from './galleryStorage'
import { mergeDraft } from './merge'
import { rebaseBody } from './rebaseBody'
import { documentDataSchema } from './responseSchemas'
import * as store from './store'
import {
  type DocumentData,
  documentKey,
  type LocalDocument,
  type PendingPull,
  type PendingScan,
  type PendingWrite,
  type Scope,
} from './types'

const galleryPushSchema = z.looseObject({
  syncConflict: z.boolean().optional(),
  recipe: z.record(z.string(), z.unknown()).optional(),
})

type PullBatch = { toPull: Meta[]; checkpoint: SyncCheckpoint }
const plural = { receipt: 'receipts', recipe: 'recipes', order: 'orders' }
const running = new Map<string, Promise<void>>()
const queued = new Map<string, Promise<void>>()
const rerun = new Set<string>()
export const syncActivity = new Map<
  string,
  {
    running: boolean
    entity: string
    operation: string
    message: string
    completedAt?: number
  }
>()
const authenticatedSessions = new Map<string, string | null | undefined>()

export function syncDocuments(
  scope: Scope,
  context: RequestOptions,
  options: {
    force?: boolean
    sessionId?: string | null
    queueIfRunning?: boolean
    retryQuotaOperationId?: string
  } = {},
): Promise<void> {
  if (
    context.userId !== scope.userId ||
    context.shopId !== scope.shopId ||
    scope.key !== `${scope.userId}:${scope.shopId}`
  ) {
    return Promise.reject(
      new DOMException(
        'The queue belongs to a different account or shop',
        'AbortError',
      ),
    )
  }
  if (!navigator.onLine) {
    reportSyncEvent({
      operation: 'browser.sync',
      outcome: 'deferred',
      owner: 'browser',
      reason: 'offline',
    })
    return Promise.resolve()
  }
  let signal: AbortSignal | undefined
  try {
    signal = requestScopeSignal(scope.userId, scope.shopId, context.signal)
    signal?.throwIfAborted()
  } catch (error) {
    return Promise.reject(
      error instanceof Error
        ? error
        : new Error('Sync canceled', { cause: error }),
    )
  }
  const previous = running.get(scope.key)
  if (previous) {
    if (options.retryQuotaOperationId) {
      return previous
        .catch(() => undefined)
        .then(() => syncDocuments(scope, { ...context, signal }, options))
    }
    if (!options.queueIfRunning) return previous
    const pending = queued.get(scope.key)
    if (pending) return pending

    const next = previous
      .catch(() => undefined)
      .then(() => {
        queued.delete(scope.key)
        return syncDocuments(scope, { ...context, signal }, options)
      })
    queued.set(scope.key, next)
    return next
  }
  const sessionId = options.sessionId ?? context.userId
  const reauthenticated =
    !authenticatedSessions.has(scope.key) ||
    authenticatedSessions.get(scope.key) !== sessionId
  authenticatedSessions.set(scope.key, sessionId)
  const run = (async () => {
    const syncRunId = crypto.randomUUID()
    let retryQuotaOperationId = options.retryQuotaOperationId
    do {
      await synchronize(
        scope,
        { userId: context.userId, shopId: context.shopId, signal, syncRunId },
        options.force ?? false,
        reauthenticated,
        retryQuotaOperationId,
      )
      retryQuotaOperationId = undefined
    } while (rerun.delete(scope.key))
  })().finally(() => {
    running.delete(scope.key)
    const activity = syncActivity.get(scope.key)
    if (activity) syncActivity.set(scope.key, { ...activity, running: false })
    store.changed()
  })
  running.set(scope.key, run)
  return run
}

async function synchronize(
  scope: Scope,
  context: RequestOptions,
  force: boolean,
  reauthenticated: boolean,
  retryQuotaOperationId?: string,
) {
  if (!navigator.onLine) {
    reportSyncEvent({
      operation: 'browser.sync',
      outcome: 'deferred',
      owner: 'browser',
      reason: 'offline',
      syncRunId: context.syncRunId,
    })
    return
  }
  const perform = () =>
    transfer(scope, context, force, reauthenticated, retryQuotaOperationId)
  const locks = browserLocks()
  if (locks) await locks.request(`neuton-sync:${scope.key}`, perform)
  else await perform()
}

function reportAttemptFailure(
  error: unknown,
  identity: ErrorContext,
  syncRunId?: string,
) {
  const operation = {
    'metadata-check': 'browser.sync.changes',
    push: 'browser.sync.mutation',
    pull: 'browser.sync.pull',
    'local-persistence': 'browser.sync.persistence',
    completion: undefined,
    presign: undefined,
    'storage-put': undefined,
    processing: undefined,
  } as const
  const name = operation[identity.phase]
  if (!name) return
  const mutationId = identity.savedLocally ? identity.operationId : undefined
  return reportSyncFailure(
    error,
    { operation: name, syncRunId, mutationId },
    identity.phase === 'local-persistence',
  )
}

async function recordPersistenceFailure(
  error: unknown,
  metadata: ErrorContext,
  context: RequestOptions,
) {
  const persistence: ErrorContext = { ...metadata, phase: 'local-persistence' }
  const diagnosticId = reportAttemptFailure(
    error,
    persistence,
    context.syncRunId,
  )
  if (!context.signal?.aborted || diagnosticId) {
    await recordError(error, persistence, diagnosticId)
  }
}

function projectCommittedGallery(
  current: LocalDocument,
  committedRecipe: Record<string, unknown> | undefined,
): Pick<LocalDocument, 'data' | 'serverData' | 'blockedGallery'> {
  const photoFields = (data: DocumentData) => {
    if (!committedRecipe) return data
    return {
      ...data,
      photos: committedRecipe.photos ?? data.photos,
      previewPhotoId: committedRecipe.previewPhotoId ?? null,
    }
  }
  const data = photoFields(current.data)
  const serverData = current.serverData && photoFields(current.serverData)
  let blockedGallery = current.blockedGallery
  if (blockedGallery) {
    const committedPhotos = readPhotos(committedRecipe)
    const committedIds = new Set(committedPhotos.map((photo) => photo.id))
    if (
      blockedGallery.addPhotoIds.length > 0 &&
      blockedGallery.addPhotoIds.every((photoId) => committedIds.has(photoId))
    ) {
      blockedGallery = undefined
    }
  }
  return {
    data,
    serverData,
    blockedGallery,
  }
}

async function transfer(
  scope: Scope,
  context: RequestOptions,
  force: boolean,
  reauthenticated: boolean,
  retryQuotaOperationId?: string,
) {
  context.signal?.throwIfAborted()
  const failures: unknown[] = []
  let lastSuccess: ReturnType<typeof syncActivity.get>
  let authenticationFailed = false
  const metadata: ErrorContext = {
    scope,
    entity: 'sync',
    documentId: null,
    operation: 'metadata-check',
    phase: 'metadata-check',
    operationId: 'metadata',
    revision: 0,
  }
  const existing = await errorsFor(scope.key)
  if (
    existing.some(
      (row) => row.state === 'unresolved' && row.category === 'session_expired',
    ) &&
    !reauthenticated &&
    !force
  )
    return
  function shouldDeferAttempt(identity: ErrorContext, blocked: SyncError[]) {
    if (identity.operationId === retryQuotaOperationId) return false
    if (blocked.some((row) => row.category === 'quota_exceeded')) return true
    return (
      !force &&
      blocked.some(
        (row) =>
          !(reauthenticated && row.category === 'session_expired') &&
          (!row.retryable || (row.nextRetryAt ?? 0) > Date.now()),
      )
    )
  }

  async function recordAttemptFailure(
    error: unknown,
    identity: ErrorContext,
    rejectWork: ((signal?: AbortSignal) => Promise<void>) | undefined,
  ) {
    if (
      (error instanceof Error || error instanceof DOMException) &&
      error.name === 'AbortError'
    ) {
      return false
    }
    const upload = error instanceof UploadSourcesError ? error : null
    const denied =
      isPermissionDenial(error) ||
      upload?.failures.some(
        ({ phase, error }) =>
          (phase === 'presign' || phase === 'completion') &&
          isPermissionDenial(error),
      )
    let currentSignal = context.signal
    if (denied && rejectWork) {
      try {
        currentSignal = requestScopeSignal(scope.userId, scope.shopId)
      } catch {
        failures.push(error)
        return false
      }
    }
    if (upload?.failures.length) {
      for (const failure of upload.failures)
        await recordError(failure.error, {
          ...identity,
          phase: failure.phase,
          sourceIndex: failure.sourceIndex,
          sourceId: failure.sourceId,
        })
    } else {
      const diagnosticId = reportAttemptFailure(
        error,
        identity,
        context.syncRunId,
      )
      await recordError(upload?.cause ?? error, identity, diagnosticId)
    }
    if (denied && rejectWork) await rejectWork(currentSignal)
    if (
      (error instanceof ApiError && error.status === 401) ||
      (upload?.cause instanceof ApiError && upload.cause.status === 401)
    ) {
      authenticationFailed = true
    }
    failures.push(error instanceof SyncStorageError ? error.cause : error)
    return false
  }

  const attempt = async (
    identity: ErrorContext,
    work: () => Promise<void>,
    {
      notify = true,
      rejectWork,
    }: {
      notify?: boolean
      rejectWork?: (signal?: AbortSignal) => Promise<void>
    } = {},
  ) => {
    if (authenticationFailed) return false
    context.signal?.throwIfAborted()
    const blocked = (await errorsFor(scope.key)).filter(
      (row) =>
        row.state === 'unresolved' &&
        row.operationId === identity.operationId &&
        row.revision === identity.revision,
    )
    if (
      rejectWork &&
      blocked.some(
        (row) =>
          row.category === 'permission_denied' && row.phase !== 'storage-put',
      )
    ) {
      await rejectWork(context.signal)
      return false
    }
    if (shouldDeferAttempt(identity, blocked)) return false
    if (notify) {
      syncActivity.set(scope.key, {
        running: true,
        entity: identity.entity,
        operation: identity.operation,
        message: 'In progress',
      })
      store.changed()
    }
    try {
      context.signal?.throwIfAborted()
      await work()
      await resolveErrors(identity)
      if (notify) {
        lastSuccess = {
          running: true,
          entity: identity.entity,
          operation: identity.operation,
          message:
            identity.operation === 'upload'
              ? 'Upload succeeded'
              : 'Sync succeeded',
          completedAt: Date.now(),
        }
        syncActivity.set(scope.key, lastSuccess)
      }
      return true
    } catch (error) {
      return recordAttemptFailure(error, identity, rejectWork)
    }
  }
  async function pushPendingWrites() {
    const pending = (await store.writes(scope.key)).sort(
      (a, b) => a.updatedAt - b.updatedAt,
    )
    let attemptedWrite = false
    let acknowledged = false
    const failedDocuments = new Set<string>()
    const unconfirmedArchives = new Map<string, number>()
    for (const write of pending) {
      const document = await store.getDocument(write.documentKey)
      if (
        document?.conflicts?.length ||
        document?.remoteDeleted ||
        failedDocuments.has(write.documentKey)
      )
        continue
      const identity = writeContext(scope, write)
      const confirmation =
        write.operation === 'verify' &&
        (identity.entity === 'receipt' || identity.entity === 'recipe') &&
        identity.documentId
          ? {
              kind: identity.entity,
              documentId: identity.documentId,
              actionId: write.id,
            }
          : null
      const outcome: { galleryFullError?: ApiError; conflicted: boolean } = {
        conflicted: false,
      }
      let committedRecipe: Record<string, unknown> | undefined
      const galleryPatch =
        write.operation === 'gallery' ? extractGalleryPatch(write.body) : null
      const pushed = await attempt(
        identity,
        async () => {
          attemptedWrite = true
          if (write.operation === 'gallery' && galleryPatch && document) {
            for (const photoId of galleryPatch.addPhotoIds) {
              await stagePendingRecipePhoto(
                scope,
                document.id,
                photoId,
                context,
              )
            }
            if (!write.attempted) {
              await store.transaction(['writes'], (tx) => {
                context.signal?.throwIfAborted()
                tx.objectStore('writes').put({
                  ...write,
                  attempted: true,
                } satisfies PendingWrite)
              })
            }
          }
          const startedAt = Date.now()
          try {
            const response = await fetchSyncJson(
              write.path,
              {
                ...context,
                method: write.method,
                body: write.body,
                sync: {
                  id: write.id,
                  updatedAt: write.updatedAt,
                  baseVersion: write.baseVersion,
                },
              },
              galleryPushSchema,
            )
            outcome.conflicted = response.syncConflict === true
            committedRecipe = response.recipe
            reportSyncEvent({
              operation: 'browser.sync.mutation',
              owner: 'http',
              outcome: outcome.conflicted ? 'failed' : 'succeeded',
              reason: outcome.conflicted ? 'conflict' : 'none',
              syncRunId: context.syncRunId,
              mutationId: write.id,
            })
            if (confirmation) {
              recordDocumentConfirmation(confirmation, startedAt, {
                status:
                  confirmation.kind === 'receipt'
                    ? response.status
                    : response.recipe?.status,
                conflicted: outcome.conflicted,
              })
            }
            reportVerifyMutation(write, identity.documentId, startedAt, {
              conflicted: outcome.conflicted,
            })
          } catch (error) {
            if (confirmation) {
              recordDocumentConfirmation(confirmation, startedAt, { error })
            }
            reportVerifyMutation(write, identity.documentId, startedAt, {
              error,
            })
            if (
              write.operation === 'gallery' &&
              error instanceof ApiError &&
              isGalleryFullError(error)
            ) {
              outcome.galleryFullError = error
            }
            throw error
          }
        },
        { rejectWork: (signal) => store.rejectDocumentWrite(write, signal) },
      )
      if (outcome.galleryFullError) {
        await recordBlockedGalleryUpload(scope, write, outcome.galleryFullError)
        rerun.add(scope.key)
        continue
      }
      if (outcome.conflicted || !pushed) {
        failedDocuments.add(write.documentKey)
        if (!pushed && write.operation === 'archive') {
          unconfirmedArchives.set(write.documentKey, write.updatedAt)
        }
        continue
      }
      const saved = await attempt(
        { ...identity, phase: 'local-persistence' },
        async () => {
          await store.transaction(
            ['writes', 'documents', 'pulls', 'blobs'],
            async (tx) => {
              const current = await store.readDocument(
                tx.objectStore('documents'),
                write.documentKey,
              )
              context.signal?.throwIfAborted()
              if (current) {
                const latestWrite = current.updatedAt === write.updatedAt
                const { data, serverData, blockedGallery } =
                  write.operation === 'gallery'
                    ? projectCommittedGallery(current, committedRecipe)
                    : current
                tx.objectStore('documents').put({
                  ...current,
                  data,
                  serverData,
                  blockedGallery,
                  serverVersion: write.updatedAt,
                  ...(latestWrite
                    ? { syncStatus: 'synced', lastSyncedAt: Date.now() }
                    : {}),
                })
                if (write.operation === 'gallery' && galleryPatch) {
                  for (const photoId of galleryPatch.addPhotoIds) {
                    tx.objectStore('blobs').delete(
                      recipePhotoBlobKey(scope.key, current.id, photoId),
                    )
                  }
                }
              }
              if (
                current?.kind === 'recipe' &&
                !current.deleted &&
                write.method === 'PATCH'
              ) {
                tx.objectStore('pulls').put({
                  key: current.key,
                  scope: scope.key,
                  kind: current.kind,
                  id: current.id,
                  updatedAt: write.updatedAt,
                } satisfies PendingPull)
              }
              tx.objectStore('writes').delete(write.key)
            },
          )
        },
      )
      if (!saved) {
        failedDocuments.add(write.documentKey)
        continue
      }
      acknowledged = true
    }
    return { attemptedWrite, acknowledged, unconfirmedArchives }
  }

  async function queuePulls(documents: Meta[]) {
    await store.transaction(['pulls', 'documents'], async (tx) => {
      context.signal?.throwIfAborted()
      for (const meta of documents) {
        const key = documentKey(scope, meta.kind, meta.id)
        tx.objectStore('pulls').put({
          ...meta,
          key,
          scope: scope.key,
        } satisfies PendingPull)
        const current = await store.readDocument(
          tx.objectStore('documents'),
          key,
        )
        context.signal?.throwIfAborted()
        if (
          current &&
          current.syncStatus !== 'pending-push' &&
          current.serverVersion !== undefined &&
          current.serverVersion <= meta.updatedAt
        ) {
          tx.objectStore('documents').put({
            ...current,
            syncStatus: 'pending-pull',
          })
        }
      }
    })
  }

  async function applyPendingPulls(
    unconfirmedArchives: ReadonlyMap<string, number>,
  ) {
    let pullsComplete = true
    for (const meta of await store.pulls(scope.key)) {
      if (
        !meta.deleted &&
        unconfirmedArchives.get(meta.key) === meta.updatedAt
      ) {
        pullsComplete = false
        continue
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
      )
      if (!applied) pullsComplete = false
    }
    return pullsComplete
  }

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
      }
      await attempt(identity, () => pushScan(scope, context, scan), {
        rejectWork: (signal) => store.rejectScan(scan, signal),
      })
    }
    const settings = await store.get(
      'settings',
      scope.key,
      z.object({
        checkpoint: z
          .object({ cursor: z.string(), accessKey: z.string() })
          .optional(),
      }),
    )
    const checkpoint = settings?.checkpoint
    const findPulls = async (): Promise<PullBatch> => {
      const result = await readChanges(scope, context, checkpoint)
      const toPull: Meta[] = []
      for (const meta of result.documents) {
        const key = documentKey(scope, meta.kind, meta.id)
        const local = await store.getDocument(key).catch(syncStorageFailure)
        if (
          !local ||
          local.localOnly ||
          result.refreshAll ||
          Boolean(meta.deleted) !== local.deleted ||
          meta.updatedAt !== local.serverVersion
        ) {
          toPull.push(meta)
        }
      }
      return { toPull, checkpoint: result.checkpoint }
    }
    let pulls: PullBatch | undefined
    await attempt(
      metadata,
      async () => {
        pulls = await findPulls()
      },
      { notify: false },
    )
    if (!pulls) {
      if (failures.length) throw failures[0]
      return
    }
    const { attemptedWrite, acknowledged, unconfirmedArchives } =
      await pushPendingWrites()
    let final = pulls
    if (attemptedWrite) {
      const checked = await attempt(
        metadata,
        async () => {
          final = await findPulls()
        },
        { notify: false },
      )
      if (!checked) {
        if (failures.length) throw failures[0]
        return
      }
    }
    if (final.toPull.length) await queuePulls(final.toPull)
    const pullsComplete = await applyPendingPulls(unconfirmedArchives)
    if (
      pullsComplete &&
      (checkpoint?.cursor !== final.checkpoint.cursor ||
        checkpoint.accessKey !== final.checkpoint.accessKey)
    ) {
      await store.transaction(['settings'], (tx) => {
        context.signal?.throwIfAborted()
        tx.objectStore('settings').put({
          key: scope.key,
          scope: scope.key,
          initialized: true,
          checkpoint: final.checkpoint,
        })
      })
      reportSyncEvent({
        operation: 'browser.sync.persistence',
        owner: 'browser',
        outcome: 'succeeded',
        reason: 'none',
        syncRunId: context.syncRunId,
      })
    }
    if (lastSuccess) syncActivity.set(scope.key, lastSuccess)
    if (acknowledged) store.changed()
    await pruneErrors(scope.key)
  } catch (error) {
    if (!failures.includes(error))
      await recordPersistenceFailure(error, metadata, context)
    throw error
  }
  if (failures.length) throw failures[0]
}

function rebasePulledWrites(
  queue: IDBObjectStore,
  pending: PendingWrite[],
  mergedData: DocumentData,
  serverVersion: number,
  localVersion: number,
): number {
  let revision = Math.max(Date.now(), serverVersion + 1, localVersion + 1)
  let baseVersion = serverVersion
  for (const write of pending.sort((a, b) => a.updatedAt - b.updatedAt)) {
    const body =
      write.operation === 'gallery'
        ? write.body
        : rebaseBody(write.body, mergedData)
    queue.delete(write.key)
    const id = crypto.randomUUID()
    queue.put({
      ...write,
      key: id,
      id,
      body,
      updatedAt: revision,
      baseVersion,
      attempted: false,
    })
    baseVersion = revision++
  }
  return revision - 1
}

function replayPendingGallery(
  localData: DocumentData,
  data: DocumentData,
  incomingPhotos: RecipePhoto[],
  pending: PendingWrite[],
) {
  const localPhotosById = new Map(
    readPhotos(localData).map((photo) => [photo.id, photo]),
  )
  let projectedPhotos = [...incomingPhotos]
  let projectedPreview =
    typeof data.previewPhotoId === 'string' ? data.previewPhotoId : null
  for (const write of pending
    .filter((row) => row.operation === 'gallery')
    .sort((a, b) => a.updatedAt - b.updatedAt)) {
    const patch = extractGalleryPatch(write.body)
    if (!patch) continue
    const removeSet = new Set(patch.removePhotoIds)
    projectedPhotos = projectedPhotos.filter(
      (photo) => !removeSet.has(photo.id),
    )
    for (const addId of patch.addPhotoIds) {
      if (projectedPhotos.some((photo) => photo.id === addId)) continue
      const localMeta = localPhotosById.get(addId)
      if (localMeta) {
        projectedPhotos.push(localMeta)
      }
    }
    projectedPhotos = projectedPhotos.map((photo, index) => ({
      ...photo,
      position: index,
    }))
    const previewCandidate =
      patch.previewPhotoId !== undefined
        ? patch.previewPhotoId
        : projectedPreview
    projectedPreview = resolveRecipePreviewPhotoId(
      projectedPhotos,
      previewCandidate,
    )
  }
  return { projectedPhotos, projectedPreview }
}

async function pull(scope: Scope, context: RequestOptions, meta: Meta) {
  const key = documentKey(scope, meta.kind, meta.id)
  const before = await store.getDocument(key).catch(syncStorageFailure)
  let data: DocumentData = before?.data ?? { id: meta.id }
  let deleted = Boolean(meta.deleted)
  if (!deleted) {
    try {
      const response = await fetchSyncJson(
        `/${plural[meta.kind]}/${meta.id}`,
        { ...context, syncSnapshot: true },
        z.looseObject({
          receipt: documentDataSchema.optional(),
          recipe: documentDataSchema.optional(),
          order: documentDataSchema.optional(),
          syncVersion: z.number().optional(),
        }),
      )
      const snapshot = response[meta.kind]
      if (!snapshot)
        throw new SyncReconciliationError(
          'Sync response is missing the document',
        )
      data = snapshot
      if (response.syncVersion !== undefined)
        meta = { ...meta, updatedAt: response.syncVersion }
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) deleted = true
      else throw error
    }
  }
  function discardAppliedGalleryWrites(
    tx: IDBTransaction,
    allPending: PendingWrite[],
    incomingPhotoIds: ReadonlySet<string>,
  ): PendingWrite[] {
    if (deleted) return allPending
    const blobs = tx.objectStore('blobs')
    const pending: PendingWrite[] = []
    for (const write of allPending) {
      if (write.operation === 'gallery') {
        const patch = extractGalleryPatch(write.body)
        if (
          patch?.addPhotoIds.every((photoId) =>
            incomingPhotoIds.has(photoId),
          ) &&
          patch.removePhotoIds.every(
            (photoId) => !incomingPhotoIds.has(photoId),
          ) &&
          (patch.previewPhotoId === undefined ||
            data.previewPhotoId === patch.previewPhotoId)
        ) {
          tx.objectStore('writes').delete(write.key)
          for (const photoId of patch.addPhotoIds) {
            blobs.delete(recipePhotoBlobKey(scope.key, meta.id, photoId))
          }
          continue
        }
      }
      pending.push(write)
    }
    return pending
  }

  function clearAppliedBlockedGallery(
    blobs: IDBObjectStore,
    blockedGallery: LocalDocument['blockedGallery'],
    incomingPhotoIds: ReadonlySet<string>,
  ): LocalDocument['blockedGallery'] {
    if (
      blockedGallery &&
      !deleted &&
      blockedGallery.addPhotoIds.length > 0 &&
      blockedGallery.addPhotoIds.every((photoId) =>
        incomingPhotoIds.has(photoId),
      )
    ) {
      for (const photoId of blockedGallery.addPhotoIds) {
        blobs.delete(recipePhotoBlobKey(scope.key, meta.id, photoId))
      }
      return undefined
    }
    return blockedGallery
  }

  function applyPulledDraft(
    tx: IDBTransaction,
    current: LocalDocument,
    pending: PendingWrite[],
    incomingPhotos: RecipePhoto[],
    nextBlockedGallery: LocalDocument['blockedGallery'],
  ) {
    const hasPendingGallery = pending.some(
      (write) => write.operation === 'gallery',
    )
    const base = current.serverData
    const merged = base
      ? mergeDraft(base, current.data, data)
      : { data: current.data, conflicts: ['$document'] }
    const conflicts = new Set([
      ...(current.conflicts ?? []),
      ...merged.conflicts.filter((field) => {
        if (field === 'updatedAt') return false
        if (
          hasPendingGallery &&
          (field === 'photos' || field === 'previewPhotoId')
        ) {
          return false
        }
        return true
      }),
    ])
    if (deleted) conflicts.add('$deleted')
    if (
      pending.some(
        (write) => write.operation !== 'edit' && write.operation !== 'gallery',
      )
    ) {
      conflicts.add('$document')
    }
    if (hasPendingGallery && !deleted) {
      const { projectedPhotos, projectedPreview } = replayPendingGallery(
        current.data,
        data,
        incomingPhotos,
        pending,
      )
      merged.data = {
        ...merged.data,
        photos: projectedPhotos,
        previewPhotoId: projectedPreview,
      }
    }
    let rebasedVersion = current.updatedAt
    if (!conflicts.size && current.serverVersion !== meta.updatedAt) {
      rebasedVersion = rebasePulledWrites(
        tx.objectStore('writes'),
        pending,
        merged.data,
        meta.updatedAt,
        current.updatedAt,
      )
      rerun.add(scope.key)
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
    }
    tx.objectStore('documents').put(
      draft.kind === 'order' ? store.projectStoredOrder(draft) : draft,
    )
  }

  async function settlePulledSnapshot(
    tx: IDBTransaction,
    writes: PendingWrite[],
  ) {
    const queue = tx.objectStore('writes')
    for (const write of writes)
      if (
        write.documentKey === key &&
        (deleted || write.updatedAt <= meta.updatedAt)
      )
        queue.delete(write.key)
    const errors = await readErrorStates(
      tx.objectStore('syncErrors'),
      scope.key,
    )
    for (const error of errors) {
      if (
        error.entity === meta.kind &&
        error.documentId === meta.id &&
        error.revision <= meta.updatedAt &&
        error.state === 'unresolved'
      ) {
        tx.objectStore('syncErrors').put({ ...error, state: 'superseded' })
      }
    }
  }

  const saving = store.transaction(
    ['documents', 'writes', 'pulls', 'syncErrors', 'blobs'],
    async (tx) => {
      const docs = tx.objectStore('documents')
      const blobs = tx.objectStore('blobs')
      const current = await store.readDocument(docs, key)
      tx.objectStore('pulls').delete(key)
      const placeholder = current?.localOnly === true
      const writes = await store.readPendingWrites(
        tx.objectStore('writes'),
        scope.key,
      )
      context.signal?.throwIfAborted()
      const incomingPhotos = readPhotos(data)
      const incomingPhotoIds = new Set(incomingPhotos.map((photo) => photo.id))
      const allPending = writes.filter((write) => write.documentKey === key)

      const pending = discardAppliedGalleryWrites(
        tx,
        allPending,
        incomingPhotoIds,
      )
      const nextBlockedGallery = clearAppliedBlockedGallery(
        blobs,
        current?.blockedGallery,
        incomingPhotoIds,
      )

      if (current && pending.length) {
        applyPulledDraft(
          tx,
          current,
          pending,
          incomingPhotos,
          nextBlockedGallery,
        )
        return true
      }
      if (
        current &&
        current.serverVersion !== undefined &&
        !deleted &&
        current.serverVersion > meta.updatedAt
      ) {
        return false
      }
      if (
        placeholder &&
        !deleted &&
        (data.status === 'pending' || data.status === 'processing')
      )
        data = { ...current.data, ...data }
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
      }
      docs.put(
        snapshot.kind === 'order'
          ? store.projectStoredOrder(snapshot)
          : snapshot,
      )
      await settlePulledSnapshot(tx, writes)
      return true
    },
  )
  const updated = await saving.catch(syncStorageFailure)
  if (updated) store.changed()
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
    )
  }
}

async function pushScan(
  scope: Scope,
  context: RequestOptions,
  scan: PendingScan,
) {
  const binary = await store.getScanBlob(scan.key)
  if (!binary)
    throw new DOMException('Saved scan files unavailable', 'NotFoundError')
  const files = binary.files.map((blob, index) => {
    const filename = scan.filenames.at(index)
    if (filename === undefined) {
      throw new DOMException('Saved scan files unavailable', 'NotFoundError')
    }
    return new File([blob], filename, { type: blob.type })
  })
  let completed = false
  try {
    const response = await apiFetchJson(
      '/uploads/complete',
      {
        ...context,
        method: 'POST',
        body: { uploadId: scan.upload?.uploadId ?? scan.id },
      },
      z.looseObject({
        queued: z.boolean(),
      }),
    )
    completed = response.queued
  } catch (error) {
    if (
      quotaRejection(error) ||
      !(error instanceof ApiError) ||
      ![400, 404, 409].includes(error.status)
    )
      throw error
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
      sources: files.map((file, index) => {
        const upload = scan.upload?.sources[index]
        return {
          file,
          status: upload?.uploaded ? 'uploaded' : 'pending',
          error: null,
          presign: upload?.sourceId
            ? {
                sourceId: upload.sourceId,
                uploadUrl: '',
                storagePath: '',
                contentType: file.type,
                originalFilename: file.name,
                byteSize: file.size,
              }
            : null,
        }
      }),
    }
    await uploadSources(files, scan.kind, {
      policy: await readCapturePolicy(scope),
      context: { userId: context.userId ?? null, shopId: scope.shopId },
      signal: context.signal,
      session,
      persistProgress: async (progress) => {
        await store.transaction(['scans'], (tx) => {
          context.signal?.throwIfAborted()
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
          } satisfies PendingScan)
        })
      },
    })
  }
  await store.removeScan(scan, context.signal)
}
