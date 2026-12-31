import { z } from 'zod'
import { quotaRejection, quotaRejectionMessage } from '@/features/billing/usage'
import { ApiError, parseDiagnosticId } from '@/lib/api'
import { SyncStorageError } from './diagnostics'
import * as store from './store'
import type { Kind, PendingWrite, Scope } from './types'

type Operation =
  | 'create'
  | 'edit'
  | 'gallery'
  | 'verify'
  | 'archive'
  | 'delete'
  | 'upload'
  | 'pull'
  | 'metadata-check'
export type ErrorContext = {
  scope: Scope
  entity: Kind | 'sync'
  documentId: string | null
  operation: Operation
  phase:
    | 'local-persistence'
    | 'metadata-check'
    | 'presign'
    | 'storage-put'
    | 'completion'
    | 'processing'
    | 'push'
    | 'pull'
  operationId: string
  revision: number
  sourceId?: string | null
  sourceIndex?: number | null
  savedLocally?: boolean
}
type Category =
  | 'session_expired'
  | 'permission_denied'
  | 'quota_exceeded'
  | 'validation'
  | 'conflict'
  | 'rate_limit'
  | 'network'
  | 'server'
  | 'storage'
  | 'missing_resource'
  | 'unknown'
type Recovery =
  | 'sign-in'
  | 'request-access'
  | 'review-usage'
  | 'review-document'
  | 'resolve-conflict'
  | 'retry'
  | 'export'
export type SyncError = Omit<ErrorContext, 'scope' | 'savedLocally'> & {
  savedLocally: boolean | null
  key: string
  scope: string
  userId: string
  shopId: string
  category: Category
  retryable: boolean
  recovery: Recovery
  messageKey: string
  message: string
  technical: {
    name: string
    message: string
    status: number | null
    code: string | null
    diagnosticId: string | null
  }
  firstOccurrence: number
  lastOccurrence: number
  attempts: number
  nextRetryAt: number | null
  state: 'unresolved' | 'resolved' | 'superseded'
}

const storedSyncErrorState = z.looseObject({
  technical: z.looseObject({ code: z.string().nullable() }),
  key: z.string(),
  entity: z.enum(['receipt', 'recipe', 'order', 'sync']),
  documentId: z.string().nullable(),
  operation: z.string(),
  operationId: z.string(),
  revision: z.number(),
  state: z.enum(['unresolved', 'resolved', 'superseded']),
})
const storedSyncError = storedSyncErrorState.extend({
  operation: z.enum([
    'create',
    'edit',
    'gallery',
    'verify',
    'archive',
    'delete',
    'upload',
    'pull',
    'metadata-check',
  ]),
  phase: z.enum([
    'local-persistence',
    'metadata-check',
    'presign',
    'storage-put',
    'completion',
    'processing',
    'push',
    'pull',
  ]),
  sourceId: z.string().nullish(),
  sourceIndex: z.number().nullish(),
  savedLocally: z.boolean().nullable(),
  scope: z.string(),
  userId: z.string(),
  shopId: z.string(),
  category: z.enum([
    'session_expired',
    'permission_denied',
    'quota_exceeded',
    'validation',
    'conflict',
    'rate_limit',
    'network',
    'server',
    'storage',
    'missing_resource',
    'unknown',
  ]),
  retryable: z.boolean(),
  recovery: z.enum([
    'sign-in',
    'request-access',
    'review-usage',
    'review-document',
    'resolve-conflict',
    'retry',
    'export',
  ]),
  messageKey: z.string(),
  message: z.string(),
  technical: z
    .object({
      name: z.string(),
      message: z.string(),
      status: z.number().nullable(),
      code: z.string().nullable(),
      diagnosticId: z.string().nullable().optional(),
    })
    .transform(({ diagnosticId, ...rest }) => ({
      ...rest,
      diagnosticId: parseDiagnosticId(diagnosticId) ?? null,
    })),
  firstOccurrence: z.number(),
  lastOccurrence: z.number(),
  attempts: z.number(),
  nextRetryAt: z.number().nullable(),
}) satisfies z.ZodType<SyncError>

export async function readErrorStates(
  storeObject: IDBObjectStore,
  scope: string,
) {
  return z
    .array(storedSyncErrorState)
    .parse(await store.result(storeObject.index('scope').getAll(scope)))
}

export function isPermissionDenial(error: unknown) {
  return error instanceof ApiError && error.status === 403
}

const policy: Record<
  Category,
  { message: string; recovery: Recovery; retryable: boolean }
> = {
  session_expired: {
    message: 'Session expired',
    recovery: 'sign-in',
    retryable: false,
  },
  permission_denied: {
    message: 'Permission denied',
    recovery: 'request-access',
    retryable: false,
  },
  quota_exceeded: {
    message: 'Shop limit reached',
    recovery: 'review-usage',
    retryable: false,
  },
  validation: {
    message: 'Review document',
    recovery: 'review-document',
    retryable: false,
  },
  conflict: {
    message: 'Resolve conflict',
    recovery: 'resolve-conflict',
    retryable: false,
  },
  rate_limit: { message: 'Sync delayed', recovery: 'retry', retryable: true },
  network: { message: 'Connection failed', recovery: 'retry', retryable: true },
  server: { message: 'Server unavailable', recovery: 'retry', retryable: true },
  storage: {
    message: 'Storage unavailable',
    recovery: 'export',
    retryable: false,
  },
  missing_resource: {
    message: 'Document unavailable',
    recovery: 'review-document',
    retryable: false,
  },
  unknown: { message: 'Sync failed', recovery: 'retry', retryable: true },
}
const approvedCodes: Record<string, string> = {
  SYNC_REQUIRED: 'Sync required',
  INVALID_ADDRESS: 'Invalid address',
  ADDRESS_OUT_OF_RANGE: 'Address unsupported',
  RECEIPT_ALREADY_VERIFIED: 'Already verified',
  INVALID_STATUS: 'Invalid status',
  UNSUPPORTED_CONTENT_TYPE: 'Unsupported format',
  FILE_TOO_LARGE: 'File oversized',
  PROCESSING_FAILED: 'Scan failed',
  RECIPE_GALLERY_FULL: 'Gallery full',
}

function redact(value: string): string {
  return value
    .replace(/https?:\/\/[^\s]+/gi, '[url]')
    .replace(/Bearer\s+\S+/gi, '[credential]')
    .replace(/\beyJ[\w-]+\.[\w-]+\.[\w-]+|\beyJ[\w-]+\.[\w-]+/g, '[credential]')
    .replace(
      /(?:token|password|secret|authorization|cookie|api[_-]?key)\s*[:=]\s*\S+/gi,
      '[credential]',
    )
    .replace(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi, '[email]')
    .replace(/\{[\s\S]*\}|"[^"]*"|'[^']*'/g, '[data]')
    .slice(0, 300)
}
const errorKey = (context: ErrorContext) =>
  JSON.stringify([
    context.scope.key,
    context.entity,
    context.documentId,
    context.operation,
    context.operationId,
    context.revision,
    context.phase,
    context.sourceIndex ?? null,
  ])

function classifySyncError(
  error: unknown,
  phase: ErrorContext['phase'],
  status: number | undefined,
  quotaRejected: boolean,
): Category {
  const name =
    error instanceof Error || error instanceof DOMException
      ? error.name
      : undefined
  if (
    (phase === 'local-persistence' && !(error instanceof ApiError)) ||
    error instanceof SyncStorageError ||
    (name !== undefined &&
      ['QuotaExceededError', 'InvalidStateError', 'NotFoundError'].includes(
        name,
      ))
  ) {
    return 'storage'
  }
  if (quotaRejected && status !== 401 && status !== 403) return 'quota_exceeded'
  switch (status) {
    case 401:
      return 'session_expired'
    case 403:
      return phase === 'storage-put' ? 'server' : 'permission_denied'
    case 409:
      return 'conflict'
    case 429:
      return 'rate_limit'
    case 404:
      return 'missing_resource'
    case 408:
      return 'network'
    case undefined:
      break
  }
  if (status !== undefined && status >= 400 && status < 500) return 'validation'
  if (status === 0 || error instanceof TypeError || name === 'TimeoutError') {
    return 'network'
  }
  if (status !== undefined && status >= 500) return 'server'
  return 'unknown'
}

function nextErrorRetryAt(
  now: number,
  attempts: number,
  retryAfterMs: number | undefined,
): number {
  const backoff = Math.min(300_000, 1000 * 2 ** Math.min(attempts, 8))
  return now + Math.max(backoff, retryAfterMs ?? 0)
}

export function normalizeError(
  error: unknown,
  context: ErrorContext,
  previous?: SyncError,
  browserDiagnosticId?: string,
): SyncError | null {
  if (
    (error instanceof Error || error instanceof DOMException) &&
    error.name === 'AbortError'
  )
    return null
  const api = error instanceof ApiError ? error : undefined
  const quota = quotaRejection(error)
  const status = api?.status
  const category = classifySyncError(
    error,
    context.phase,
    status,
    quota !== undefined,
  )
  const selected = policy[category]
  const now = Date.now()
  const attempts = (previous?.attempts ?? 0) + 1
  const approvedMessage = api?.code ? approvedCodes[api.code] : undefined
  const original = error instanceof SyncStorageError ? error.cause : error
  let message = selected.message
  if (quota) {
    message = quotaRejectionMessage(quota)
  } else if (
    approvedMessage &&
    (category === 'validation' || category === 'conflict')
  ) {
    message = approvedMessage
  } else if (
    (original instanceof Error || original instanceof DOMException) &&
    original.name === 'QuotaExceededError'
  ) {
    message = 'Storage full'
  }
  return {
    ...context,
    savedLocally: context.savedLocally ?? null,
    sourceId: context.sourceId ?? null,
    sourceIndex: context.sourceIndex ?? null,
    key: errorKey(context),
    scope: context.scope.key,
    userId: context.scope.userId,
    shopId: context.scope.shopId,
    category,
    ...selected,
    message,
    messageKey: `sync.${category}.${api?.code && approvedCodes[api.code] ? api.code : 'default'}`,
    technical: {
      name:
        error instanceof Error || error instanceof DOMException
          ? redact(error.name)
          : 'UnknownError',
      message: browserDiagnosticId ? message : technicalMessage(error),
      status: status ?? null,
      code: api?.code ? redact(api.code) : null,
      diagnosticId:
        parseDiagnosticId(api?.diagnosticId ?? browserDiagnosticId) ?? null,
    },
    firstOccurrence: previous?.firstOccurrence ?? now,
    lastOccurrence: now,
    attempts,
    nextRetryAt: selected.retryable
      ? nextErrorRetryAt(now, attempts, api?.retryAfterMs)
      : null,
    state: 'unresolved',
  }
}

function technicalMessage(error: unknown) {
  return error instanceof Error || error instanceof DOMException
    ? redact(error.message)
    : 'Unknown failure'
}

const fallback = new Map<string, SyncError>()
export async function errorsFor(scope: string): Promise<SyncError[]> {
  let persisted: SyncError[] = []
  try {
    persisted = await store.rows('syncErrors', scope, storedSyncError)
  } catch {
    void 0
  }
  return [
    ...new Map(
      [...persisted, ...fallback.values()]
        .filter((row) => row.scope === scope)
        .map((row) => [row.key, row]),
    ).values(),
  ]
}
export async function recordError(
  error: unknown,
  context: ErrorContext,
  browserDiagnosticId?: string,
) {
  const previous = (await errorsFor(context.scope.key)).find(
    (row) => row.key === errorKey(context),
  )
  const record = normalizeError(error, context, previous, browserDiagnosticId)
  if (!record) return
  try {
    await store.transaction(['syncErrors'], (tx) => {
      tx.objectStore('syncErrors').put(record)
    })
    fallback.delete(record.key)
  } catch {
    fallback.set(record.key, record)
  }
  store.changed()
}
export async function resolveErrors(
  context: ErrorContext,
  state: 'resolved' | 'superseded' = 'resolved',
) {
  const matches = (await errorsFor(context.scope.key)).filter(
    (row) =>
      row.operationId === context.operationId &&
      row.revision === context.revision &&
      row.state === 'unresolved',
  )
  if (!matches.length) return
  try {
    await store.transaction(['syncErrors'], (tx) => {
      for (const row of matches)
        tx.objectStore('syncErrors').put({ ...row, state })
    })
    for (const row of matches) fallback.delete(row.key)
  } catch {
    for (const row of matches) fallback.set(row.key, { ...row, state })
  }
  store.changed()
}
export async function pruneErrors(scope: string) {
  const resolved = (await errorsFor(scope))
    .filter((row) => row.state !== 'unresolved')
    .sort((a, b) => b.lastOccurrence - a.lastOccurrence)
  if (resolved.length <= 30) return
  await store.transaction(['syncErrors'], (tx) => {
    for (const row of resolved.slice(30)) {
      tx.objectStore('syncErrors').delete(row.key)
      fallback.delete(row.key)
    }
  })
}
export async function supersedeLocalErrors(context: ErrorContext) {
  for (const row of await errorsFor(context.scope.key)) {
    if (
      row.state === 'unresolved' &&
      row.phase === 'local-persistence' &&
      row.entity === context.entity &&
      row.documentId === context.documentId &&
      row.operation === context.operation &&
      row.revision <= context.revision
    ) {
      await resolveErrors(
        {
          ...row,
          savedLocally: row.savedLocally ?? undefined,
          scope: context.scope,
        },
        'superseded',
      )
    }
  }
}
export function writeContext(scope: Scope, write: PendingWrite): ErrorContext {
  const parts = write.path.slice(1).split('/')
  const collection = parts.at(0)
  const id = parts.at(1)
  return {
    scope,
    entity:
      collection === 'receipts'
        ? 'receipt'
        : collection === 'orders'
          ? 'order'
          : 'recipe',
    documentId: id ?? null,
    operation: write.operation,
    phase: 'push',
    savedLocally: true,
    operationId: write.id,
    revision: write.updatedAt,
  }
}
