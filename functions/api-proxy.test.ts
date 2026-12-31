import { afterEach, assert, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { onRequest } from './api/[[path]]'
import { proxyApiRequest } from './api-proxy'

const apiOrigin = 'https://api.example.test'
const sessionUrl = 'https://neuton-front.pages.dev/api/v1/session'
const traceparent = '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01'
const apiDiagnosticId = 'c723aaa6-6ce3-4251-8601-050bb5dd5c17'
const errorEnvelope = z.object({
  error: z.strictObject({
    code: z.string(),
    message: z.string(),
    diagnosticId: z.uuidv4(),
  }),
})
const otlpEnvelope = z.object({
  resourceLogs: z.array(
    z.object({
      scopeLogs: z.array(
        z.object({
          logRecords: z.array(
            z.object({ body: z.object({ stringValue: z.string() }) }),
          ),
        }),
      ),
    }),
  ),
})

function context(url: string, init: RequestInit = {}, upstream?: string) {
  return {
    request: new Request(url, init),
    env: { VITE_API_BASE_URL: upstream },
  }
}

function withEdgeExport(requestContext: ReturnType<typeof context>) {
  const collector = vi
    .fn<typeof fetch>()
    .mockResolvedValue(new Response(null, { status: 204 }))
  const waitUntil = vi.fn<(promise: Promise<void>) => void>()
  vi.stubGlobal('fetch', collector)
  return {
    collector,
    context: {
      ...requestContext,
      env: {
        ...requestContext.env,
        PAGES_PROXY_GRAFANA_OTLP_LOGS_ENDPOINT:
          'https://collector.example.test/otlp/v1/logs',
        PAGES_PROXY_GRAFANA_OTLP_LOGS_AUTHORIZATION:
          'Bearer synthetic-edge-token',
        PAGES_PROXY_LOGS_DEPLOYMENT_ENVIRONMENT: 'test',
      },
      waitUntil,
    },
    async event(): Promise<unknown> {
      expect(waitUntil).toHaveBeenCalledOnce()
      await waitUntil.mock.calls[0]?.[0]
      expect(collector).toHaveBeenCalledOnce()
      const payload = collector.mock.calls[0]?.[1]?.body
      assert(typeof payload === 'string')
      const parsed = otlpEnvelope.parse(JSON.parse(payload))
      const body =
        parsed.resourceLogs[0]?.scopeLogs[0]?.logRecords[0]?.body.stringValue
      assert(body)
      return JSON.parse(body)
    },
  }
}

afterEach(() => vi.unstubAllGlobals())

describe('Pages API proxy', () => {
  it('forwards the session check to the API and returns its response', async () => {
    const upstream = new Response(
      JSON.stringify({
        error: {
          code: 'UNAUTHORIZED',
          message: 'Missing session cookie',
          diagnosticId: apiDiagnosticId,
        },
      }),
      {
        status: 401,
        headers: {
          'content-type': 'application/json',
          'set-cookie': '__Host-neuton-session=cleared; Secure; HttpOnly',
        },
      },
    )
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(upstream)
    const response = await proxyApiRequest(
      context(
        'https://neuton-front.pages.dev/api/v1/session',
        {
          headers: {
            cookie: 'neuton-csrf=proof',
            origin: 'https://neuton-front.pages.dev',
            host: 'neuton-front.pages.dev',
            traceparent,
            tracestate: 'vendor=private',
            baggage: 'identity=private',
            'x-trace-id': 'legacy-private',
            'x-b3-traceid': 'b3-private',
            'x-arbitrary-trace': 'private',
            'x-sync-run-id': 'f1684842-0556-4129-91fc-96e2d2c1e1cb',
          },
        },
        'https://api.example.test',
      ),
      fetchImpl,
    )

    expect(response).toBe(upstream)
    expect(fetchImpl).toHaveBeenCalledOnce()
    const call = fetchImpl.mock.calls[0]
    assert(call, 'Expected an upstream request')
    const [destination, init] = call
    assert(destination instanceof URL, 'Expected an upstream URL')
    expect(destination.href).toBe('https://api.example.test/api/v1/session')
    expect(init?.method).toBe('GET')
    expect(init?.redirect).toBe('manual')
    expect(init?.body).toBeUndefined()
    const headers = init?.headers
    assert(headers instanceof Headers, 'Expected forwarded headers')
    expect(headers.get('cookie')).toBe('neuton-csrf=proof')
    expect(headers.get('origin')).toBe('https://neuton-front.pages.dev')
    expect(headers.get('traceparent')).toBe(traceparent)
    expect(headers.get('x-sync-run-id')).toBe(
      'f1684842-0556-4129-91fc-96e2d2c1e1cb',
    )
    expect([...headers.keys()].sort()).toEqual([
      'cookie',
      'origin',
      'traceparent',
      'x-sync-run-id',
    ])
  })

  it.each([
    [traceparent, traceparent],
    ['00-00000000000000000000000000000000-00f067aa0ba902b7-01'],
    ['00-4bf92f3577b34da6a3ce929d0e0e4736-0000000000000000-01'],
    [`${traceparent}-extension`],
    [traceparent.replace(/^00/, 'ff')],
    [traceparent.replace(/01$/, 'xx')],
  ])('strips invalid and duplicate W3C parents (%j)', async (...values) => {
    const headers = new Headers()
    for (const value of values) headers.append('traceparent', value)
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(new Response())
    await proxyApiRequest(
      context(sessionUrl, { headers }, apiOrigin),
      fetchImpl,
    )
    const forwarded = fetchImpl.mock.calls[0]?.[1]?.headers
    assert(forwarded instanceof Headers)
    expect(forwarded.has('traceparent')).toBe(false)
  })

  it('keeps an unsampled W3C parent unchanged', async () => {
    const unsampled = traceparent.replace(/01$/, '00')
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(new Response())
    await proxyApiRequest(
      context(sessionUrl, { headers: { traceparent: unsampled } }, apiOrigin),
      fetchImpl,
    )
    const forwarded = fetchImpl.mock.calls[0]?.[1]?.headers
    assert(forwarded instanceof Headers)
    expect(forwarded.get('traceparent')).toBe(unsampled)
  })

  it('keeps the query string and request body on the way to a configured origin', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(null, { status: 204 }))
    await proxyApiRequest(
      context(
        'https://neuton-front.pages.dev/api/v1/auth/signin?next=%2Fdashboard',
        {
          method: 'POST',
          body: '{"email":"a@b.co"}',
          headers: { 'content-type': 'application/json' },
        },
        'https://api.example.test',
      ),
      fetchImpl,
    )

    const call = fetchImpl.mock.calls[0]
    assert(call, 'Expected an upstream request')
    const [destination, init] = call
    assert(destination instanceof URL, 'Expected an upstream URL')
    assert(init && 'duplex' in init, 'Expected streaming request options')
    expect(destination.href).toBe(
      'https://api.example.test/api/v1/auth/signin?next=%2Fdashboard',
    )
    expect(init.method).toBe('POST')
    expect(init.duplex).toBe('half')
    expect(await new Response(init.body).text()).toBe('{"email":"a@b.co"}')
  })

  it('passes an upstream sync stream through without reading it', async () => {
    const upstream = new Response('event: change\n\n', {
      headers: { 'content-type': 'text/event-stream' },
    })
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(upstream)
    const response = await proxyApiRequest(
      context(
        'https://neuton-front.pages.dev/api/v1/sync/events',
        {},
        'https://api.example.test',
      ),
      fetchImpl,
    )

    expect(response).toBe(upstream)
    expect(response.bodyUsed).toBe(false)
  })

  it.each([
    ['text/html', '<html>Private upstream diagnostics</html>'],
    ['application/json', 'Mislabeled private upstream diagnostics'],
    ['application/json', ''],
    ['application/json', '{"debug":"Private upstream diagnostics"}'],
    [
      'application/json',
      '{"error":{"code":"FAILED","message":"Private upstream diagnostics","diagnosticId":"invalid"}}',
    ],
    [
      'application/json',
      `{"error":{"code":"FAILED","message":"Error","diagnosticId":"${apiDiagnosticId}","debug":"private"}}`,
    ],
  ])(
    'returns a generic envelope for an unreadable upstream error (%s)',
    async (contentType, body) => {
      const upstream = new Response(body, {
        status: 503,
        headers: {
          'content-type': contentType,
          'retry-after': '20',
          'x-trace-id': 'upstream-trace',
        },
      })
      const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(upstream)
      const edge = withEdgeExport(
        context(
          'https://neuton-front.pages.dev/api/v1/session',
          { headers: { cookie: 'private-session', traceparent } },
          'https://api.example.test',
        ),
      )
      const response = await proxyApiRequest(edge.context, fetchImpl)

      expect(response.status).toBe(503)
      expect(response.headers.get('content-type')).toBe(
        'application/json; charset=utf-8',
      )
      expect(response.headers.get('cache-control')).toBe('no-store')
      expect(response.headers.get('retry-after')).toBe('20')
      expect(response.headers.has('x-trace-id')).toBe(false)
      const { error } = errorEnvelope.parse(await response.json())
      expect(error.code).toBe('UPSTREAM_ERROR')
      expect(error.diagnosticId).not.toBe(apiDiagnosticId)
      const event = await edge.event()
      expect(event).toMatchObject({
        event: 'proxy_request_failed',
        diagnosticId: error.diagnosticId,
        reason: 'invalid_origin_error',
        lastObservedBoundary: 'origin_response_received',
        status: 503,
      })
      for (const privateValue of [
        'private-session',
        'upstream-trace',
        traceparent,
        sessionUrl,
        apiOrigin,
      ]) {
        expect(JSON.stringify(event)).not.toContain(privateValue)
      }
    },
  )

  it('passes an API 429 with its diagnostics, details and retry hint through', async () => {
    const failure = {
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many requests',
        diagnosticId: apiDiagnosticId,
        details: { limit: 'signup' },
      },
    }
    const upstream = Response.json(failure, {
      status: 429,
      headers: { 'retry-after': '60' },
    })
    const edge = withEdgeExport(context(sessionUrl, {}, apiOrigin))
    const response = await proxyApiRequest(
      edge.context,
      vi.fn<typeof fetch>().mockResolvedValue(upstream),
    )
    expect(response).toBe(upstream)
    expect(response.status).toBe(429)
    expect(response.headers.get('retry-after')).toBe('60')
    await expect(response.json()).resolves.toEqual(failure)
    expect(edge.context.waitUntil).not.toHaveBeenCalled()
    expect(edge.collector).not.toHaveBeenCalled()
  })

  it.each([
    ['Wed, 21 Oct 2015 07:28:00 GMT', 'Wed, 21 Oct 2015 07:28:00 GMT'],
    ['private retry data', null],
  ])(
    'only preserves a valid Retry-After when wrapping an origin error (%s)',
    async (value, expected) => {
      const upstream = new Response('edge CDN error', {
        status: 429,
        headers: { 'retry-after': value },
      })
      const response = await proxyApiRequest(
        context(sessionUrl, {}, apiOrigin),
        vi.fn<typeof fetch>().mockResolvedValue(upstream),
      )
      expect(response.status).toBe(429)
      expect(response.headers.get('retry-after')).toBe(expected)
    },
  )

  it('returns a generic 502 when the upstream connection fails', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockRejectedValue(new TypeError('Private connection details'))
    const edge = withEdgeExport(context(sessionUrl, {}, apiOrigin))
    const response = await proxyApiRequest(edge.context, fetchImpl)

    expect(response.status).toBe(502)
    const { error } = errorEnvelope.parse(await response.json())
    expect(error).toEqual({
      code: 'BAD_GATEWAY',
      message: 'The service could not be reached.',
      diagnosticId: error.diagnosticId,
    })
    expect(await edge.event()).toMatchObject({
      diagnosticId: error.diagnosticId,
      reason: 'origin_fetch_failed',
      lastObservedBoundary: 'origin_fetch_started',
    })
  })

  it('preserves request cancellation when forwarding fails after an abort', async () => {
    const controller = new AbortController()
    const reason = new DOMException('Client disconnected', 'AbortError')
    const fetchImpl = vi.fn<typeof fetch>().mockImplementation(() => {
      controller.abort(reason)
      return Promise.reject(reason)
    })

    const edge = withEdgeExport(
      context(sessionUrl, { signal: controller.signal }, apiOrigin),
    )
    await expect(proxyApiRequest(edge.context, fetchImpl)).rejects.toBe(reason)
    const event = await edge.event()
    expect(event).toMatchObject({
      outcome: 'aborted',
      reason: 'request_aborted',
      lastObservedBoundary: 'origin_fetch_started',
    })
    expect(event).not.toHaveProperty('status')
    expect(JSON.stringify(event)).not.toContain('Client disconnected')
    expect(edge.collector.mock.calls[0]?.[1]?.signal?.aborted).toBe(false)
  })

  it('records an already aborted request at ingress without attempting the origin', async () => {
    const reason = new DOMException('Client disconnected', 'AbortError')
    const edge = withEdgeExport(
      context(sessionUrl, { signal: AbortSignal.abort(reason) }, apiOrigin),
    )
    const fetchImpl = vi.fn<typeof fetch>()
    await expect(proxyApiRequest(edge.context, fetchImpl)).rejects.toBe(reason)
    expect(fetchImpl).not.toHaveBeenCalled()
    expect(await edge.event()).toMatchObject({
      reason: 'request_aborted',
      lastObservedBoundary: 'pages_ingress',
    })
  })

  it('records received origin headers as the last boundary when a response is aborted', async () => {
    const controller = new AbortController()
    const reason = new DOMException('Client disconnected', 'AbortError')
    const fetchImpl = vi.fn<typeof fetch>().mockImplementation(() => {
      controller.abort(reason)
      return Promise.resolve(new Response('origin error', { status: 502 }))
    })
    const edge = withEdgeExport(
      context(sessionUrl, { signal: controller.signal }, apiOrigin),
    )
    await expect(proxyApiRequest(edge.context, fetchImpl)).rejects.toBe(reason)
    const event = await edge.event()
    expect(event).toMatchObject({
      reason: 'request_aborted',
      lastObservedBoundary: 'origin_response_received',
    })
    expect(event).not.toHaveProperty('status')
  })

  it('refuses an upstream that is not one HTTPS origin', async () => {
    const fetchImpl = vi.fn<typeof fetch>()
    for (const upstream of [
      undefined,
      '',
      '   ',
      'http://api.example.test',
      'https://user:secret@api.example.test',
      'https://api.example.test/api',
      'not a url',
    ]) {
      const response = await proxyApiRequest(
        context('https://neuton-front.pages.dev/api/v1/session', {}, upstream),
        fetchImpl,
      )
      expect(response.status).toBe(502)
      expect(response.headers.get('cache-control')).toBe('no-store')
    }
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('gives a misconfigured origin an edge-only diagnostic ID', async () => {
    const edge = withEdgeExport(
      context(
        sessionUrl,
        { headers: { traceparent } },
        'https://user:synthetic-password@api.example.test',
      ),
    )
    const response = await onRequest(edge.context)
    const { error } = errorEnvelope.parse(await response.json())
    expect(response.status).toBe(502)
    const event = await edge.event()
    const destination = edge.collector.mock.calls[0]?.[0]
    assert(destination instanceof URL)
    expect(destination.href).toBe(
      edge.context.env.PAGES_PROXY_GRAFANA_OTLP_LOGS_ENDPOINT,
    )
    expect(event).toMatchObject({
      diagnosticId: error.diagnosticId,
      reason: 'invalid_origin',
      lastObservedBoundary: 'pages_ingress',
    })
    expect(JSON.stringify(event)).not.toContain('synthetic-password')
  })

  it('returns upstream redirects without forwarding anything to their destination', async () => {
    const location = 'https://storage.example.test/signed?key=synthetic-key'
    const upstream = new Response(null, { status: 307, headers: { location } })
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(upstream)
    const edge = withEdgeExport(
      context(sessionUrl, { headers: { traceparent } }, apiOrigin),
    )
    const response = await proxyApiRequest(edge.context, fetchImpl)
    expect(response.status).toBe(307)
    expect(response.headers.get('location')).toBe(location)
    expect(fetchImpl).toHaveBeenCalledExactlyOnceWith(
      new URL(`${apiOrigin}/api/v1/session`),
      expect.objectContaining({ redirect: 'manual' }),
    )
    expect(edge.context.waitUntil).not.toHaveBeenCalled()
  })

  it('preserves encoded segments and query values on the fixed upstream origin', async () => {
    const upstream = new Response(null, {
      status: 302,
      headers: { location: '/api/v1/session' },
    })
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(upstream)
    const path =
      '/api/v1/products/a%2Fb%20c?tag=a%26b&tag=c%2Bd&space=%20&empty='
    const origin = 'https://api.example.test:8443'
    const response = await proxyApiRequest(
      context(`https://neuton-front.pages.dev${path}`, {}, origin),
      fetchImpl,
    )

    expect(response).toBe(upstream)
    expect(fetchImpl).toHaveBeenCalledExactlyOnceWith(
      new URL(
        `${origin}/api/v1/products/a%2Fb%20c?tag=a%26b&tag=c%2Bd&space=+&empty=`,
      ),
      expect.objectContaining({ redirect: 'manual' }),
    )
  })

  it.each(['/health', '/api/v1/products/100%'])(
    'rejects invalid API path %s before fetching',
    async (path) => {
      const fetchImpl = vi.fn<typeof fetch>()
      const response = await proxyApiRequest(
        context(
          `https://neuton-front.pages.dev${path}`,
          {},
          'https://api.example.test',
        ),
        fetchImpl,
      )

      expect(response.status).toBe(400)
      expect(fetchImpl).not.toHaveBeenCalled()
    },
  )

  it('rejects a configured origin that points back to Pages', async () => {
    const fetchImpl = vi.fn<typeof fetch>()
    const origin = 'https://neuton-front.pages.dev'
    const response = await proxyApiRequest(
      context(`${origin}/api/v1/session`, {}, origin),
      fetchImpl,
    )

    expect(response.status).toBe(502)
    expect(fetchImpl).not.toHaveBeenCalled()
  })
})
