import { afterEach, describe, expect, it, vi } from 'vitest'
import { requireTestValue } from '@/test/requireTestValue'
import {
  connectLiveEvents,
  connectLiveSync,
  createSyncScheduler,
  readSyncEvents,
} from './liveSync'

describe('live sync', () => {
  afterEach(() => vi.restoreAllMocks())
  it('retries an unavailable invitation stream and refreshes the inbox on connection', async () => {
    vi.useFakeTimers()
    vi.spyOn(Math, 'random').mockReturnValue(0)
    const fetch = vi
      .fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>()
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(
        new Response(
          'event: reconcile\ndata: {}\n\nevent: invitations-changed\ndata: {}\n\n',
          {
            headers: { 'content-type': 'text/event-stream' },
          },
        ),
      )
    vi.stubGlobal('fetch', fetch)
    const receive = vi.fn()
    const stop = connectLiveEvents(
      '/api/v1/shop-invitations/events',
      { sessionId: 'session' },
      receive,
      ['invitations-changed'],
    )
    await vi.advanceTimersByTimeAsync(1000)
    expect(fetch).toHaveBeenCalledTimes(2)
    const init = requireTestValue(requireTestValue(fetch.mock.calls[1])[1])
    expect(init.headers).toEqual({
      'x-session-id': 'session',
      Accept: 'text/event-stream',
    })
    expect(receive).toHaveBeenCalledTimes(1)
    stop()
  })
  it('reconnects a dropped stream using same-origin cookies and reconciles again', async () => {
    vi.useFakeTimers()
    vi.spyOn(Math, 'random').mockReturnValue(0)
    const fetch = vi
      .fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>()
      .mockImplementation(() =>
        Promise.resolve(
          new Response('event: reconcile\ndata: {}\n\n', {
            headers: { 'content-type': 'text/event-stream' },
          }),
        ),
      )
    vi.stubGlobal('fetch', fetch)
    const receive = vi.fn()
    const stop = connectLiveSync({ shopId: 'shop' }, receive)
    await vi.advanceTimersByTimeAsync(0)
    expect(receive).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1000)
    expect(receive).toHaveBeenCalledTimes(2)
    expect(requireTestValue(fetch.mock.calls[0])[0]).toBe('/api/v1/sync/events')
    const init = requireTestValue(requireTestValue(fetch.mock.calls[0])[1])
    expect(init.credentials).toBe('same-origin')
    expect(init.headers).toMatchObject({
      'x-shop-id': 'shop',
    })
    stop()
    await vi.advanceTimersByTimeAsync(60000)
    expect(fetch).toHaveBeenCalledTimes(2)
  })
  it('adds jitter to reconnect backoff, caps the total, and cancels pending reconnects', async () => {
    vi.useFakeTimers()
    vi.spyOn(Math, 'random').mockReturnValue(0.75)
    const fetch = vi.fn().mockRejectedValue(new Error('offline'))
    vi.stubGlobal('fetch', fetch)
    const stop = connectLiveSync({ shopId: 'shop' }, vi.fn())
    await vi.advanceTimersByTimeAsync(0)
    for (const delay of [2500, 3500, 5500, 9500, 17500, 30000, 30000]) {
      const calls = fetch.mock.calls.length
      await vi.advanceTimersByTimeAsync(delay - 1)
      expect(fetch).toHaveBeenCalledTimes(calls)
      await vi.advanceTimersByTimeAsync(1)
      expect(fetch).toHaveBeenCalledTimes(calls + 1)
    }
    stop()
    const calls = fetch.mock.calls.length
    await vi.advanceTimersByTimeAsync(60000)
    expect(fetch).toHaveBeenCalledTimes(calls)
  })

  it('resets exponential backoff after reconciliation while retaining jitter', async () => {
    vi.useFakeTimers()
    vi.spyOn(Math, 'random').mockReturnValue(0.5)
    const fetch = vi
      .fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(
        new Response('event: reconcile\ndata: {}\n\n', {
          headers: { 'content-type': 'text/event-stream' },
        }),
      )
      .mockRejectedValue(new Error('offline again'))
    vi.stubGlobal('fetch', fetch)
    const receive = vi.fn()
    const stop = connectLiveSync({ shopId: 'shop' }, receive)
    await vi.advanceTimersByTimeAsync(2000)
    expect(receive).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1999)
    expect(fetch).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(1)
    expect(fetch).toHaveBeenCalledTimes(3)
    stop()
  })

  it.each([401, 403])(
    'does not reconnect after authorization failure %s',
    async (status) => {
      vi.useFakeTimers()
      const fetch = vi.fn().mockResolvedValue(new Response(null, { status }))
      vi.stubGlobal('fetch', fetch)
      const onInvalid = vi.fn()
      const stop = connectLiveSync({ shopId: 'shop', onInvalid }, vi.fn())
      await vi.advanceTimersByTimeAsync(60000)
      expect(fetch).toHaveBeenCalledTimes(1)
      expect(onInvalid).toHaveBeenCalledExactlyOnceWith(status)
      stop()
    },
  )

  it('ignores hints from a stream response that arrives after a scope change', async () => {
    vi.useFakeTimers()
    const scope = new AbortController()
    let finish!: (value: Response) => void
    const fetch = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          finish = resolve
        }),
    )
    vi.stubGlobal('fetch', fetch)
    const receive = vi.fn()
    const stop = connectLiveSync(
      { shopId: 'old-shop', signal: scope.signal },
      receive,
    )
    scope.abort()
    finish(
      new Response('event: reconcile\ndata: {}\n\n', {
        headers: { 'content-type': 'text/event-stream' },
      }),
    )
    await vi.advanceTimersByTimeAsync(60000)
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(receive).not.toHaveBeenCalled()
    stop()
  })

  it('retries failed synchronization, and disposal stops retry work', async () => {
    vi.useFakeTimers()
    const run = vi
      .fn()
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValue(undefined)
    const scheduler = createSyncScheduler(run)
    scheduler.request()
    await vi.advanceTimersByTimeAsync(3000)
    expect(run).toHaveBeenCalledTimes(2)
    scheduler.stop()
    scheduler.request()
    await vi.advanceTimersByTimeAsync(60000)
    expect(run).toHaveBeenCalledTimes(2)
  })
  it('schedules automatic reconciliation at the pending transfer deadline and coalesces hints during backoff', async () => {
    vi.useFakeTimers()
    const retryAt = Date.now() + 90_000
    const run = vi
      .fn()
      .mockResolvedValueOnce(retryAt)
      .mockResolvedValueOnce(retryAt)
      .mockResolvedValue(undefined)
    const scheduler = createSyncScheduler(run)
    scheduler.request()
    await vi.advanceTimersByTimeAsync(100)
    scheduler.request()
    scheduler.request()
    await vi.advanceTimersByTimeAsync(2_899)
    expect(run).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(run).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(86_999)
    expect(run).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(1)
    expect(run).toHaveBeenCalledTimes(3)
    scheduler.stop()
  })
  it('waits for a retry deadline beyond the maximum timer delay', async () => {
    vi.useFakeTimers()
    const delay = 2 ** 31 + 1000
    const run = vi
      .fn()
      .mockResolvedValueOnce(Date.now() + delay)
      .mockResolvedValue(undefined)
    const scheduler = createSyncScheduler(run)
    scheduler.request()
    await vi.advanceTimersByTimeAsync(delay - 1)
    expect(run).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(run).toHaveBeenCalledTimes(2)
    scheduler.stop()
  })
  it('retains an event arriving during synchronization and coalesces its burst', async () => {
    let release!: () => void
    const run = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<void>((resolve) => {
            release = resolve
          }),
      )
      .mockResolvedValue(undefined)
    const scheduler = createSyncScheduler(run)
    scheduler.request()
    scheduler.request()
    scheduler.request()
    release()
    await vi.waitFor(() => {
      expect(run).toHaveBeenCalledTimes(2)
    })
    scheduler.stop()
  })
  it('reads split SSE frames and ignores heartbeats', async () => {
    const receive = vi.fn()
    const encoder = new TextEncoder()
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        for (const part of [
          ': heartbeat\n\nevent: recon',
          'cile\r\ndata: {}\r\n\r',
          '\nevent: document-change\ndata: {}\n\n',
        ])
          controller.enqueue(encoder.encode(part))
        controller.close()
      },
    })
    await readSyncEvents(stream, receive)
    expect(receive).toHaveBeenCalledTimes(2)
  })
})
