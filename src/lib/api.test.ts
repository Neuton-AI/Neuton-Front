import { afterEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { requireTestValue } from '../test/requireTestValue'

function mockFetch(...responses: Response[]) {
  const fn = vi.fn<(input: string, init?: RequestInit) => Promise<Response>>()
  for (const response of responses) fn.mockResolvedValueOnce(response)
  vi.stubGlobal('fetch', (path: string, init?: RequestInit) =>
    path === '/api/v1/auth/csrf'
      ? Promise.resolve(json({ token: 'proof' }))
      : fn(path, init),
  )
  return fn
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.resetModules()
})

const loadApi = () => import('@/lib/api')

describe('base URL', () => {
  it.each(['90', 'Wed, 21 Oct 2026 12:01:30 GMT'])(
    'preserves Retry-After %s and the response trace ID for classification',
    async (retryAfter) => {
      const { apiFetch } = await loadApi()
      const clock = vi
        .spyOn(Date, 'now')
        .mockReturnValue(Date.parse('2026-10-21T12:00:00Z'))
      mockFetch(
        new Response(
          JSON.stringify({
            error: { code: 'LIMITED', message: 'Rate limited' },
          }),
          {
            status: 429,
            headers: { 'Retry-After': retryAfter, 'x-trace-id': 'trace-123' },
          },
        ),
      )
      await expect(apiFetch('/receipts')).rejects.toMatchObject({
        status: 429,
        code: 'LIMITED',
        retryAfterMs: 90_000,
        traceId: 'trace-123',
      })
      clock.mockRestore()
    },
  )
  it('prefixes the versioned API root onto the requested path', async () => {
    const { apiFetch } = await loadApi()
    const fetchMock = mockFetch(json({ ok: true }))

    await apiFetch('/receipts?limit=50')

    expect(requireTestValue(fetchMock.mock.calls[0])[0]).toBe(
      '/api/v1/receipts?limit=50',
    )
  })
})

describe('apiFetch', () => {
  it('uses same-origin credentials and the shop header', async () => {
    const { apiFetch } = await loadApi()
    const fetchMock = mockFetch(json({ ok: true }))

    await apiFetch('/receipts?limit=50', {
      userId: 'user-123',
      shopId: 'shop-abc',
    })

    const init = requireTestValue(fetchMock.mock.calls[0])[1]
    expect(init?.method).toBe('GET')
    expect(init?.credentials).toBe('same-origin')
    expect(init?.headers).not.toHaveProperty('Authorization')
    expect(init?.headers).toMatchObject({
      'x-shop-id': 'shop-abc',
    })
    expect(init?.headers).not.toHaveProperty('Content-Type')
  })

  it('serialises the body and sets the content type only when there is one', async () => {
    const { apiFetch } = await loadApi()
    const fetchMock = mockFetch(json({ receiptId: 'r1' }))

    await apiFetch('/uploads/complete', {
      method: 'POST',
      body: { path: 'a/b.jpg' },
    })

    const init = requireTestValue(fetchMock.mock.calls[0])[1]
    expect(init?.body).toBe('{"path":"a/b.jpg"}')
    expect(init?.headers).toMatchObject({
      'Content-Type': 'application/json',
      'X-CSRF-Token': 'proof',
    })
  })

  it('returns undefined for a 204 rather than trying to parse an empty body', async () => {
    const { apiFetch } = await loadApi()
    mockFetch(new Response(null, { status: 204 }))

    await expect(
      apiFetch('/auth/sessions/session-1', { method: 'DELETE' }),
    ).resolves.toBeUndefined()
  })

  it('returns the validated payload on success', async () => {
    const { apiFetchJson } = await import('@/lib/apiResponse')
    const schema = z.object({ recipes: z.array(z.object({ id: z.string() })) })
    mockFetch(json({ recipes: [{ id: 'x' }] }))

    await expect(apiFetchJson('/recipes', {}, schema)).resolves.toEqual({
      recipes: [{ id: 'x' }],
    })
  })

  it('rejects a malformed successful response at the boundary', async () => {
    const { apiFetchJson } = await import('@/lib/apiResponse')
    const schema = z.object({ recipes: z.array(z.object({ id: z.string() })) })
    mockFetch(json({ recipes: [{ id: 42 }] }))

    await expect(apiFetchJson('/recipes', {}, schema)).rejects.toThrow(
      'The server returned an invalid response.',
    )
  })

  describe('error contract', () => {
    it('reads the app shape {error:{code,message}}', async () => {
      const { apiFetch, ApiError } = await loadApi()
      mockFetch(
        json(
          { error: { code: 'NOT_FOUND', message: 'Receipt not found' } },
          404,
        ),
      )

      const error = await apiFetch('/receipts/nope').catch(
        (cause: unknown) => cause,
      )
      expect(error).toBeInstanceOf(ApiError)
      expect(error).toMatchObject({
        name: 'ApiError',
        status: 404,
        code: 'NOT_FOUND',
        message: 'Receipt not found',
      })
    })

    it.each([
      {
        code: 'FORBIDDEN',
        message: 'Flat diagnostic',
        details: { source: 'flat' },
      },
      { code: 'FORBIDDEN', error: 'String diagnostic' },
      { code: 'FORBIDDEN', error: { message: 'Missing nested code' } },
      { error: { code: 'FORBIDDEN', message: '' } },
    ])('uses a generic error for a noncanonical envelope', async (payload) => {
      const { apiFetch } = await loadApi()
      mockFetch(json(payload, 403))

      await expect(apiFetch('/receipts')).rejects.toMatchObject({
        status: 403,
        code: undefined,
        details: undefined,
        message: 'Request failed (403)',
      })
    })

    it('uses the canonical nested error fields in an envelope with unrelated fields', async () => {
      const { apiFetch } = await loadApi()
      mockFetch(
        json(
          {
            code: 'IGNORED',
            message: 'Ignored',
            details: { source: 'flat' },
            error: {
              code: 'CONFLICT',
              message: 'Order changed',
              details: { source: 'nested' },
            },
          },
          409,
        ),
      )

      await expect(apiFetch('/orders/order-id')).rejects.toMatchObject({
        status: 409,
        code: 'CONFLICT',
        message: 'Order changed',
        details: { source: 'nested' },
      })
    })

    it('never surfaces "[object Object]" for an unrecognised body', async () => {
      const { apiFetch } = await loadApi()
      mockFetch(json({ details: { reason: 'unknown' } }, 400))

      await expect(apiFetch('/recipes')).rejects.toMatchObject({
        message: 'Request failed (400)',
      })
    })

    it('survives a non-JSON body from a proxy instead of throwing SyntaxError', async () => {
      const { apiFetch } = await loadApi()
      mockFetch(new Response('<html>502 Bad Gateway</html>', { status: 502 }))

      await expect(apiFetch('/analytics/dashboard')).rejects.toMatchObject({
        name: 'ApiError',
        status: 502,
        message: 'Request failed (502)',
      })
    })

    it('reports an unreachable server as a status-0 ApiError with actionable copy', async () => {
      const { apiFetch } = await loadApi()
      vi.stubGlobal(
        'fetch',
        vi.fn().mockRejectedValue(new TypeError('Failed to fetch')),
      )

      await expect(apiFetch('/receipts')).rejects.toMatchObject({
        name: 'ApiError',
        status: 0,
        message:
          'Cannot reach the server. Check your connection and try again.',
      })
    })

    it('rethrows an AbortError unchanged so callers can ignore it', async () => {
      const { apiFetch } = await loadApi()
      const aborted = new DOMException(
        'The operation was aborted',
        'AbortError',
      )
      vi.stubGlobal('fetch', vi.fn().mockRejectedValue(aborted))

      await expect(apiFetch('/receipts/r1')).rejects.toBe(aborted)
    })

    it('passes the abort signal through to fetch', async () => {
      const { apiFetch } = await loadApi()
      const fetchMock = mockFetch(json({}))
      const controller = new AbortController()

      await apiFetch('/receipts/r1', { signal: controller.signal })

      expect(requireTestValue(fetchMock.mock.calls[0])[1]?.signal).toBe(
        controller.signal,
      )
    })
  })
})

describe('ALLOWED_CONTENT_TYPES', () => {
  it('mirrors the backend upload allowlist', async () => {
    const { ALLOWED_CONTENT_TYPES } = await import('@/features/uploads/types')

    expect([...ALLOWED_CONTENT_TYPES]).toEqual([
      'image/jpeg',
      'image/png',
      'image/webp',
      'image/heic',
      'application/pdf',
    ])
  })
})

describe('bounded error details', () => {
  it('preserves nested review data with status, code and trace metadata', async () => {
    const { apiFetch } = await loadApi()
    const details = {
      reasons: ['PRICE_CHANGED'],
      unavailable: [],
      priceChanges: [],
      currentItems: [],
    }
    mockFetch(
      new Response(
        JSON.stringify({
          error: {
            code: 'ORDER_REVIEW_REQUIRED',
            message: 'Review the updated order.',
            details,
          },
        }),
        { status: 409, headers: { 'x-trace-id': 'review-trace' } },
      ),
    )
    await expect(
      apiFetch('/orders', { method: 'POST', body: {} }),
    ).rejects.toMatchObject({
      status: 409,
      code: 'ORDER_REVIEW_REQUIRED',
      message: 'Review the updated order.',
      traceId: 'review-trace',
      details,
    })
  })
  it.each([
    { items: Array.from({ length: 101 }, () => 'x') },
    { text: 'x'.repeat(513) },
    { a: { b: { c: { d: { e: { f: 'too deep' } } } } } },
    Object.fromEntries(
      Array.from({ length: 21 }, (_, index) => [`field-${index}`, index]),
    ),
  ])(
    'drops oversized details without losing ordinary error diagnostics',
    async (details) => {
      const { apiFetch } = await loadApi()
      mockFetch(
        json(
          {
            error: { code: 'BAD_REQUEST', message: 'Invalid request', details },
          },
          400,
        ),
      )
      const error = await apiFetch('/orders').catch((value: unknown) => value)
      const { ApiError } = await loadApi()
      if (!(error instanceof ApiError)) {
        throw new Error('Expected an API error')
      }
      expect(error).toMatchObject({
        status: 400,
        code: 'BAD_REQUEST',
        message: 'Invalid request',
      })
      expect(error.details).toBeUndefined()
    },
  )
  it('preserves bounded ordinary validation details', async () => {
    const { apiFetch } = await loadApi()
    const details = [{ path: ['customerName'], message: 'Required' }]
    mockFetch(
      json(
        {
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Invalid request',
            details,
          },
        },
        400,
      ),
    )
    await expect(apiFetch('/orders')).rejects.toMatchObject({ details })
  })
})

it('keeps the no-available-items conflict as a typed API error without fabricated details', async () => {
  const { apiFetch } = await loadApi()
  mockFetch(
    json(
      {
        error: {
          code: 'NO_AVAILABLE_ITEMS',
          message: 'No selected items are available.',
        },
      },
      409,
    ),
  )
  const error = await apiFetch('/orders', { method: 'POST', body: {} }).catch(
    (value: unknown) => value,
  )
  const { ApiError } = await loadApi()
  if (!(error instanceof ApiError)) {
    throw new Error('Expected an API error')
  }
  expect(error).toMatchObject({ status: 409, code: 'NO_AVAILABLE_ITEMS' })
  expect(error.details).toBeUndefined()
})
