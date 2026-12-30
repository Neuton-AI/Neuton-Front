import {
  type EdgeFailure,
  type EdgeTelemetryEnv,
  exportEdgeFailure,
} from './edge-telemetry'

export type ProxyContext = {
  request: Request
  env: EdgeTelemetryEnv & { VITE_API_BASE_URL?: string }
  waitUntil?: (promise: Promise<void>) => void
}

const forwardedHeaders = [
  'accept',
  'accept-encoding',
  'accept-language',
  'authorization',
  'cache-control',
  'content-encoding',
  'content-length',
  'content-type',
  'cookie',
  'if-match',
  'if-modified-since',
  'if-none-match',
  'if-range',
  'if-unmodified-since',
  'last-event-id',
  'origin',
  'paddle-signature',
  'pragma',
  'range',
  'referer',
  'user-agent',
  'x-csrf-token',
  'x-session-id',
  'x-shop-id',
  'x-sync-base-version',
  'x-sync-id',
  'x-sync-run-id',
  'x-sync-snapshot',
  'x-sync-version',
]

const traceparentPattern =
  /^(?!ff)[0-9a-f]{2}-(?!0{32})[0-9a-f]{32}-(?!0{16})[0-9a-f]{16}-[0-9a-f]{2}$/
const traceparentExtensionPattern = /^-[\x21-\x2b\x2d-\x7e]+$/
const diagnosticIdPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const publicMessages = {
  BAD_REQUEST: 'The request could not be forwarded.',
  BAD_GATEWAY: 'The service could not be reached.',
  UPSTREAM_ERROR: 'The service returned an unexpected response.',
}

function configuredOrigin(value: string | undefined): URL | null {
  if (!value || value.trim() === '') return null
  const candidate = value.trim()
  try {
    const target = new URL(candidate)
    const bareOrigin =
      target.protocol === 'https:' &&
      target.username === '' &&
      target.password === '' &&
      target.pathname === '/' &&
      target.search === '' &&
      target.hash === ''
    return bareOrigin ? target : null
  } catch {
    return null
  }
}

function upstreamRequestHeaders(incoming: Headers): Headers {
  const headers = new Headers()
  for (const name of forwardedHeaders) {
    const value = incoming.get(name)
    if (value !== null) headers.set(name, value)
  }
  const parent = incoming.get('traceparent')
  if (parent && parent.length <= 512) {
    const extension = parent.slice(55)
    const validExtension =
      extension === '' ||
      (!parent.startsWith('00-') && traceparentExtensionPattern.test(extension))
    if (validExtension && traceparentPattern.test(parent.slice(0, 55))) {
      headers.set('traceparent', parent)
    }
  }
  return headers
}

function recordFailure(
  context: ProxyContext,
  failure: Omit<EdgeFailure, 'diagnosticId'>,
): string {
  const diagnosticId = crypto.randomUUID()
  try {
    context.waitUntil?.(
      exportEdgeFailure(context.env, { ...failure, diagnosticId }),
    )
  } catch {
    return diagnosticId
  }
  return diagnosticId
}

function checkAbort(
  context: ProxyContext,
  lastObservedBoundary: EdgeFailure['lastObservedBoundary'],
): void {
  const { signal } = context.request
  if (!signal.aborted) return
  recordFailure(context, { reason: 'request_aborted', lastObservedBoundary })
  signal.throwIfAborted()
}

function proxyError(
  context: ProxyContext,
  failure: Omit<EdgeFailure, 'diagnosticId' | 'status'> & {
    status: number
    code: keyof typeof publicMessages
  },
  upstreamHeaders?: Headers,
): Response {
  const { status, code, reason, lastObservedBoundary } = failure
  const diagnosticId = recordFailure(context, {
    status,
    reason,
    lastObservedBoundary,
  })
  const headers = new Headers({
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  })
  const retryAfter = upstreamHeaders?.get('retry-after')
  if (
    retryAfter &&
    (/^[0-9]{1,16}$/.test(retryAfter) ||
      (retryAfter.endsWith(' GMT') &&
        new Date(retryAfter).toUTCString() === retryAfter))
  ) {
    headers.set('retry-after', retryAfter)
  }
  return new Response(
    JSON.stringify({
      error: { code, message: publicMessages[code], diagnosticId },
    }),
    { status, headers },
  )
}

function hasPublicErrorEnvelope(value: unknown): boolean {
  if (
    !value ||
    typeof value !== 'object' ||
    !('error' in value) ||
    Object.keys(value).length !== 1
  )
    return false
  const { error } = value
  if (!error || typeof error !== 'object') return false
  return (
    'code' in error &&
    typeof error.code === 'string' &&
    error.code.length > 0 &&
    'message' in error &&
    typeof error.message === 'string' &&
    error.message.length > 0 &&
    'diagnosticId' in error &&
    typeof error.diagnosticId === 'string' &&
    diagnosticIdPattern.test(error.diagnosticId) &&
    Object.keys(error).every((key) =>
      ['code', 'message', 'diagnosticId', 'details'].includes(key),
    )
  )
}

async function hasJsonErrorBody(response: Response): Promise<boolean> {
  const mediaType = response.headers
    .get('content-type')
    ?.split(';', 1)[0]
    ?.trim()
    .toLowerCase()
  if (mediaType !== 'application/json' && !mediaType?.endsWith('+json'))
    return false
  try {
    const body: unknown = await response.clone().json()
    return hasPublicErrorEnvelope(body)
  } catch {
    return false
  }
}

function stripLegacyTraceHeader(upstream: Response): Response {
  if (!upstream.headers.has('x-trace-id')) return upstream
  const headers = new Headers(upstream.headers)
  headers.delete('x-trace-id')
  return new Response(upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers,
  })
}

export async function proxyApiRequest(
  context: ProxyContext,
  fetchImpl: typeof fetch = fetch,
): Promise<Response> {
  checkAbort(context, 'pages_ingress')
  const target = configuredOrigin(context.env.VITE_API_BASE_URL)
  const invalidOrigin = {
    status: 502,
    code: 'BAD_GATEWAY',
    reason: 'invalid_origin',
    lastObservedBoundary: 'pages_ingress',
  } as const
  if (!target) return proxyError(context, invalidOrigin)

  const incoming = new URL(context.request.url)
  const invalidPath = {
    status: 400,
    code: 'BAD_REQUEST',
    reason: 'invalid_api_path',
    lastObservedBoundary: 'pages_ingress',
  } as const
  if (incoming.pathname !== '/api' && !incoming.pathname.startsWith('/api/')) {
    return proxyError(context, invalidPath)
  }

  const destination = new URL(target.origin)
  try {
    const segments: string[] = []
    for (const segment of incoming.pathname.split('/')) {
      segments.push(encodeURIComponent(decodeURIComponent(segment)))
    }
    destination.pathname = segments.join('/')
  } catch {
    return proxyError(context, invalidPath)
  }
  destination.search = new URLSearchParams(incoming.search).toString()
  if (
    destination.origin !== target.origin ||
    destination.origin === incoming.origin
  ) {
    return proxyError(context, invalidOrigin)
  }
  const headers = upstreamRequestHeaders(context.request.headers)
  const method = context.request.method
  const init: RequestInit & { duplex?: 'half' } = {
    method,
    headers,
    redirect: 'manual',
    signal: context.request.signal,
  }
  if (method !== 'GET' && method !== 'HEAD') {
    init.body = context.request.body
    init.duplex = 'half'
  }
  let upstream: Response
  try {
    upstream = await fetchImpl(destination, init)
  } catch {
    checkAbort(context, 'origin_fetch_started')
    return proxyError(context, {
      status: 502,
      code: 'BAD_GATEWAY',
      reason: 'origin_fetch_failed',
      lastObservedBoundary: 'origin_fetch_started',
    })
  }
  checkAbort(context, 'origin_response_received')
  const passThrough =
    upstream.status < 400 || (await hasJsonErrorBody(upstream))
  checkAbort(context, 'origin_response_received')
  if (passThrough) return stripLegacyTraceHeader(upstream)

  if (upstream.body) upstream.body.cancel().catch(() => undefined)
  return proxyError(
    context,
    {
      status: upstream.status,
      code: 'UPSTREAM_ERROR',
      reason: 'invalid_origin_error',
      lastObservedBoundary: 'origin_response_received',
    },
    upstream.headers,
  )
}
