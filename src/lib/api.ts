import { z } from 'zod'
import { boundedErrorDetails } from './apiErrorDetails'

const API_BASE_URL = '/api/v1'
const diagnosticIdPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export function parseDiagnosticId(value: unknown): string | undefined {
  return typeof value === 'string' && diagnosticIdPattern.test(value)
    ? value
    : undefined
}
let csrf: Promise<string> | undefined
let userId: string | null | undefined
let sessionId: string | null = null
let shopId: string | null | undefined
let account = new AbortController()
let shop = new AbortController()
const scopeChanges = new EventTarget()
let scopeRevision = 0
let lastPermissionRefresh:
  | { sessionId: string | null; shopId: string | null | undefined; at: number }
  | undefined
let onSessionFailure: ((status: number) => Promise<boolean>) | undefined

export function resetCsrf() {
  csrf = undefined
}

export const requestScopeRevision = () => scopeRevision

export function subscribeRequestScope(listener: () => void) {
  scopeChanges.addEventListener('change', listener)
  return () => {
    scopeChanges.removeEventListener('change', listener)
  }
}

function publishScopeChange() {
  scopeRevision++
  scopeChanges.dispatchEvent(new Event('change'))
}

export async function refreshDeniedShopAccess(force = false) {
  const now = Date.now()
  if (
    !force &&
    lastPermissionRefresh &&
    lastPermissionRefresh.sessionId === sessionId &&
    lastPermissionRefresh.shopId === shopId &&
    now - lastPermissionRefresh.at < 5000
  )
    return
  lastPermissionRefresh = { sessionId, shopId, at: now }
  await onSessionFailure?.(403)
}

export function setRequestSession(
  nextUserId: string | null,
  nextSessionId: string | null,
  onFailure: (status: number) => Promise<boolean>,
) {
  account.abort()
  account = new AbortController()
  userId = nextUserId
  sessionId = nextSessionId
  onSessionFailure = onFailure
  resetCsrf()
  publishScopeChange()
}

export function setRequestShop(
  nextShopId: string | null,
  permissionsChanged = false,
) {
  if (nextShopId === shopId && !permissionsChanged) return
  shop.abort()
  shop = new AbortController()
  shopId = nextShopId
  publishScopeChange()
}

const csrfResponseSchema = z.object({ token: z.string() })

function csrfProof() {
  if (csrf) return csrf
  const bootstrap = () =>
    apiFetch('/auth/csrf', { method: 'POST' }).then(
      (payload) => csrfResponseSchema.parse(payload).token,
    )
  const locks = browserLocks()
  const pending = locks
    ? Promise.resolve(locks.request('neuton-csrf-bootstrap', bootstrap))
    : bootstrap()
  csrf = pending
  void pending.catch(() => {
    if (csrf === pending) resetCsrf()
  })
  return pending
}

export function requestScopeSignal(
  owner?: string | null,
  targetShop?: string | null,
  signal?: AbortSignal,
): AbortSignal | undefined {
  if (
    (owner && userId !== undefined && owner !== userId) ||
    (targetShop && shopId !== undefined && targetShop !== shopId)
  ) {
    throw new DOMException('The request scope changed', 'AbortError')
  }
  const signals = [
    signal,
    owner || targetShop ? account.signal : undefined,
    targetShop ? shop.signal : undefined,
  ].filter((item) => item !== undefined)
  return signals.length > 1 ? AbortSignal.any(signals) : signals.at(0)
}

export function browserLocks(): LockManager | undefined {
  return navigator.locks
}

export class ApiError extends Error {
  readonly status: number
  readonly code?: string
  readonly retryAfterMs?: number
  readonly diagnosticId?: string
  readonly details?: unknown

  constructor(
    message: string,
    status: number,
    code?: string,
    retryAfterMs?: number,
    diagnosticId?: string,
    details?: unknown,
  ) {
    super(message)
    this.status = status
    this.code = code
    this.retryAfterMs = retryAfterMs
    this.diagnosticId = parseDiagnosticId(diagnosticId)
    this.details = details
    this.name = 'ApiError'
  }
}

type RequestOptions = {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE'
  body?: unknown
  userId?: string | null
  sessionId?: string | null
  shopId?: string | null
  signal?: AbortSignal
  syncRunId?: string
  syncSnapshot?: boolean
  sync?: { id: string; updatedAt: number; baseVersion?: number }
}

function readError(
  payload: unknown,
  status: number,
): {
  message: string
  code?: string
  diagnosticId?: string
  details?: unknown
} {
  if (typeof payload === 'object' && payload !== null && 'error' in payload) {
    const error = payload.error
    if (
      typeof error === 'object' &&
      error !== null &&
      'message' in error &&
      'code' in error &&
      typeof error.message === 'string' &&
      error.message.trim() &&
      typeof error.code === 'string' &&
      error.code.trim()
    ) {
      const diagnosticId =
        'diagnosticId' in error
          ? parseDiagnosticId(error.diagnosticId)
          : undefined
      const details =
        'details' in error ? boundedErrorDetails(error.details) : undefined
      return { message: error.message, code: error.code, diagnosticId, details }
    }
  }
  return { message: `Request failed (${status})` }
}

export async function apiFetch(
  path: string,
  options: RequestOptions = {},
): Promise<unknown> {
  const startedSession = sessionId
  const startedScope = scopeRevision
  try {
    return await send(path, options)
  } catch (error) {
    if (
      error instanceof ApiError &&
      error.status === 403 &&
      options.shopId &&
      startedSession &&
      startedScope === scopeRevision &&
      error.code === 'FORBIDDEN'
    ) {
      await refreshDeniedShopAccess()
      throw error
    }
    if (
      error instanceof ApiError &&
      error.status === 401 &&
      (options.userId || options.shopId) &&
      startedSession &&
      startedSession === sessionId
    ) {
      const recovered = await onSessionFailure?.(401)
      if (
        recovered &&
        startedSession === sessionId &&
        startedScope === scopeRevision
      )
        return send(path, options)
      throw error
    }
    if (
      !['/auth/signin', '/auth/signup'].includes(path) ||
      !(error instanceof ApiError) ||
      error.status !== 403 ||
      !['Invalid CSRF proof', 'Browser context expired'].includes(error.message)
    )
      throw error
    resetCsrf()
    return send(path, options)
  }
}

async function send(
  path: string,
  {
    method = 'GET',
    body,
    userId: owner,
    sessionId: expectedSession,
    shopId: targetShop,
    signal,
    syncRunId,
    sync,
    syncSnapshot,
  }: RequestOptions,
): Promise<unknown> {
  const scoped = Boolean(owner || targetShop)
  const abortSignal = requestScopeSignal(owner, targetShop, signal)
  abortSignal?.throwIfAborted()
  const headers: Record<string, string> = {}
  const reference = expectedSession ?? (scoped ? sessionId : null)
  if (reference) headers['X-Session-Id'] = reference
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (method !== 'GET' && path !== '/auth/csrf')
    headers['X-CSRF-Token'] = await csrfProof()
  abortSignal?.throwIfAborted()
  if (targetShop) headers['x-shop-id'] = targetShop
  const validatedSyncRunId = parseDiagnosticId(syncRunId)
  if (validatedSyncRunId) headers['X-Sync-Run-Id'] = validatedSyncRunId
  if (syncSnapshot) headers['x-sync-snapshot'] = 'true'
  if (sync) {
    const mutationId = z.guid().safeParse(sync.id).data
    if (mutationId) headers['x-sync-id'] = mutationId
    headers['x-sync-version'] = String(sync.updatedAt)
    if (sync.baseVersion !== undefined)
      headers['x-sync-base-version'] = String(sync.baseVersion)
  }

  let response: Response
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: abortSignal,
      credentials: 'same-origin',
    })
  } catch (error) {
    abortSignal?.throwIfAborted()
    if (
      error instanceof DOMException &&
      (error.name === 'AbortError' || error.name === 'TimeoutError')
    )
      throw error
    throw new ApiError(
      'Cannot reach the server. Check your connection and try again.',
      0,
    )
  }

  abortSignal?.throwIfAborted()
  if (response.status === 204) return undefined

  const text = await response.text()
  abortSignal?.throwIfAborted()
  const payload = decodeResponse(text)
  if (!response.ok) throw responseError(response, payload)
  return payload
}

function decodeResponse(text: string): unknown {
  if (!text) return null
  try {
    const payload: unknown = JSON.parse(text)
    return payload
  } catch {
    return null
  }
}

function responseError(response: Response, payload: unknown): ApiError {
  const { message, code, diagnosticId, details } = readError(
    payload,
    response.status,
  )
  const retryAfter = response.headers.get('Retry-After')
  const seconds = retryAfter === null ? NaN : Number(retryAfter)
  let retryAfterMs: number | undefined
  if (retryAfter !== null) {
    retryAfterMs = Number.isFinite(seconds)
      ? Math.max(0, seconds * 1000)
      : Math.max(0, Date.parse(retryAfter) - Date.now())
  }
  return new ApiError(
    message,
    response.status,
    code,
    Number.isFinite(retryAfterMs) ? retryAfterMs : undefined,
    diagnosticId,
    details,
  )
}

export type { RequestOptions }
