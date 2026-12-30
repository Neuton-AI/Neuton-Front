import { afterEach, describe, expect, it, type Mock, vi } from 'vitest'
import { z } from 'zod'
import { requireTestValue } from '@/test/requireTestValue'
import {
  type UploadSession,
  uploadSources,
  validateUploadFiles,
} from './uploadSources'

const context = { userId: 'user-1', shopId: 'shop-1' }
const first = new File(['page one'], 'first.jpg', { type: 'image/jpeg' })
const second = new File(['page two'], 'second.pdf', {
  type: 'application/pdf',
})
const sources = [first, second].map((file, index) => ({
  sourceId: `source-${index}`,
  storagePath: `group/${index}`,
  uploadUrl: `https://storage.test/${index}`,
  contentType: file.type,
  originalFilename: file.name,
  byteSize: file.size,
}))
const presign = {
  uploadId: 'group-1',
  receiptId: 'receipt-1',
  recipeId: null,
  sources,
  method: 'PUT',
  expiresIn: 900,
}
const complete = {
  uploadId: 'group-1',
  receiptId: 'receipt-1',
  recipeId: null,
  queued: true,
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status })
type FetchMock = Mock<
  (path: string, options?: RequestInit) => Promise<Response>
>
const presignRequestSchema = z.looseObject({
  clientRequestId: z.string(),
  kind: z.string(),
  sources: z.array(
    z.object({
      originalFilename: z.string(),
      contentType: z.string(),
      byteSize: z.number(),
    }),
  ),
})
function installFetch(fetchMock: FetchMock) {
  vi.stubGlobal('fetch', (path: string, options?: RequestInit) =>
    path === '/api/v1/auth/csrf'
      ? Promise.resolve(json({ token: 'proof' }))
      : fetchMock(path, options),
  )
}
function stub(...responses: Response[]): FetchMock {
  const fetchMock =
    vi.fn<(path: string, options?: RequestInit) => Promise<Response>>()
  for (const response of responses) fetchMock.mockResolvedValueOnce(response)
  installFetch(fetchMock)
  return fetchMock
}
function requestBody(fetchMock: FetchMock, index: number): unknown {
  return requireTestValue(requireTestValue(fetchMock.mock.calls[index])[1]).body
}
function jsonBody(fetchMock: FetchMock, index: number): unknown {
  const body = requestBody(fetchMock, index)
  if (typeof body !== 'string') throw new Error('Expected a JSON string body')
  const parsed: unknown = JSON.parse(body)
  return parsed
}
afterEach(() => vi.unstubAllGlobals())

describe('uploadSources', () => {
  it('preserves visible source order and queues one document only after every PUT', async () => {
    const fetchMock = stub(
      json(presign),
      new Response(null),
      new Response(null),
      json(complete),
    )
    const progress: UploadSession[] = []
    await expect(
      uploadSources([second, first], 'receipt', {
        context,
        onProgress: (session) => progress.push(session),
      }),
    ).resolves.toEqual(complete)
    const presignRequest = presignRequestSchema.parse(jsonBody(fetchMock, 0))
    expect(presignRequest.kind).toBe('receipt')
    expect(presignRequest.sources).toEqual(
      [second, first].map((file) => ({
        originalFilename: file.name,
        contentType: file.type,
        byteSize: file.size,
      })),
    )
    expect(requestBody(fetchMock, 1)).toBe(second)
    expect(requestBody(fetchMock, 2)).toBe(first)
    expect(jsonBody(fetchMock, 3)).toEqual({ uploadId: 'group-1' })
    expect(
      requireTestValue(progress[0]).sources.map((source) => source.status),
    ).toEqual(['pending', 'pending'])
    expect(progress.at(-1)?.sources.map((source) => source.status)).toEqual([
      'uploaded',
      'uploaded',
    ])
    expect(progress.at(-1)?.phase).toBe('done')
  })

  it('retries only a failed source with the same group and source identities', async () => {
    const fetchMock = stub(
      json(presign),
      new Response(null),
      new Response(null, { status: 503 }),
    )
    let session: UploadSession | undefined
    await expect(
      uploadSources([first, second], 'receipt', {
        context,
        onProgress: (value) => {
          session = value
        },
      }),
    ).rejects.toThrow('Upload failed')
    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect(session?.sources.map((source) => source.status)).toEqual([
      'uploaded',
      'failed',
    ])
    expect(requireTestValue(session?.sources[1]).error).toBe('Upload failed')

    fetchMock
      .mockResolvedValueOnce(json({ ...presign, sources: [sources[1]] }))
      .mockResolvedValueOnce(new Response(null))
      .mockResolvedValueOnce(json(complete))
    await uploadSources([first, second], 'receipt', { context, session })
    expect(jsonBody(fetchMock, 3)).toEqual({
      uploadId: 'group-1',
      sourceIds: ['source-1'],
    })
    expect(requestBody(fetchMock, 4)).toBe(second)
    expect(jsonBody(fetchMock, 5)).toEqual({ uploadId: 'group-1' })
    expect(fetchMock).toHaveBeenCalledTimes(6)
  })

  it('reuses the original request identity when the first presign response is lost', async () => {
    const fetchMock = vi
      .fn<(path: string, options?: RequestInit) => Promise<Response>>()
      .mockRejectedValueOnce(new TypeError('Network disconnected'))
    installFetch(fetchMock)
    let session: UploadSession | undefined
    await expect(
      uploadSources([first], 'receipt', {
        context,
        onProgress: (value) => {
          session = value
        },
      }),
    ).rejects.toThrow('Upload failed')
    const original = jsonBody(fetchMock, 0)
    const originalRequest = presignRequestSchema.parse(original)
    expect(originalRequest.clientRequestId).toBe(session?.clientRequestId)
    expect(session?.uploadId).toBeNull()
    fetchMock
      .mockResolvedValueOnce(json({ ...presign, sources: [sources[0]] }))
      .mockResolvedValueOnce(new Response(null))
      .mockResolvedValueOnce(json(complete))
    await uploadSources([first], 'receipt', { context, session })
    expect(jsonBody(fetchMock, 1)).toEqual(original)
  })

  it('continues later sources after one fails and preserves those successes for retry', async () => {
    const fetchMock = stub(
      json(presign),
      new Response(null, { status: 403 }),
      new Response(null),
    )
    let session: UploadSession | undefined
    await expect(
      uploadSources([first, second], 'receipt', {
        context,
        onProgress: (value) => {
          session = value
        },
      }),
    ).rejects.toThrow()
    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect(session?.sources.map((source) => source.status)).toEqual([
      'failed',
      'uploaded',
    ])
  })

  it('retries completion without retransferring any source, and returns completed sessions directly', async () => {
    const fetchMock = stub(
      json({ ...presign, sources: [sources[0]] }),
      new Response(null),
      json({ error: 'Unavailable' }, 503),
    )
    let session: UploadSession | undefined
    const onProgress = (value: UploadSession) => {
      session = value
    }
    await expect(
      uploadSources([first], 'receipt', { context, onProgress }),
    ).rejects.toThrow('Upload failed')
    fetchMock.mockResolvedValueOnce(json(complete))
    await uploadSources([first], 'receipt', { context, session, onProgress })
    expect(jsonBody(fetchMock, 3)).toEqual({ uploadId: 'group-1' })
    await expect(
      uploadSources([first], 'receipt', { context, session }),
    ).resolves.toEqual(complete)
    expect(fetchMock).toHaveBeenCalledTimes(4)
  })

  it('retains uploaded sources for completion retry when the queue is unavailable', async () => {
    const fetchMock = stub(
      json({ ...presign, sources: [sources[0]] }),
      new Response(null),
      json({
        ...complete,
        queued: false,
        reason: 'queue unavailable',
      }),
    )
    let session: UploadSession | undefined
    await expect(
      uploadSources([first], 'receipt', {
        context,
        onProgress: (value) => {
          session = value
        },
      }),
    ).rejects.toThrow('Upload failed')
    expect(session?.phase).toBe('failed')
    expect(requireTestValue(session?.sources[0]).status).toBe('uploaded')
    expect(session?.result).toBeUndefined()
    fetchMock.mockResolvedValueOnce(json(complete))
    await uploadSources([first], 'receipt', { context, session })
    expect(jsonBody(fetchMock, 3)).toEqual({ uploadId: 'group-1' })
    expect(fetchMock).toHaveBeenCalledTimes(4)
  })

  it('rejects invalid collections before network access', async () => {
    const fetchMock = stub()
    await expect(
      uploadSources([first, first, first, first, first], 'receipt', {
        context,
      }),
    ).rejects.toThrow('4 files maximum')
    expect(
      validateUploadFiles([new File(['x'], 'bad.txt', { type: 'text/plain' })]),
    ).toBe('Unsupported format')
    const tooLarge = new File(['x'], 'large.jpg', { type: 'image/jpeg' })
    Object.defineProperty(tooLarge, 'size', { value: 10 * 1024 * 1024 + 1 })
    expect(validateUploadFiles([tooLarge])).toContain('10 MiB')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('rejects reordered or changed files when resuming a document', async () => {
    const fetchMock = stub(
      json(presign),
      new Response(null),
      new Response(null, { status: 503 }),
    )
    let session: UploadSession | undefined
    await expect(
      uploadSources([first, second], 'receipt', {
        context,
        onProgress: (value) => {
          session = value
        },
      }),
    ).rejects.toThrow()
    await expect(
      uploadSources([second, first], 'receipt', { context, session }),
    ).rejects.toThrow('Sources changed')
    await expect(
      uploadSources([first, second], 'recipe', { context, session }),
    ).rejects.toThrow('Sources changed')
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })

  it('strips unrecognized completion fields including legacy jobId and records safe stage timings without filenames or URLs', async () => {
    const fetchMock = stub(
      json(presign),
      new Response(null),
      new Response(null),
      json({
        ...complete,
        jobId: 'lease:secret-token-value',
        extraDebug: 'must-be-stripped',
      }),
    )
    const events: unknown[] = []
    const result = await uploadSources([first, second], 'receipt', {
      context,
      onTelemetry: (event) => events.push(event),
    })

    expect(result).toEqual(complete)
    expect('jobId' in result).toBe(false)
    expect('extraDebug' in result).toBe(false)
    expect(fetchMock).toHaveBeenCalledTimes(4)
    expect(events).toHaveLength(1)
    expect(events[0]).toMatchObject({
      kind: 'receipt',
      outcome: 'success',
      stage: 'completion',
      uploadId: 'group-1',
      sourceCount: 2,
      uploadedCount: 2,
    })
    const serialized = JSON.stringify(events)
    expect(serialized).not.toContain('first.jpg')
    expect(serialized).not.toContain('second.pdf')
    expect(serialized).not.toContain('https://storage.test')
    expect(serialized).not.toContain('lease:secret-token-value')
  })

  it('classifies interrupted transfers and optional queue unavailability cleanly without leaking file or URL details', async () => {
    const controller = new AbortController()
    const abortError = new DOMException('Aborted', 'AbortError')
    const abortFetch = vi
      .fn<(path: string, options?: RequestInit) => Promise<Response>>()
      .mockResolvedValueOnce(json({ ...presign, sources: [sources[0]] }))
      .mockImplementationOnce(() => {
        controller.abort()
        return Promise.reject(abortError)
      })
    installFetch(abortFetch)

    const interruptedEvents: unknown[] = []
    await expect(
      uploadSources([first], 'receipt', {
        context,
        signal: controller.signal,
        onTelemetry: (event) => interruptedEvents.push(event),
      }),
    ).rejects.toThrow('Upload failed')
    expect(interruptedEvents).toHaveLength(1)
    expect(interruptedEvents[0]).toMatchObject({
      kind: 'receipt',
      outcome: 'interrupted',
      stage: 'transfer',
      reason: 'aborted',
      uploadId: 'group-1',
      sourceCount: 1,
      uploadedCount: 0,
    })
    expect(JSON.stringify(interruptedEvents)).not.toContain('first.jpg')
    expect(JSON.stringify(interruptedEvents)).not.toContain(
      'https://storage.test',
    )

    stub(
      json({ ...presign, sources: [sources[0]] }),
      new Response(null),
      json({ ...complete, queued: false, reason: 'queue_unavailable' }),
    )
    const queueEvents: unknown[] = []
    await expect(
      uploadSources([first], 'receipt', {
        context,
        onTelemetry: (event) => queueEvents.push(event),
      }),
    ).rejects.toThrow('Upload failed')
    expect(queueEvents).toHaveLength(1)
    expect(queueEvents[0]).toMatchObject({
      kind: 'receipt',
      outcome: 'queue_unavailable',
      stage: 'completion',
      reason: 'queue_unavailable',
      uploadId: 'group-1',
      sourceCount: 1,
      uploadedCount: 1,
    })
  })
})
