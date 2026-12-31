import {
  BaseInstrumentation,
  type BeforeSendHook,
  type EventAttributes,
  FetchTransport,
  faro,
  getTransportBody,
  type Instrumentation,
  InternalLoggerLevel,
  initializeFaro,
  type MetaApp,
  type TraceEvent,
  type TransportItem,
  TransportItemType,
} from '@grafana/faro-web-sdk'
import {
  getDefaultOTELInstrumentations,
  TracingInstrumentation,
} from '@grafana/faro-web-tracing'
import { matchPath } from 'react-router-dom'
import { z } from 'zod'
import { ApiError, parseDiagnosticId } from './api'

export const browserFailure = {
  render: {
    type: 'ReactRenderError',
    event: 'browser_render_failed',
    message: 'React render failed',
  },
  chunk: {
    type: 'ChunkLoadError',
    event: 'browser_chunk_load_failed',
    message: 'Application chunk failed to load',
  },
} as const

const pageRoutes = [
  '/',
  '/landing',
  '/error',
  '/dashboard',
  '/catalog',
  '/orders',
  '/orders/new',
  '/orders/:id',
  '/catalog/recipes/:id',
  '/catalog/recipes/:id/edit',
  '/catalog/receipts/:id',
  '/settings',
  '/settings/shop',
  '/settings/team',
  '/settings/plan',
  '/settings/invites',
  '/settings/security',
  '/capture',
]
const sensitivePage = /^\/+(?:auth|signin|signup)(?:\/|$)/i
const completionPage = /^\/+auth\/complete\/*$/i
const apiPath =
  /^\/api\/v1\/(orders|recipes|receipts|inventory|inventory-adjustments|items|uploads|analytics|sync|billing|shop-settings|shops|team|catalog)(?:[/?#]|$)/
const httpMethod = /^(?:GET|HEAD|POST|PUT|PATCH|DELETE|OPTIONS)$/
const isoTimestamp = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/
const traceId = /^(?!0{32}$)[a-f0-9]{32}$/
const spanId = /^(?!0{16}$)[a-f0-9]{16}$/
const traceTime = /^\d{1,20}$/
const resourceEventName = 'faro.performance.resource'
const uploadEventName = 'browser_upload_completed'
const customerActionEventName = 'neuton.customer_action'
const syncEventName = 'browser_sync_run'
const documentConfirmationEventName = 'browser_document_confirmation_completed'
const mutationEventName = 'browser_mutation_completed'
const maxBatchBytes = 48_000
const safeIdPattern = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/
const diagnosticIdPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const uploadKinds = new Set(['receipt', 'recipe'])
const uploadOutcomes = new Set([
  'success',
  'queue_unavailable',
  'interrupted',
  'failed',
])
const uploadStages = new Set([
  'preparation',
  'transfer',
  'completion',
  'local_persistence',
])
const uploadReasons = new Set([
  'queue_unavailable',
  'aborted',
  'offline',
  'presign_failed',
  'storage_failed',
  'completion_failed',
  'persistence_failed',
])

export type UploadTelemetryEvent = {
  kind: 'receipt' | 'recipe'
  outcome: 'success' | 'queue_unavailable' | 'interrupted' | 'failed'
  stage: 'preparation' | 'transfer' | 'completion' | 'local_persistence'
  uploadId?: string
  diagnosticId?: string
  reason?:
    | 'queue_unavailable'
    | 'aborted'
    | 'offline'
    | 'presign_failed'
    | 'storage_failed'
    | 'completion_failed'
    | 'persistence_failed'
  sourceCount: number
  uploadedCount: number
  preparationMs: number
  transferMs: number
  completionMs: number
  totalMs: number
}

function safeNonNegativeInt(value: unknown): string | undefined {
  if (typeof value === 'number' && Number.isInteger(value) && value >= 0) {
    return String(value)
  }
  if (typeof value === 'string' && /^\d{1,9}$/.test(value)) {
    return String(Number(value))
  }
  return undefined
}

export function recordUploadTelemetry(record: UploadTelemetryEvent): void {
  const attributes: EventAttributes = {
    kind: record.kind,
    outcome: record.outcome,
    stage: record.stage,
    sourceCount: String(Math.max(0, Math.round(record.sourceCount))),
    uploadedCount: String(Math.max(0, Math.round(record.uploadedCount))),
    preparationMs: String(Math.max(0, Math.round(record.preparationMs))),
    transferMs: String(Math.max(0, Math.round(record.transferMs))),
    completionMs: String(Math.max(0, Math.round(record.completionMs))),
    totalMs: String(Math.max(0, Math.round(record.totalMs))),
    ...(record.uploadId &&
      safeIdPattern.test(record.uploadId) && { uploadId: record.uploadId }),
    ...(record.diagnosticId &&
      diagnosticIdPattern.test(record.diagnosticId) && {
        diagnosticId: record.diagnosticId,
      }),
    ...(record.reason && { reason: record.reason }),
  }
  try {
    faro.api.pushEvent(uploadEventName, attributes)
  } catch {
    void 0
  }
}

const customerActionOperations = [
  'auth.sign_in',
  'auth.sign_up',
  'auth.google_start',
  'billing.checkout',
] as const
const customerActionStages = [
  'submit',
  'confirm',
  'redirect',
  'prepare',
  'launch',
  'overlay',
  'verify',
  'cancel',
] as const
const customerActionOutcomes = [
  'succeeded',
  'rejected',
  'failed',
  'unconfirmed',
  'canceled',
  'ready',
  'pending',
  'existing',
  'closed',
  'launched',
  'dismissed',
  'completed',
] as const

type CustomerAction = {
  operation: (typeof customerActionOperations)[number]
  stage: (typeof customerActionStages)[number]
  outcome: (typeof customerActionOutcomes)[number]
  httpStatus?: number | undefined
  diagnosticId?: string | undefined
}

const syncEventFields = z.object({
  operation: z.enum([
    'browser.sync',
    'browser.sync.changes',
    'browser.sync.mutation',
    'browser.sync.pull',
    'browser.sync.persistence',
  ]),
  outcome: z.enum(['succeeded', 'failed', 'deferred']),
  reason: z.enum([
    'none',
    'offline',
    'timeout',
    'network',
    'storage',
    'reconciliation',
    'http_error',
    'conflict',
    'unknown',
  ]),
  owner: z.enum(['browser', 'http']),
})

export type BrowserSyncEventInput = z.infer<typeof syncEventFields> & {
  syncRunId?: string
  mutationId?: string
  diagnosticId?: string
  pageCount?: number
  resetCount?: number
  documentCount?: number
  httpStatus?: number
}

type DocumentConfirmation = {
  kind: 'receipt' | 'recipe'
  documentId: string
  actionId: string
}

type ConfirmationResult =
  { status: unknown; conflicted: boolean } | { error: unknown }

function confirmationOutcome(result: ConfirmationResult) {
  if ('status' in result) {
    if (result.conflicted) return { stage: 'api', outcome: 'rejected' }
    if (result.status === 'verified') {
      return { stage: 'commit', outcome: 'committed' }
    }
    return { stage: 'api', outcome: 'unconfirmed' }
  }
  const { error } = result
  const status = error instanceof ApiError ? error.status : undefined
  if (
    status === 408 ||
    status === 504 ||
    (error instanceof Error && error.name === 'TimeoutError')
  ) {
    return { stage: 'api', outcome: 'timeout' }
  }
  if (status === 400 || status === 422) {
    return { stage: 'validation', outcome: 'rejected' }
  }
  if (error instanceof Error && error.name === 'AbortError') {
    return { stage: 'api', outcome: 'interrupted' }
  }
  return {
    stage: 'api',
    outcome:
      status !== undefined && status >= 400 && status < 500
        ? 'rejected'
        : 'unconfirmed',
  }
}

export function recordDocumentConfirmation(
  confirmation: DocumentConfirmation,
  startedAt: number,
  result: ConfirmationResult,
): void {
  const documentId = parseDiagnosticId(confirmation.documentId)
  const actionId = parseDiagnosticId(confirmation.actionId)
  if (!documentId || !actionId) return
  const diagnosticId =
    'error' in result && result.error instanceof ApiError
      ? parseDiagnosticId(result.error.diagnosticId)
      : undefined
  try {
    faro.api.pushEvent(documentConfirmationEventName, {
      kind: confirmation.kind,
      documentId,
      actionId,
      ...confirmationOutcome(result),
      durationMs: String(Math.max(0, Date.now() - startedAt)),
      ...(diagnosticId && { diagnosticId }),
    })
  } catch {
    void 0
  }
}

const mutationOperations = [
  'order.create',
  'order.update',
  'order.cancel',
  'order.deliver',
  'order.undo_delivery',
  'order.payment',
  'order.refund',
  'inventory.change',
] as const
const mutationStages = [
  'queued_local',
  'confirmed',
  'rejected',
  'failed',
] as const
const mutationOutcomes = ['queued', 'succeeded', 'rejected', 'failed'] as const

export type BrowserMutationEventInput = {
  operation: (typeof mutationOperations)[number]
  stage: (typeof mutationStages)[number]
  outcome: (typeof mutationOutcomes)[number]
  mutationId: string
  orderId?: string | undefined
  diagnosticId?: string | undefined
  httpStatus?: number | undefined
  durationMs?: number | undefined
}

const confirmedMutationIds = new Set<string>()
const maxConfirmedMutationIds = 500

export function recordMutationOutcome(input: BrowserMutationEventInput): void {
  const mutationId = parseDiagnosticId(input.mutationId)
  if (!mutationId) return
  if (input.stage === 'confirmed' && input.outcome === 'succeeded') {
    if (confirmedMutationIds.has(mutationId)) return
    if (confirmedMutationIds.size >= maxConfirmedMutationIds) {
      const oldest = confirmedMutationIds.values().next().value
      if (oldest) confirmedMutationIds.delete(oldest)
    }
    confirmedMutationIds.add(mutationId)
  }
  const orderId = parseDiagnosticId(input.orderId)
  const diagnosticId = parseDiagnosticId(input.diagnosticId)
  const httpStatus = getResourceStatus(input.httpStatus)
  const durationMs =
    input.durationMs !== undefined ? getDuration(input.durationMs) : undefined
  try {
    faro.api.pushEvent(mutationEventName, {
      operation: input.operation,
      stage: input.stage,
      outcome: input.outcome,
      mutationId,
      ...(orderId && { orderId }),
      ...(diagnosticId && { diagnosticId }),
      ...(httpStatus !== undefined && { httpStatus: String(httpStatus) }),
      ...(durationMs !== undefined && { durationMs }),
    })
  } catch {
    void 0
  }
}

type ResourceSpans = NonNullable<TraceEvent['resourceSpans']>[number]
type Span = NonNullable<ResourceSpans['scopeSpans'][number]['spans']>[number]

function parseUrl(value: unknown, base?: string): URL | undefined {
  if (typeof value !== 'string' || value.length > 4096) return
  try {
    return new URL(value, base)
  } catch {
    return undefined
  }
}

function decodePath(pathname: string): string | undefined {
  try {
    return decodeURIComponent(pathname)
  } catch {
    return undefined
  }
}

export function getPageRoute(pathname: string): string | undefined {
  const path = decodePath(pathname)
  if (path === undefined || sensitivePage.test(path)) return
  return pageRoutes.find((route) => matchPath(route, pathname)) ?? '/unmatched'
}

function getCustomerActionRoute(pathname: string): string | undefined {
  const path = decodePath(pathname)
  if (path && /^\/(?:signin|signup)\/*$/i.test(path))
    return path.replace(/\/+$/, '').toLowerCase()
  return getPageRoute(pathname)
}

function readAllowlisted<T extends string>(
  raw: unknown,
  allowed: readonly T[],
): T | undefined {
  return allowed.find((candidate) => candidate === raw)
}

export function customerActionFailure(
  error: unknown,
): Pick<CustomerAction, 'outcome' | 'httpStatus' | 'diagnosticId'> {
  if (error instanceof DOMException && error.name === 'AbortError')
    return { outcome: 'canceled' }
  if (!(error instanceof ApiError)) return { outcome: 'failed' }
  const httpStatus = getResourceStatus(error.status)
  return {
    outcome:
      httpStatus !== undefined && httpStatus >= 400 && httpStatus < 500
        ? 'rejected'
        : 'failed',
    httpStatus,
    diagnosticId: error.diagnosticId,
  }
}

export function recordCustomerAction(
  action: CustomerAction,
  startedAt: number,
): void {
  if (!getCustomerActionRoute(location.pathname) || !Object.hasOwn(faro, 'api'))
    return

  try {
    const { operation, stage, outcome, httpStatus, diagnosticId } = action
    faro.api.pushEvent(customerActionEventName, {
      operation,
      stage,
      outcome,
      durationMs: String(Math.round(performance.now() - startedAt)),
      ...(httpStatus !== undefined && { httpStatus: String(httpStatus) }),
      ...(diagnosticId !== undefined && { diagnosticId }),
    })
  } catch {
    return
  }
}

function getResourceRoute(raw: unknown, origin: string): string | undefined {
  const url = parseUrl(raw, origin)
  if (!url || url.origin !== origin || url.username || url.password) return
  const capability = apiPath.exec(url.pathname)?.[1]
  return capability ? `/api/v1/${capability}` : undefined
}

function getResourceStatus(raw: unknown): number | undefined {
  const status =
    typeof raw === 'string' && /^[1-5]\d\d$/.test(raw) ? Number(raw) : raw
  if (
    typeof status === 'number' &&
    Number.isInteger(status) &&
    status >= 100 &&
    status <= 599
  ) {
    return status
  }
  return undefined
}

function getDuration(raw: unknown): string | undefined {
  if (typeof raw === 'number' && Number.isInteger(raw) && raw >= 0) {
    return raw <= 9_999_999 ? String(raw) : undefined
  }
  if (typeof raw !== 'string' || !/^\d{1,7}$/.test(raw)) return
  return String(Number(raw))
}

function syncAttributes(
  raw?: Partial<Record<keyof BrowserSyncEventInput, unknown>>,
): EventAttributes | undefined {
  const { data: fields } = syncEventFields.safeParse(raw)
  if (!fields) return
  const syncRunId = parseDiagnosticId(raw?.syncRunId)
  const mutationId = z.guid().safeParse(raw?.mutationId).data
  const diagnosticId =
    fields.reason === 'offline'
      ? undefined
      : parseDiagnosticId(raw?.diagnosticId)
  const pageCount = getDuration(raw?.pageCount)
  const resetCount = getDuration(raw?.resetCount)
  const documentCount = getDuration(raw?.documentCount)
  const httpStatus = getResourceStatus(raw?.httpStatus)
  return {
    ...fields,
    ...(syncRunId !== undefined && { syncRunId }),
    ...(mutationId !== undefined && { mutationId }),
    ...(diagnosticId !== undefined && { diagnosticId }),
    ...(pageCount !== undefined && { pageCount }),
    ...(resetCount !== undefined && { resetCount }),
    ...(documentCount !== undefined && { documentCount }),
    ...(httpStatus !== undefined && { httpStatus: String(httpStatus) }),
  }
}

function prepareSyncEvent(item: TransportItem, context: EventAttributes) {
  const { payload } = item
  if (!('name' in payload) || payload.name !== syncEventName) return
  const timestamp = readUtcTimestamp(payload.timestamp)
  const attributes = syncAttributes(payload.attributes)
  if (!timestamp || !attributes) return
  const level =
    attributes.outcome === 'succeeded'
      ? 'info'
      : attributes.outcome === 'deferred'
        ? 'warn'
        : 'error'

  return {
    name: syncEventName,
    timestamp,
    attributes: { ...context, ...attributes, event: syncEventName, level },
  }
}

export function reportSyncEvent(input: BrowserSyncEventInput) {
  if (!getPageRoute(location.pathname) || !Object.hasOwn(faro, 'api')) return

  try {
    const attributes = syncAttributes(input)
    if (attributes) faro.api.pushEvent(syncEventName, attributes)
  } catch {
    return
  }
}

function readUtcTimestamp(value: unknown): string | undefined {
  if (
    typeof value === 'string' &&
    isoTimestamp.test(value) &&
    Number.isFinite(Date.parse(value))
  ) {
    return value
  }
  return undefined
}

function makeEventContext(
  app: Required<Pick<MetaApp, 'name' | 'environment' | 'version'>>,
): EventAttributes {
  return {
    schemaVersion: '1',
    service: app.name,
    environment: app.environment,
    version: app.version,
    entryPoint: 'browser',
  }
}

function prepareResource(
  item: TransportItem,
  context: EventAttributes,
  origin: string,
) {
  const { payload } = item
  if (!('name' in payload) || payload.name !== resourceEventName) return
  const timestamp = readUtcTimestamp(payload.timestamp)
  if (!timestamp) return

  const attributes = payload.attributes
  const route = getResourceRoute(attributes?.name, origin)
  const status = getResourceStatus(attributes?.responseStatus)
  if (!route || (status !== undefined && status >= 200 && status < 300)) return

  const durationMs = getDuration(attributes?.duration)
  return {
    name: resourceEventName,
    timestamp,
    attributes: {
      ...context,
      event: 'browser_api_resource_observed',
      level: 'warn',
      operation: 'browser.api_resource',
      outcome: status !== undefined && status >= 400 ? 'failed' : 'unknown',
      name: route,
      ...(status !== undefined && { responseStatus: String(status) }),
      ...(durationMs !== undefined && { durationMs }),
    },
  }
}

function prepareUploadEvent(
  item: TransportItem,
  context: EventAttributes,
  pageRoute: string,
) {
  const { payload } = item
  if (!('name' in payload) || payload.name !== uploadEventName) return
  const timestamp = readUtcTimestamp(payload.timestamp)
  if (!timestamp) return

  const attrs = payload.attributes
  const kind = attrs?.kind
  const outcome = attrs?.outcome
  const stage = attrs?.stage
  if (
    !kind ||
    !uploadKinds.has(kind) ||
    !outcome ||
    !uploadOutcomes.has(outcome) ||
    !stage ||
    !uploadStages.has(stage)
  ) {
    return
  }

  const sourceCount = safeNonNegativeInt(attrs.sourceCount)
  const uploadedCount = safeNonNegativeInt(attrs.uploadedCount)
  const preparationMs = safeNonNegativeInt(attrs.preparationMs)
  const transferMs = safeNonNegativeInt(attrs.transferMs)
  const completionMs = safeNonNegativeInt(attrs.completionMs)
  const totalMs = safeNonNegativeInt(attrs.totalMs)
  if (
    !sourceCount ||
    !uploadedCount ||
    !preparationMs ||
    !transferMs ||
    !completionMs ||
    !totalMs
  ) {
    return
  }

  const uploadId =
    attrs.uploadId && safeIdPattern.test(attrs.uploadId)
      ? attrs.uploadId
      : undefined
  const diagnosticId =
    attrs.diagnosticId && diagnosticIdPattern.test(attrs.diagnosticId)
      ? attrs.diagnosticId
      : undefined
  const reason =
    attrs.reason && uploadReasons.has(attrs.reason) ? attrs.reason : undefined

  return {
    name: uploadEventName,
    timestamp,
    attributes: {
      ...context,
      event: uploadEventName,
      level: outcome === 'success' ? 'info' : 'warn',
      operation: 'browser.upload',
      route: pageRoute,
      kind,
      outcome,
      stage,
      sourceCount,
      uploadedCount,
      preparationMs,
      transferMs,
      completionMs,
      totalMs,
      ...(uploadId && { uploadId }),
      ...(diagnosticId && { diagnosticId }),
      ...(reason && { reason }),
    },
  }
}

function prepareCustomerAction(
  item: TransportItem,
  context: EventAttributes,
  route: string,
) {
  const { payload } = item
  if (!('name' in payload) || payload.name !== customerActionEventName) return
  const timestamp = readUtcTimestamp(payload.timestamp)
  if (!timestamp) return

  const attributes = payload.attributes
  const operation = readAllowlisted(
    attributes?.operation,
    customerActionOperations,
  )
  const stage = readAllowlisted(attributes?.stage, customerActionStages)
  const outcome = readAllowlisted(attributes?.outcome, customerActionOutcomes)
  const durationMs = getDuration(attributes?.durationMs)
  if (!operation || !stage || !outcome || durationMs === undefined) return

  const httpStatus = getResourceStatus(attributes?.httpStatus)
  const diagnosticId = parseDiagnosticId(attributes?.diagnosticId)
  return {
    name: customerActionEventName,
    timestamp,
    attributes: {
      ...context,
      event: 'browser_customer_action',
      level:
        outcome === 'failed' || outcome === 'unconfirmed' ? 'warn' : 'info',
      operation,
      stage,
      outcome,
      route,
      durationMs,
      ...(httpStatus !== undefined && { httpStatus: String(httpStatus) }),
      ...(diagnosticId !== undefined && { diagnosticId }),
    },
  }
}

const confirmationOutcomes = {
  validation: new Set(['rejected']),
  api: new Set(['rejected', 'timeout', 'interrupted', 'unconfirmed']),
  commit: new Set(['committed']),
}

function prepareDocumentConfirmation(
  item: TransportItem,
  context: EventAttributes,
  pageRoute: string,
) {
  const { payload } = item
  if (!('name' in payload) || payload.name !== documentConfirmationEventName)
    return
  const timestamp = readUtcTimestamp(payload.timestamp)
  const attrs = payload.attributes
  if (!timestamp || !attrs) return
  const { kind, stage, outcome } = attrs
  if (kind !== 'receipt' && kind !== 'recipe') return
  if (stage !== 'validation' && stage !== 'api' && stage !== 'commit') return
  if (!outcome || !confirmationOutcomes[stage].has(outcome)) return
  const documentId = parseDiagnosticId(attrs.documentId)
  const actionId = parseDiagnosticId(attrs.actionId)
  const diagnosticId =
    stage === 'commit' ? undefined : parseDiagnosticId(attrs.diagnosticId)
  const durationMs = getDuration(attrs.durationMs)
  if (!documentId || !actionId || durationMs === undefined) return
  return {
    name: documentConfirmationEventName,
    timestamp,
    attributes: {
      ...context,
      event: documentConfirmationEventName,
      level: outcome === 'committed' ? 'info' : 'warn',
      operation: 'browser.document_confirmation',
      route: pageRoute,
      kind,
      stage,
      outcome,
      documentId,
      actionId,
      durationMs,
      ...(diagnosticId && { diagnosticId }),
    },
  }
}

function prepareMutationEvent(
  item: TransportItem,
  context: EventAttributes,
  pageRoute: string,
) {
  const { payload } = item
  if (!('name' in payload) || payload.name !== mutationEventName) return
  const timestamp = readUtcTimestamp(payload.timestamp)
  const attrs = payload.attributes
  if (!timestamp || !attrs) return
  const operation = readAllowlisted(attrs.operation, mutationOperations)
  const stage = readAllowlisted(attrs.stage, mutationStages)
  const outcome = readAllowlisted(attrs.outcome, mutationOutcomes)
  const mutationId = parseDiagnosticId(attrs.mutationId)
  if (!operation || !stage || !outcome || !mutationId) return
  const orderId = parseDiagnosticId(attrs.orderId)
  const diagnosticId = parseDiagnosticId(attrs.diagnosticId)
  const httpStatus = getResourceStatus(attrs.httpStatus)
  const durationMs = getDuration(attrs.durationMs)
  return {
    name: mutationEventName,
    timestamp,
    attributes: {
      ...context,
      event: mutationEventName,
      level: outcome === 'failed' || outcome === 'rejected' ? 'warn' : 'info',
      operation,
      stage,
      outcome,
      route: pageRoute,
      mutationId,
      ...(orderId && { orderId }),
      ...(diagnosticId && { diagnosticId }),
      ...(httpStatus !== undefined && { httpStatus: String(httpStatus) }),
      ...(durationMs !== undefined && { durationMs }),
    },
  }
}

function prepareException(
  item: TransportItem,
  context: EventAttributes,
  pageRoute: string,
) {
  const { payload } = item
  if (!('type' in payload) || !('value' in payload)) return
  const timestamp = readUtcTimestamp(payload.timestamp)
  if (!timestamp) return

  const failure = Object.values(browserFailure).find(
    (candidate) => candidate.type === payload.type,
  )
  if (!failure || payload.value !== failure.message) return

  return {
    timestamp,
    type: failure.type,
    value: failure.message,
    context: {
      ...context,
      level: 'error',
      event: failure.event,
      operation: 'browser.render',
      outcome: 'failed',
      route: pageRoute,
    },
  }
}

function prepareSpan(span: Span, origin: string): Span | undefined {
  const kind: unknown = span.kind
  const statusCode: unknown = span.status.code
  if (
    kind !== 3 ||
    typeof span.traceId !== 'string' ||
    !traceId.test(span.traceId)
  )
    return
  if (statusCode !== 0 && statusCode !== 1 && statusCode !== 2) return
  if (typeof span.spanId !== 'string' || !spanId.test(span.spanId)) return

  const { startTimeUnixNano, endTimeUnixNano } = span
  if (
    typeof startTimeUnixNano !== 'string' ||
    !traceTime.test(startTimeUnixNano)
  )
    return
  if (typeof endTimeUnixNano !== 'string' || !traceTime.test(endTimeUnixNano))
    return

  const source = span.attributes.slice(0, 64)
  const url = source.find(({ key }) => key === 'url.full' || key === 'http.url')
  const method = source.find(
    ({ key }) => key === 'http.request.method' || key === 'http.method',
  )?.value.stringValue
  const route = getResourceRoute(url?.value.stringValue, origin)
  if (!route || typeof method !== 'string' || !httpMethod.test(method)) return

  const status = source.find(
    ({ key }) =>
      key === 'http.response.status_code' || key === 'http.status_code',
  )
  const httpStatus = getResourceStatus(status?.value.intValue)
  const attributes: Span['attributes'] = [
    { key: 'http.request.method', value: { stringValue: method } },
    { key: 'http.route', value: { stringValue: route } },
  ]
  if (httpStatus !== undefined) {
    attributes.push({
      key: 'http.response.status_code',
      value: { intValue: httpStatus },
    })
  }

  return {
    traceId: span.traceId,
    spanId: span.spanId,
    ...(typeof span.parentSpanId === 'string' &&
      spanId.test(span.parentSpanId) && { parentSpanId: span.parentSpanId }),
    kind: span.kind,
    name: `${method} ${route}`,
    startTimeUnixNano,
    endTimeUnixNano,
    status: { code: span.status.code },
    attributes,
    events: [],
    links: [],
    droppedAttributesCount: 0,
    droppedEventsCount: 0,
    droppedLinksCount: 0,
  }
}

function prepareTrace(
  item: TransportItem,
  context: EventAttributes,
  origin: string,
): TraceEvent | undefined {
  if (!('resourceSpans' in item.payload)) return
  const spans: Span[] = []
  for (const resource of item.payload.resourceSpans?.slice(0, 4) ?? []) {
    for (const scope of resource.scopeSpans.slice(0, 4)) {
      for (const rawSpan of scope.spans?.slice(0, 30) ?? []) {
        const span = prepareSpan(rawSpan, origin)
        if (span) spans.push(span)
        if (spans.length === 30) break
      }
      if (spans.length === 30) break
    }
    if (spans.length === 30) break
  }
  if (!spans.length) return

  return {
    resourceSpans: [
      {
        resource: {
          attributes: [
            { key: 'service.name', value: { stringValue: context.service } },
            { key: 'service.version', value: { stringValue: context.version } },
            {
              key: 'deployment.environment.name',
              value: { stringValue: context.environment },
            },
          ],
          droppedAttributesCount: 0,
        },
        scopeSpans: [{ scope: { name: 'neuton.browser.http' }, spans }],
      },
    ],
  }
}

function sample(rate: unknown, defaultRate: number): boolean {
  if (rate !== undefined && typeof rate !== 'string') return false
  const probability = rate === undefined ? defaultRate : Number(rate)
  return probability > 0 && probability <= 1 && Math.random() < probability
}

function prepareBrowserItems(
  app: ReturnType<typeof getApp>,
  resourceSampled: boolean,
  traceSampled: boolean,
): BeforeSendHook {
  const { origin } = location
  const context = makeEventContext(app)

  return (item) => {
    try {
      const { type } = item
      const customerAction =
        type === TransportItemType.EVENT &&
        'name' in item.payload &&
        item.payload.name === customerActionEventName
      const readRoute = customerAction ? getCustomerActionRoute : getPageRoute
      if (!readRoute(location.pathname)) return null
      const page = parseUrl(item.meta.page?.url)
      if (!page || page.origin !== origin || page.username || page.password)
        return null
      const route = readRoute(page.pathname)
      if (!route) return null
      const meta = { app, page: { url: origin + route } }

      let payload: TransportItem['payload'] | undefined
      if (type === TransportItemType.EXCEPTION)
        payload = prepareException(item, context, route)
      if (customerAction) payload = prepareCustomerAction(item, context, route)
      else if (type === TransportItemType.EVENT) {
        payload =
          prepareUploadEvent(item, context, route) ??
          prepareSyncEvent(item, context) ??
          prepareDocumentConfirmation(item, context, route) ??
          prepareMutationEvent(item, context, route) ??
          (resourceSampled ? prepareResource(item, context, origin) : undefined)
      }
      if (type === TransportItemType.TRACE && traceSampled)
        payload = prepareTrace(item, context, origin)
      return payload ? { type, meta, payload } : null
    } catch {
      return null
    }
  }
}

function getApp() {
  const mode = import.meta.env.MODE
  return {
    name: 'Neuton-Front',
    environment: /^(?:development|production|preview|test)$/.test(mode)
      ? mode
      : 'development',
    version: import.meta.env.VITE_APP_VERSION ?? 'dev',
  }
}

function getCollectorUrl(): string | undefined {
  const collector = parseUrl(import.meta.env.VITE_BROWSER_FARO_COLLECTOR_URL)
  const publicKey: unknown = import.meta.env.VITE_BROWSER_FARO_APP_KEY
  if (
    collector?.protocol !== 'https:' ||
    collector.username ||
    collector.password
  ) {
    return
  }
  if (
    collector.search ||
    collector.hash ||
    typeof publicKey !== 'string' ||
    !/^[a-z\d_-]{1,128}$/i.test(publicKey)
  )
    return
  return `${collector.href.replace(/\/$/, '')}/${publicKey}`
}

class ApiResourceInstrumentation extends BaseInstrumentation {
  readonly name = 'neuton.browser.api_resource'
  readonly version = '1'
  private observer?: PerformanceObserver

  initialize() {
    if (!('PerformanceObserver' in window)) return
    if (!PerformanceObserver.supportedEntryTypes.includes('resource')) return

    this.observer = new PerformanceObserver((list) => {
      if (!getPageRoute(location.pathname)) return

      for (const entry of list.getEntriesByType('resource')) {
        const route = getResourceRoute(entry.name, location.origin)
        if (!route) continue
        const status =
          'responseStatus' in entry
            ? getResourceStatus(entry.responseStatus)
            : undefined
        if (status !== undefined && status >= 200 && status < 300) continue
        this.api.pushEvent(resourceEventName, {
          name: route,
          responseStatus: status === undefined ? '' : String(status),
          duration: String(Math.round(entry.duration)),
        })
      }
    })
    this.observer.observe({ type: 'resource', buffered: true })
  }

  destroy() {
    this.observer?.disconnect()
  }
}

class BoundedFetchTransport extends FetchTransport {
  override async send(items: TransportItem[]) {
    const body = JSON.stringify(getTransportBody(items))
    if (new TextEncoder().encode(body).byteLength > maxBatchBytes) return
    await super.send(items)
  }
}

export function initializeBrowserTelemetry() {
  const path = decodePath(location.pathname)
  if (path === undefined || completionPage.test(path)) return
  const url = getCollectorUrl()
  if (!url) return

  try {
    const app = getApp()
    const resourceSampled = sample(
      import.meta.env.VITE_BROWSER_FARO_API_RESOURCE_SAMPLE_RATE,
      1,
    )
    const traceSampled = sample(
      import.meta.env.VITE_BROWSER_FARO_TRACE_SAMPLE_RATE,
      0.1,
    )
    const instrumentations: Instrumentation[] = []
    if (resourceSampled) instrumentations.push(new ApiResourceInstrumentation())
    if (traceSampled) {
      const origin = location.origin.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      const apiPrefix = apiPath.source.slice(1)
      const ignoreOtherDestinations = new RegExp(`^(?!${origin}${apiPrefix})`)
      instrumentations.push(
        new TracingInstrumentation({
          instrumentations: getDefaultOTELInstrumentations({
            ignoreUrls: [url, ignoreOtherDestinations],
          }),
          omitTraceContextForUnsampledSessions: true,
        }),
      )
    }

    return initializeFaro({
      app,
      transports: [
        new BoundedFetchTransport({
          url,
          requestOptions: {
            credentials: 'omit',
            referrerPolicy: 'no-referrer',
            redirect: 'error',
          },
        }),
      ],
      beforeSend: prepareBrowserItems(app, resourceSampled, traceSampled),
      batching: { itemLimit: 3 },
      internalLoggerLevel: InternalLoggerLevel.OFF,
      preventGlobalExposure: true,
      ignoreUrls: [url],
      sessionTracking: {
        enabled: false,
        ...(traceSampled && { session: { attributes: { isSampled: 'true' } } }),
      },
      instrumentations,
    })
  } catch {
    return undefined
  }
}
