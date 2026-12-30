import { HttpResponse, http } from 'msw'
import { describe, expect, it } from 'vitest'
import { apiPath } from '@/test/mocks/handlers/context'
import { server } from '@/test/mocks/server'
import { signedDownloadOptions } from './uploadsApi'

const path = '/uploads/download-url'
const storagePath = 'shop/source.pdf'
const signedUrl =
  'https://storage.example.test/source.pdf?signature=example%2Ftest'

function requestDownload() {
  const { queryFn } = signedDownloadOptions('user-1', 'shop-1', storagePath)
  return queryFn({ signal: new AbortController().signal })
}

describe('signed download response', () => {
  it('preserves the signed URL and expiry for the scoped request', async () => {
    server.use(
      http.post(apiPath(path), async ({ request }) => {
        const body: unknown = await request.json()
        expect(body).toEqual({ path: storagePath })
        expect(request.credentials).toBe('same-origin')
        expect(request.headers.get('x-shop-id')).toBe('shop-1')
        expect(request.headers.get('x-csrf-token')).toBe('test-csrf')
        return HttpResponse.json({ url: signedUrl, expiresIn: 3600 })
      }),
    )

    await expect(requestDownload()).resolves.toEqual({
      url: signedUrl,
      expiresIn: 3600,
    })
  })

  it.each([
    { url: signedUrl },
    { url: signedUrl, expiresIn: '3600' },
    { url: 'file:///source.pdf', expiresIn: 3600 },
  ])('rejects malformed success data', async (payload) => {
    server.use(http.post(apiPath(path), () => HttpResponse.json(payload)))

    await expect(requestDownload()).rejects.toThrow(
      'The server returned an invalid response.',
    )
  })

  it.each([
    { status: 200, body: '{' },
    { status: 200, body: '' },
    { status: 204, body: null },
  ])(
    'rejects missing or invalid JSON on HTTP $status',
    async ({ status, body }) => {
      server.use(
        http.post(apiPath(path), () => new HttpResponse(body, { status })),
      )

      await expect(requestDownload()).rejects.toThrow(
        'The server returned an invalid response.',
      )
    },
  )

  it('preserves the API error and validated diagnostic ID for a denied download without sending x-trace-id', async () => {
    const diagnosticId = 'c723aaa6-6ce3-4251-8601-050bb5dd5c17'
    server.use(
      http.post(apiPath(path), ({ request }) => {
        expect(request.headers.has('x-trace-id')).toBe(false)
        return HttpResponse.json(
          {
            error: {
              code: 'FORBIDDEN',
              message: 'Download denied',
              diagnosticId,
            },
          },
          { status: 403, headers: { 'x-trace-id': 'legacy-download-trace' } },
        )
      }),
    )

    await expect(requestDownload()).rejects.toMatchObject({
      name: 'ApiError',
      status: 403,
      code: 'FORBIDDEN',
      message: 'Download denied',
      diagnosticId,
    })
  })
})
