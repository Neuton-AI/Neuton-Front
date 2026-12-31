export type EdgeTelemetryEnv = {
  PAGES_PROXY_GRAFANA_OTLP_LOGS_ENDPOINT?: string
  PAGES_PROXY_GRAFANA_OTLP_LOGS_AUTHORIZATION?: string
  PAGES_PROXY_LOGS_DEPLOYMENT_ENVIRONMENT?: string
  CF_PAGES_COMMIT_SHA?: string
}

export type EdgeFailure = {
  diagnosticId: string
  reason:
    | 'invalid_origin'
    | 'invalid_api_path'
    | 'origin_fetch_failed'
    | 'invalid_origin_error'
    | 'request_aborted'
  lastObservedBoundary:
    | 'pages_ingress'
    | 'origin_fetch_started'
    | 'origin_response_received'
  status?: number
}

const service = 'neuton-front'
const exportTimeoutMs = 1_000
const maxInFlight = 8
const approvedEnvironments = new Set([
  'development',
  'test',
  'preview',
  'staging',
  'production',
])
let inFlight = 0

function collectorEndpoint(value: string | undefined): URL | undefined {
  if (!value) return undefined
  try {
    const endpoint = new URL(value)
    if (
      endpoint.protocol === 'https:' &&
      !endpoint.username &&
      !endpoint.password &&
      !endpoint.search &&
      !endpoint.hash
    ) {
      return endpoint
    }
  } catch {
    return undefined
  }
}

function otlpRecord(env: EdgeTelemetryEnv, failure: EdgeFailure) {
  const now = new Date()
  const revision = env.CF_PAGES_COMMIT_SHA ?? ''
  const version = /^[0-9a-f]{40}$/.test(revision) ? revision : 'unknown'
  const configuredEnvironment =
    env.PAGES_PROXY_LOGS_DEPLOYMENT_ENVIRONMENT ?? ''
  const environment = approvedEnvironments.has(configuredEnvironment)
    ? configuredEnvironment
    : 'unknown'
  const isError = (failure.status ?? 0) >= 500
  const level = isError ? 'error' : 'warn'
  const body = {
    schemaVersion: 1,
    timestamp: now.toISOString(),
    level,
    event: 'proxy_request_failed',
    service,
    environment,
    version,
    entryPoint: 'pages',
    operation: 'proxy.request',
    outcome: failure.reason === 'request_aborted' ? 'aborted' : 'failed',
    diagnosticId: failure.diagnosticId,
    reason: failure.reason,
    lastObservedBoundary: failure.lastObservedBoundary,
    status: failure.status,
  }
  return {
    resourceLogs: [
      {
        resource: {
          attributes: [
            { key: 'service.name', value: { stringValue: service } },
            { key: 'service.version', value: { stringValue: version } },
            {
              key: 'deployment.environment.name',
              value: { stringValue: environment },
            },
          ],
        },
        scopeLogs: [
          {
            scope: { name: 'neuton.pages' },
            logRecords: [
              {
                timeUnixNano: `${now.getTime()}000000`,
                severityNumber: isError ? 17 : 13,
                severityText: level,
                body: { stringValue: JSON.stringify(body) },
              },
            ],
          },
        ],
      },
    ],
  }
}

export async function exportEdgeFailure(
  env: EdgeTelemetryEnv,
  failure: EdgeFailure,
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  const authorization = env.PAGES_PROXY_GRAFANA_OTLP_LOGS_AUTHORIZATION
  const endpoint = collectorEndpoint(env.PAGES_PROXY_GRAFANA_OTLP_LOGS_ENDPOINT)
  if (inFlight >= maxInFlight || !endpoint || !authorization?.trim()) return

  const controller = new AbortController()
  inFlight += 1
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const timeout = new Promise<void>((resolve) => {
      timer = setTimeout(() => {
        controller.abort()
        resolve()
      }, exportTimeoutMs)
    })
    const delivery = fetchImpl(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization },
      body: JSON.stringify(otlpRecord(env, failure)),
      redirect: 'error',
      signal: controller.signal,
    }).then((response) => response.body?.cancel())
    await Promise.race([delivery, timeout])
  } catch {
    return
  } finally {
    clearTimeout(timer)
    inFlight -= 1
  }
}
