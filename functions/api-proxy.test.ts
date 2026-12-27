import { assert, describe, expect, it, vi } from 'vitest'
import { proxyApiRequest } from './api-proxy'

function context(url: string, init: RequestInit = {}, upstream?: string) {
  return {
    request: new Request(url, init),
    env: { VITE_API_BASE_URL: upstream },
  }
}

describe('Pages API proxy', () => {
  it('forwards the session check to the API and returns its response', async () => {
    const upstream = new Response(
      JSON.stringify({
        error: { code: 'UNAUTHORIZED', message: 'Missing session cookie' },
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
    expect(headers.has('host')).toBe(false)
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
      const response = await proxyApiRequest(
        context(
          'https://neuton-front.pages.dev/api/v1/session',
          {},
          'https://api.example.test',
        ),
        fetchImpl,
      )

      expect(response.status).toBe(503)
      expect(response.headers.get('content-type')).toBe(
        'application/json; charset=utf-8',
      )
      expect(response.headers.get('cache-control')).toBe('no-store')
      expect(response.headers.get('retry-after')).toBe('20')
      expect(response.headers.get('x-trace-id')).toBe('upstream-trace')
      await expect(response.json()).resolves.toEqual({
        error: { code: 'UPSTREAM_ERROR', message: 'Request failed (503)' },
      })
    },
  )

  it('returns a generic 502 when the upstream connection fails', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockRejectedValue(new TypeError('Private connection details'))
    const response = await proxyApiRequest(
      context(
        'https://neuton-front.pages.dev/api/v1/session',
        {},
        'https://api.example.test',
      ),
      fetchImpl,
    )

    expect(response.status).toBe(502)
    await expect(response.json()).resolves.toEqual({
      error: { code: 'BAD_GATEWAY', message: 'Request failed (502)' },
    })
  })

  it('preserves request cancellation when forwarding fails after an abort', async () => {
    const controller = new AbortController()
    const reason = new DOMException('Client disconnected', 'AbortError')
    const fetchImpl = vi.fn<typeof fetch>().mockImplementation(() => {
      controller.abort(reason)
      return Promise.reject(reason)
    })

    await expect(
      proxyApiRequest(
        context(
          'https://neuton-front.pages.dev/api/v1/session',
          { signal: controller.signal },
          'https://api.example.test',
        ),
        fetchImpl,
      ),
    ).rejects.toBe(reason)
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
