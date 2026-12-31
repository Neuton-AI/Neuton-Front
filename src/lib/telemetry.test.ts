import { STORAGE_KEY, type TraceEvent } from '@grafana/faro-web-sdk'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { reportRenderError } from '@/components/ErrorBoundary/reportRenderError'
import { ApiError } from './api'
import {
  initializeBrowserTelemetry,
  recordCustomerAction,
  recordDocumentConfirmation,
  recordMutationOutcome,
  reportSyncEvent,
} from './telemetry'

const collector = 'https://collector.test/collect/public-test-key'
const privateValue = 'private-faro-canary'
const storageUrl = `https://storage.test/${privateValue}.png?signature=${privateValue}`
const bodySchema = z.object({
  meta: z.unknown(),
  events: z
    .array(z.object({ name: z.string(), attributes: z.unknown() }))
    .optional(),
  exceptions: z
    .array(z.object({ type: z.string(), value: z.string() }))
    .optional(),
  traces: z
    .object({
      resourceSpans: z.array(
        z.object({
          scopeSpans: z.array(
            z.object({
              spans: z.array(
                z.object({
                  name: z.string(),
                  status: z.unknown(),
                  events: z.unknown(),
                  links: z.unknown(),
                  attributes: z.array(z.unknown()),
                }),
              ),
            }),
          ),
        }),
      ),
    })
    .optional(),
})

function configureTelemetry() {
  vi.stubEnv(
    'VITE_BROWSER_FARO_COLLECTOR_URL',
    'https://collector.test/collect',
  )
  vi.stubEnv('VITE_BROWSER_FARO_APP_KEY', 'public-test-key')
  vi.stubEnv('VITE_BROWSER_FARO_API_RESOURCE_SAMPLE_RATE', '1')
  vi.stubEnv('VITE_BROWSER_FARO_TRACE_SAMPLE_RATE', '1')
}

function captureNetwork() {
  const requests: { url: string; init: RequestInit | undefined }[] = []
  vi.stubGlobal('fetch', (request: RequestInfo | URL, init?: RequestInit) => {
    const url = request instanceof Request ? request.url : String(request)
    const options = request instanceof Request ? request : init
    requests.push({ url, init: options })
    if (url === collector)
      return Promise.resolve(new Response(null, { status: 204 }))
    return Promise.resolve(
      new Response(null, { status: 503, statusText: privateValue }),
    )
  })
  return requests
}

function traceFixture(url: string, trace: TraceEvent): TraceEvent {
  const span = trace.resourceSpans?.[0]?.scopeSpans[0]?.spans?.[0]
  if (!span) throw new Error('Expected a native browser dependency span')
  const unsafeAttribute = {
    key: 'session.id',
    value: { stringValue: privateValue },
  }
  return {
    resourceSpans: [
      {
        schemaUrl: storageUrl,
        resource: { attributes: [unsafeAttribute], droppedAttributesCount: 0 },
        scopeSpans: [
          {
            scope: { name: privateValue, attributes: [unsafeAttribute] },
            spans: [
              {
                name: privateValue,
                traceId: '12345678901234567890123456789012',
                spanId: '1234567890123456',
                traceState: privateValue,
                kind: span.kind,
                startTimeUnixNano: '1785664600000000000',
                endTimeUnixNano: '1785664600001000000',
                status: {
                  code: span.status.code,
                  message: privateValue,
                },
                attributes: [
                  { key: 'url.full', value: { stringValue: url } },
                  {
                    key: 'http.request.method',
                    value: { stringValue: 'POST' },
                  },
                  {
                    key: 'http.response.status_code',
                    value: { intValue: 503 },
                  },
                  unsafeAttribute,
                ],
                events: [
                  {
                    name: privateValue,
                    timeUnixNano: '1',
                    attributes: [unsafeAttribute],
                    droppedAttributesCount: 0,
                  },
                ],
                links: [
                  {
                    traceId: privateValue,
                    spanId: privateValue,
                    attributes: [unsafeAttribute],
                    droppedAttributesCount: 0,
                  },
                ],
                droppedAttributesCount: 0,
                droppedEventsCount: 0,
                droppedLinksCount: 0,
              },
            ],
          },
        ],
      },
    ],
  }
}

function readSpans(bodies: z.infer<typeof bodySchema>[]) {
  return bodies
    .flatMap(({ traces }) => traces?.resourceSpans ?? [])
    .flatMap(({ scopeSpans }) => scopeSpans)
    .flatMap(({ spans }) => spans)
}

function readBodyText(init?: RequestInit): string {
  if (typeof init?.body !== 'string')
    throw new Error('Expected a Faro JSON body')
  return init.body
}

afterEach(() => vi.unstubAllEnvs())

describe('browser telemetry over Faro FetchTransport', () => {
  it('skips startup on the Google completion document with or without the fragment', () => {
    configureTelemetry()
    const requests = captureNetwork()
    for (const path of [
      `/auth/complete#completionId=${privateValue}`,
      `/auth/complete/?state=${privateValue}`,
      `/AUTH/%63omplete?code=${privateValue}`,
    ]) {
      history.replaceState(null, '', path)
      expect(initializeBrowserTelemetry()).toBeUndefined()
    }
    expect(requests).toEqual([])
    expect(sessionStorage.getItem(STORAGE_KEY)).toBeNull()
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull()
  })

  it('serializes only reviewed data and keeps trace propagation on the approved API', async () => {
    configureTelemetry()
    const requests = captureNetwork()
    const apiUrl = `${location.origin}/api/v1/orders/${privateValue}?token=${privateValue}#${privateValue}`
    history.replaceState(
      null,
      '',
      `/orders/${privateValue}?q=${privateValue}#${privateValue}`,
    )
    const sdk = initializeBrowserTelemetry()
    expect(sdk).toBeDefined()
    if (!sdk) throw new Error('Expected the real Faro SDK to initialize')
    expect(sdk.api.getSession()?.id).toBeUndefined()

    // Exercise the transport boundary even if later code supplies extra metadata.
    sdk.api.setSession({ id: privateValue, attributes: { isSampled: 'true' } })
    sdk.api.setUser({ email: `${privateValue}@test.invalid` })
    sdk.metas.add({ browser: { userAgent: privateValue } })

    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    console.warn(privateValue)
    sdk.api.pushLog([privateValue])
    sdk.api.pushError(new Error(privateValue))
    sdk.api.pushEvent('faro.navigation', { name: apiUrl })
    sdk.api.pushEvent('faro.tracing.fetch', { 'url.full': apiUrl })
    const syncRunId = crypto.randomUUID()
    const diagnosticId = crypto.randomUUID()
    const mutationId = crypto.randomUUID()
    reportSyncEvent({
      operation: 'browser.sync.persistence',
      outcome: 'failed',
      owner: 'browser',
      reason: 'storage',
      syncRunId,
      diagnosticId,
    })
    sdk.api.pushEvent('browser_sync_run', {
      operation: 'browser.sync.mutation',
      outcome: 'deferred',
      reason: 'offline',
      owner: 'browser',
      diagnosticId,
      mutationId,
      syncRunId: privateValue,
      accessKey: privateValue,
      cursor: privateValue,
      document: privateValue,
      storageKey: privateValue,
      pageCount: '10000000',
    })
    const actionId = 'c723aaa6-6ce3-4251-8601-050bb5dd5c17'
    const documentId = '40f4f825-5265-4e65-9a75-6b4c9425f89a'
    const confirmationDiagnosticId = 'da7857e3-7762-40e7-88e0-fc57474b4043'
    const confirmation = { documentId, actionId }
    const startedAt = Date.now()
    const confirmationName = 'browser_document_confirmation_completed'
    recordDocumentConfirmation(
      { ...confirmation, kind: 'receipt' },
      startedAt,
      {
        error: new ApiError(
          privateValue,
          422,
          'INVALID_ITEMS',
          undefined,
          confirmationDiagnosticId,
        ),
      },
    )
    recordDocumentConfirmation({ ...confirmation, kind: 'recipe' }, startedAt, {
      error: new ApiError(
        privateValue,
        504,
        'GATEWAY_TIMEOUT',
        undefined,
        confirmationDiagnosticId,
      ),
    })
    recordDocumentConfirmation({ ...confirmation, kind: 'recipe' }, startedAt, {
      status: 'verified',
      conflicted: false,
    })
    sdk.api.pushEvent(confirmationName, {
      ...confirmation,
      kind: 'receipt',
      stage: 'api',
      outcome: 'unconfirmed',
      durationMs: '7',
      diagnosticId: privateValue,
      body: privateValue,
    })
    sdk.api.pushEvent(confirmationName, {
      ...confirmation,
      documentId: privateValue,
      kind: 'receipt',
      stage: 'commit',
      outcome: 'committed',
      durationMs: '7',
    })
    const orderMutationId = '99999999-aaaa-4bbb-8ccc-dddddddddddd'
    const orderEntityId = 'eeeeeeee-ffff-4000-8111-222222222222'
    recordMutationOutcome({
      operation: 'inventory.change',
      stage: 'queued_local',
      outcome: 'queued',
      mutationId: orderMutationId,
    })
    recordMutationOutcome({
      operation: 'inventory.change',
      stage: 'confirmed',
      outcome: 'succeeded',
      mutationId: orderMutationId,
      durationMs: 18,
    })
    recordMutationOutcome({
      operation: 'inventory.change',
      stage: 'confirmed',
      outcome: 'succeeded',
      mutationId: orderMutationId,
      durationMs: 19,
    })
    sdk.api.pushEvent('browser_mutation_completed', {
      operation: 'order.cancel',
      stage: 'confirmed',
      outcome: 'succeeded',
      mutationId: '12345678-1234-4123-8123-1234567890ab',
      orderId: orderEntityId,
      customerName: privateValue,
      notes: privateValue,
      items: privateValue,
    })
    for (const [url, status] of [
      [apiUrl, '503'],
      [apiUrl, '204'],
      [storageUrl, '403'],
      [
        `${location.origin}/storage/${privateValue}?signature=${privateValue}`,
        '403',
      ],
      [`${location.origin}/api/v1/auth/complete?code=${privateValue}`, '400'],
    ]) {
      if (!url || !status) throw new Error('Invalid synthetic resource')
      sdk.api.pushEvent('faro.performance.resource', {
        name: url,
        responseStatus: status,
        duration: '25',
        'session.id': privateValue,
      })
    }
    reportRenderError('/orders/test-order', new Error(privateValue))
    reportRenderError(
      '/orders/test-order',
      new TypeError(
        `Failed to fetch dynamically imported module: ${storageUrl}`,
      ),
    )
    const traceExport = vi.spyOn(sdk.api, 'pushTraces')
    await fetch(apiUrl)
    await fetch(storageUrl)
    await fetch(`${location.origin}/api/v1/auth/complete?code=${privateValue}`)

    const getPosts = () => requests.filter(({ url }) => url === collector)
    const getBodies = () =>
      getPosts().map(({ init }) =>
        bodySchema.parse(JSON.parse(readBodyText(init))),
      )
    await vi.waitFor(
      () => {
        expect(readSpans(getBodies())).toContainEqual(
          expect.objectContaining({ name: 'GET /api/v1/orders' }),
        )
      },
      { timeout: 3500 },
    )
    const nativeTrace = traceExport.mock.calls.at(0)?.[0]
    if (!nativeTrace) throw new Error('Expected a native Faro trace export')
    sdk.api.pushTraces(traceFixture(apiUrl, nativeTrace))
    sdk.api.pushTraces(traceFixture(storageUrl, nativeTrace))
    await vi.waitFor(() => {
      expect(readSpans(getBodies())).toContainEqual(
        expect.objectContaining({ name: 'POST /api/v1/orders' }),
      )
    })

    const posts = getPosts()
    for (const { init } of posts) {
      const headers = new Headers(init?.headers)
      expect(headers.has('x-faro-session-id')).toBe(false)
      expect(headers.has('traceparent')).toBe(false)
      expect(init?.credentials).toBe('omit')
      expect(init?.referrerPolicy).toBe('no-referrer')
      expect(readBodyText(init)).not.toMatch(
        /private-faro-canary|storage\.test|session|userAgent|statusText|faro\.tracing|\/auth\//i,
      )
    }
    const bodies = getBodies()
    expect(bodies.map(({ meta }) => meta)).toEqual(
      posts.map(() => ({
        app: { name: 'Neuton-Front', environment: 'test', version: 'dev' },
        page: { url: `${location.origin}/orders/:id` },
      })),
    )
    const allEvents = bodies.flatMap(({ events }) => events ?? [])
    const events = allEvents.filter(
      ({ name }) => name === 'faro.performance.resource',
    )
    expect(events).toHaveLength(1)
    expect(events[0]?.name).toBe('faro.performance.resource')
    expect(events[0]?.attributes).toMatchObject({
      name: '/api/v1/orders',
      responseStatus: '503',
      durationMs: '25',
      outcome: 'failed',
    })
    const syncEvents = allEvents.filter(
      ({ name }) => name === 'browser_sync_run',
    )
    expect(syncEvents.map(({ attributes }) => attributes)).toEqual([
      expect.objectContaining({
        operation: 'browser.sync.persistence',
        outcome: 'failed',
        owner: 'browser',
        reason: 'storage',
        diagnosticId,
        syncRunId,
      }),
      expect.objectContaining({
        operation: 'browser.sync.mutation',
        outcome: 'deferred',
        owner: 'browser',
        reason: 'offline',
        mutationId,
      }),
    ])
    expect(syncEvents[1]?.attributes).not.toHaveProperty('diagnosticId')
    expect(syncEvents[1]?.attributes).not.toHaveProperty('syncRunId')
    expect(syncEvents[1]?.attributes).not.toHaveProperty('pageCount')
    const confirmations = allEvents
      .filter(({ name }) => name === confirmationName)
      .map(({ attributes }) => attributes)
    expect(confirmations).toHaveLength(4)
    expect(confirmations).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          ...confirmation,
          kind: 'receipt',
          stage: 'validation',
          outcome: 'rejected',
          diagnosticId: confirmationDiagnosticId,
        }),
        expect.objectContaining({
          ...confirmation,
          kind: 'recipe',
          stage: 'api',
          outcome: 'timeout',
          diagnosticId: confirmationDiagnosticId,
        }),
        expect.objectContaining({
          ...confirmation,
          kind: 'recipe',
          stage: 'commit',
          outcome: 'committed',
        }),
        expect.objectContaining({
          ...confirmation,
          kind: 'receipt',
          stage: 'api',
          outcome: 'unconfirmed',
          durationMs: '7',
        }),
      ]),
    )
    for (const attributes of confirmations) {
      expect(attributes).not.toHaveProperty('traceId')
      expect(attributes).not.toHaveProperty('body')
    }
    expect(
      confirmations.find(
        (attributes) =>
          typeof attributes === 'object' &&
          attributes !== null &&
          'outcome' in attributes &&
          attributes.outcome === 'unconfirmed',
      ),
    ).not.toHaveProperty('diagnosticId')
    const mutations = allEvents
      .filter(({ name }) => name === 'browser_mutation_completed')
      .map(({ attributes }) => attributes)
    expect(mutations).toEqual([
      expect.objectContaining({
        operation: 'inventory.change',
        stage: 'queued_local',
        outcome: 'queued',
        mutationId: orderMutationId,
      }),
      expect.objectContaining({
        operation: 'inventory.change',
        stage: 'confirmed',
        outcome: 'succeeded',
        mutationId: orderMutationId,
        durationMs: '18',
      }),
      expect.objectContaining({
        operation: 'order.cancel',
        stage: 'confirmed',
        outcome: 'succeeded',
        orderId: orderEntityId,
      }),
    ])
    for (const attributes of mutations) {
      expect(attributes).not.toHaveProperty('customerName')
      expect(attributes).not.toHaveProperty('notes')
      expect(attributes).not.toHaveProperty('items')
    }
    expect(bodies.flatMap(({ exceptions }) => exceptions ?? [])).toEqual([
      expect.objectContaining({
        type: 'ReactRenderError',
        value: 'React render failed',
      }),
      expect.objectContaining({
        type: 'ChunkLoadError',
        value: 'Application chunk failed to load',
      }),
    ])
    const span = readSpans(bodies).find(
      ({ name }) => name === 'POST /api/v1/orders',
    )
    expect(span).toMatchObject({ status: { code: 2 }, events: [], links: [] })
    expect(span?.attributes).toContainEqual({
      key: 'http.response.status_code',
      value: { intValue: 503 },
    })

    const requestsTo = (url: string) =>
      requests.filter((request) => request.url === url)
    expect(requestsTo(apiUrl)).toHaveLength(1)
    const apiHeaders = new Headers(requestsTo(apiUrl)[0]?.init?.headers)
    expect(apiHeaders.get('traceparent')).toMatch(
      /^00-[\da-f]{32}-[\da-f]{16}-01$/,
    )
    expect(
      new Headers(requestsTo(storageUrl)[0]?.init?.headers).has('traceparent'),
    ).toBe(false)
    const authRequest = requests.find(({ url }) =>
      url.includes('/api/v1/auth/complete'),
    )
    expect(new Headers(authRequest?.init?.headers).has('traceparent')).toBe(
      false,
    )

    const actionDiagnosticId = '40f4f825-5265-4e65-9a75-6b4c9425f89a'
    const customerAction = 'neuton.customer_action'
    const rejectedSignIn = {
      operation: 'auth.sign_in',
      stage: 'submit',
      outcome: 'rejected',
      httpStatus: '401',
      durationMs: '12',
      diagnosticId: actionDiagnosticId,
    }
    history.replaceState(
      null,
      '',
      `/signin?next=${privateValue}#${privateValue}`,
    )
    sdk.api.pushEvent(customerAction, {
      ...rejectedSignIn,
      level: 'error',
      email: privateValue,
      password: privateValue,
      errorCode: 'UNAPPROVED_CODE',
      'session.id': privateValue,
    })
    sdk.api.pushEvent(customerAction, {
      ...rejectedSignIn,
      stage: privateValue,
    })

    history.replaceState(null, '', `/settings/plan?token=${privateValue}`)
    recordCustomerAction(
      { operation: 'billing.checkout', stage: 'overlay', outcome: 'dismissed' },
      performance.now(),
    )
    const getActionEvents = () =>
      getBodies().flatMap(
        ({ events }) =>
          events?.filter(({ name }) => name === customerAction) ?? [],
      )
    await vi.waitFor(() => {
      expect(getActionEvents()).toHaveLength(2)
    })
    const eventsAfterActions = getActionEvents()
    const { durationMs } = z
      .object({ durationMs: z.string().regex(/^\d+$/) })
      .parse(eventsAfterActions[1]?.attributes)
    const envelope = {
      schemaVersion: '1',
      service: 'Neuton-Front',
      environment: 'test',
      version: 'dev',
      entryPoint: 'browser',
      event: 'browser_customer_action',
      level: 'info',
    }
    expect(eventsAfterActions).toEqual([
      {
        name: customerAction,
        attributes: { ...envelope, ...rejectedSignIn, route: '/signin' },
      },
      {
        name: customerAction,
        attributes: {
          ...envelope,
          operation: 'billing.checkout',
          stage: 'overlay',
          outcome: 'dismissed',
          route: '/settings/plan',
          durationMs,
        },
      },
    ])
    for (const { init } of getPosts().slice(posts.length)) {
      expect(readBodyText(init)).not.toMatch(
        /private-faro-canary|session|userAgent/,
      )
      expect(new Headers(init?.headers).has('x-faro-session-id')).toBe(false)
    }
    const postCount = getPosts().length
    history.replaceState(null, '', `/auth/complete?code=${privateValue}`)
    sdk.api.pushEvent('faro.performance.resource', {
      name: apiUrl,
      responseStatus: '401',
    })
    sdk.api.pushEvent(customerAction, rejectedSignIn)
    recordCustomerAction(
      { operation: 'auth.sign_in', stage: 'confirm', outcome: 'succeeded' },
      performance.now(),
    )
    reportRenderError('/auth/complete', new Error(privateValue))
    window.dispatchEvent(new Event('pagehide'))
    await new Promise((resolve) => setTimeout(resolve, 300))
    expect(getPosts()).toHaveLength(postCount)
    expect(sessionStorage.getItem(STORAGE_KEY)).toBeNull()
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull()
  })
})
