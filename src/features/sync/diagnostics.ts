import type { ZodType } from 'zod'
import { ApiError, apiFetch, type RequestOptions } from '@/lib/api'
import { parseApiResponse } from '@/lib/apiResponse'
import { type BrowserSyncEventInput, reportSyncEvent } from '@/lib/telemetry'

export class SyncReconciliationError extends Error {}

export async function fetchSyncJson<T>(
  path: string,
  context: RequestOptions,
  schema: ZodType<T>,
): Promise<T> {
  const payload = await apiFetch(path, context)
  try {
    return parseApiResponse(schema, payload)
  } catch (cause) {
    throw new SyncReconciliationError(
      'The server returned an invalid response.',
      { cause },
    )
  }
}

export class SyncStorageError extends Error {
  constructor(cause: unknown) {
    super('Local sync storage failed', { cause })
  }
}

export function syncStorageFailure(cause: unknown): never {
  if (
    cause instanceof DOMException &&
    ['AbortError', 'TimeoutError'].includes(cause.name)
  ) {
    throw cause
  }
  throw new SyncStorageError(cause)
}

type FailureContext = Pick<
  BrowserSyncEventInput,
  'operation' | 'syncRunId' | 'mutationId'
>

export function reportSyncFailure(
  error: unknown,
  context: FailureContext,
  localPersistence = false,
): string | undefined {
  const name =
    error instanceof Error || error instanceof DOMException
      ? error.name
      : undefined
  if (name === 'AbortError') return

  if (error instanceof ApiError && error.status > 0) {
    reportSyncEvent({
      ...context,
      outcome: 'failed',
      owner: 'http',
      reason: [408, 504].includes(error.status) ? 'timeout' : 'http_error',
      httpStatus: error.status,
      diagnosticId: error.diagnosticId,
    })
    return
  }

  const reason = localFailureReason(error, name, localPersistence)
  const diagnosticId =
    navigator.onLine &&
    ['timeout', 'storage', 'reconciliation'].includes(reason)
      ? crypto.randomUUID()
      : undefined
  reportSyncEvent({
    ...context,
    outcome: reason === 'offline' ? 'deferred' : 'failed',
    owner: 'browser',
    reason,
    diagnosticId,
  })
  return diagnosticId
}

function localFailureReason(
  error: unknown,
  name: string | undefined,
  localPersistence: boolean,
): BrowserSyncEventInput['reason'] {
  if (name === 'TimeoutError') return 'timeout'
  if (error instanceof SyncReconciliationError) return 'reconciliation'
  if (localPersistence || error instanceof SyncStorageError) return 'storage'
  if (
    error instanceof TypeError ||
    (error instanceof ApiError && error.status === 0)
  ) {
    return navigator.onLine ? 'network' : 'offline'
  }
  return 'unknown'
}
