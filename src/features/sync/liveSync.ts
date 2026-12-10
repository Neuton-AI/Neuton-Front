import { ApiError } from '@/lib/api';

/** One active run plus a trailing run for hints received while it is busy. */
export function createSyncScheduler(run: () => Promise<number | void>) {
  let dirty = false,
    running = false,
    stopped = false;
  const retryInterval = 3000;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let scheduledAt = Infinity;
  let nextHintAt = 0;
  const schedule = (at: number) => {
    if (stopped || at >= scheduledAt) return;
    clearTimeout(timer);
    scheduledAt = at;
    const delay = Math.min(2_147_483_647, Math.max(0, at - Date.now()));
    timer = setTimeout(() => {
      scheduledAt = Infinity;
      timer = undefined;
      if (Date.now() < at) {
        schedule(at);
        return;
      }
      dirty = true;
      void drain();
    }, delay);
  };
  const defer = (retryAt: number) => {
    // New changes can still be reconciled during backoff. Coalesce hints to
    // keep a burst from repeatedly checking metadata for the same failed pull.
    nextHintAt = Date.now() + retryInterval;
    schedule(dirty ? Math.min(nextHintAt, retryAt) : retryAt);
  };
  const drain = async () => {
    running = true;
    try {
      while (dirty && !stopped) {
        dirty = false;
        const retryAt = await run();
        if (retryAt !== undefined) {
          defer(retryAt);
          return;
        }
      }
    } catch (error) {
      if (error instanceof ApiError && (error.status === 401 || error.status === 403)) return;
      defer(Date.now() + retryInterval);
    } finally {
      running = false;
    }
  };
  return {
    request() {
      if (stopped) return;
      dirty = true;
      if (running) return;
      if (timer !== undefined) schedule(nextHintAt);
      else void drain();
    },
    stop() {
      stopped = true;
      dirty = false;
      clearTimeout(timer);
    },
  };
}

export async function readSyncEvents(
  body: ReadableStream<Uint8Array>,
  receive: () => void,
  eventNames: readonly string[] = ['reconcile', 'document-change'],
) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) return;
      buffer += decoder.decode(value, { stream: true });
      let boundary: RegExpExecArray | null;
      while ((boundary = /\r?\n\r?\n/.exec(buffer))) {
        const frame = buffer.slice(0, boundary.index);
        buffer = buffer.slice(boundary.index + boundary[0].length);
        const eventName = /^event: ([^\r\n]+)\r?$/m.exec(frame)?.[1];
        if (eventName && eventNames.includes(eventName)) receive();
      }
      if (buffer.length > 65536) throw new Error('Invalid sync event stream');
    }
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}

/** Provider-independent HTTP stream using the same-origin session cookie. */
export function connectLiveSync(
  context: { shopId: string; sessionId?: string | null; signal?: AbortSignal; onInvalid?: (status: number) => void },
  receive: () => void,
) {
  return connectLiveEvents('/api/v1/sync/events', context, receive);
}

export function connectLiveEvents(
  path: string,
  context: { shopId?: string; sessionId?: string | null; signal?: AbortSignal; onInvalid?: (status: number) => void },
  receive: () => void,
  eventNames?: readonly string[],
) {
  const controller = new AbortController();
  let retry: ReturnType<typeof setTimeout> | undefined;
  let watchdog: ReturnType<typeof setTimeout> | undefined;
  let attempt = 0;
  const connect = async () => {
    const connection = new AbortController();
    const abort = () => connection.abort();
    controller.signal.addEventListener('abort', abort, { once: true });
    const touch = () => {
      clearTimeout(watchdog);
      watchdog = setTimeout(() => connection.abort(), 45000);
    };
    try {
      touch();
      const response = await fetch(path, {
        headers: {
          ...(context.shopId ? { 'x-shop-id': context.shopId } : {}),
          ...(context.sessionId ? { 'x-session-id': context.sessionId } : {}),
          Accept: 'text/event-stream',
        },
        signal: connection.signal,
        credentials: 'same-origin',
      });
      if (controller.signal.aborted) return;
      const terminalStatus = context.shopId ? 503 : 404;
      if (response.status === 401 || response.status === 403 || response.status === terminalStatus) {
        if (!controller.signal.aborted) context.onInvalid?.(response.status);
        return;
      }
      if (
        !response.ok ||
        !response.body ||
        !response.headers.get('content-type')?.includes('text/event-stream')
      )
        throw new Error('Sync stream unavailable');
      // Touch the watchdog on bytes, including heartbeat comments.
      const monitored = response.body.pipeThrough(
        new TransformStream<Uint8Array, Uint8Array>({
          transform(chunk, output) {
            touch();
            output.enqueue(chunk);
          },
        }),
      );
      await readSyncEvents(monitored, () => {
        if (controller.signal.aborted) return;
        attempt = 0;
        receive();
      }, eventNames);
    } catch {
      /* Reconnect and reconcile after transport failure. */
    } finally {
      clearTimeout(watchdog);
      controller.signal.removeEventListener('abort', abort);
    }
    if (!controller.signal.aborted)
      retry = setTimeout(
        () => {
          void connect();
        },
        Math.min(
          30000,
          1000 * 2 ** Math.min(attempt++, 5) + Math.random() * 2000,
        ),
      );
  };
  const stop = () => {
    controller.abort();
    clearTimeout(retry);
    clearTimeout(watchdog);
    context.signal?.removeEventListener('abort', stop);
  };
  if (!context.signal?.aborted) {
    context.signal?.addEventListener('abort', stop, { once: true });
    void connect();
  }
  return stop;
}
