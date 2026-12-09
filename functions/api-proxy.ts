export type ProxyContext = {
  request: Request;
  env: { VITE_API_BASE_URL?: string };
};

function configuredOrigin(value: string | undefined): URL | null {
  if (!value || value.trim() === '') return null;
  const candidate = value.trim();
  try {
    const target = new URL(candidate);
    const bareOrigin = target.protocol === 'https:' && target.username === '' && target.password === ''
      && target.pathname === '/' && target.search === '' && target.hash === '';
    return bareOrigin ? target : null;
  } catch {
    return null;
  }
}

function proxyError(status: number, code: 'BAD_GATEWAY' | 'UPSTREAM_ERROR', upstreamHeaders?: Headers): Response {
  const headers = new Headers({ 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  for (const name of ['retry-after', 'x-trace-id']) {
    const value = upstreamHeaders?.get(name);
    if (value) headers.set(name, value);
  }
  return new Response(JSON.stringify({
    error: { code, message: `Request failed (${status})` },
  }), { status, headers });
}

async function hasJsonErrorBody(response: Response): Promise<boolean> {
  const mediaType = response.headers.get('content-type')?.split(';', 1)[0]?.trim().toLowerCase();
  if (mediaType !== 'application/json' && !mediaType?.endsWith('+json')) return false;
  try {
    await response.clone().json();
    return true;
  } catch {
    return false;
  }
}

/**
 * Forwards `/api/*` to the Nest API while the browser stays on the Pages origin.
 * Passes successful and JSON error responses through to preserve session cookies and sync streams.
 */
export async function proxyApiRequest(context: ProxyContext, fetchImpl: typeof fetch = fetch): Promise<Response> {
  const target = configuredOrigin(context.env.VITE_API_BASE_URL);
  if (!target) return proxyError(502, 'BAD_GATEWAY');

  const incoming = new URL(context.request.url);
  const destination = new URL(`${incoming.pathname}${incoming.search}`, target.origin);
  const headers = new Headers(context.request.headers);
  headers.delete('host');
  const method = context.request.method;
  const init: RequestInit & { duplex?: 'half' } = {
    method, headers, redirect: 'manual', signal: context.request.signal,
  };
  if (method !== 'GET' && method !== 'HEAD') {
    init.body = context.request.body;
    init.duplex = 'half';
  }
  let upstream: Response;
  try {
    upstream = await fetchImpl(destination, init);
  } catch {
    context.request.signal.throwIfAborted();
    return proxyError(502, 'BAD_GATEWAY');
  }
  if (upstream.status < 400 || await hasJsonErrorBody(upstream)) return upstream;
  context.request.signal.throwIfAborted();
  void upstream.body?.cancel().catch(() => undefined);
  return proxyError(upstream.status, 'UPSTREAM_ERROR', upstream.headers);
}
