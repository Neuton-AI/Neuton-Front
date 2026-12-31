import { afterEach, assert, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { type EdgeFailure, exportEdgeFailure } from './edge-telemetry'

const env = {
  PAGES_PROXY_GRAFANA_OTLP_LOGS_ENDPOINT:
    'https://collector.example.test/otlp/v1/logs',
  PAGES_PROXY_GRAFANA_OTLP_LOGS_AUTHORIZATION: 'Bearer synthetic-edge-token',
  PAGES_PROXY_LOGS_DEPLOYMENT_ENVIRONMENT: 'test',
  CF_PAGES_COMMIT_SHA: 'b4cc74bc9505bbe5d1aaccc97a9cc05b9c0778a0',
}

const failure = {
  diagnosticId: 'c723aaa6-6ce3-4251-8601-050bb5dd5c17',
  reason: 'origin_fetch_failed',
  lastObservedBoundary: 'origin_fetch_started',
  status: 502,
} satisfies EdgeFailure

const logRecord = z.object({
  body: z.object({ stringValue: z.string() }),
})
const envelope = z.object({
  resourceLogs: z.array(
    z.object({
      scopeLogs: z.array(z.object({ logRecords: z.array(logRecord) })),
    }),
  ),
})

afterEach(() => vi.useRealTimers())

describe('Pages edge log export', () => {
  it('sends one allowlisted OTLP log to a configured HTTPS collector', async () => {
    vi.useFakeTimers({ now: new Date('2026-01-02T03:04:05.000Z') })
    const collector = vi.fn<typeof fetch>().mockResolvedValue(new Response())
    const contaminated = {
      ...failure,
      url: 'https://example.test/?session=private',
      error: 'Private exception',
    }
    await exportEdgeFailure(env, contaminated, collector)
    expect(collector).toHaveBeenCalledOnce()
    const call = collector.mock.calls[0]
    assert(call)
    const [destination, init] = call
    assert(destination instanceof URL)
    expect(destination.href).toBe(env.PAGES_PROXY_GRAFANA_OTLP_LOGS_ENDPOINT)
    expect(init).toMatchObject({
      method: 'POST',
      redirect: 'error',
      headers: {
        'content-type': 'application/json',
        authorization: env.PAGES_PROXY_GRAFANA_OTLP_LOGS_AUTHORIZATION,
      },
    })
    const body = init?.body
    assert(typeof body === 'string')
    expect(body.length).toBeLessThan(2_000)
    expect(body).not.toContain('private')
    expect(body).not.toContain('Private exception')
    expect(body).not.toContain('synthetic-edge-token')
    const payload: unknown = JSON.parse(body)
    const record =
      envelope.parse(payload).resourceLogs[0]?.scopeLogs[0]?.logRecords[0]
    assert(record)
    expect(payload).toEqual({
      resourceLogs: [
        {
          resource: {
            attributes: [
              { key: 'service.name', value: { stringValue: 'neuton-front' } },
              {
                key: 'service.version',
                value: { stringValue: env.CF_PAGES_COMMIT_SHA },
              },
              {
                key: 'deployment.environment.name',
                value: { stringValue: 'test' },
              },
            ],
          },
          scopeLogs: [
            {
              scope: { name: 'neuton.pages' },
              logRecords: [
                {
                  timeUnixNano: '1767323045000000000',
                  severityNumber: 17,
                  severityText: 'error',
                  body: { stringValue: record.body.stringValue },
                },
              ],
            },
          ],
        },
      ],
    })
    expect(JSON.parse(record.body.stringValue)).toEqual({
      schemaVersion: 1,
      timestamp: '2026-01-02T03:04:05.000Z',
      level: 'error',
      event: 'proxy_request_failed',
      service: 'neuton-front',
      environment: 'test',
      version: env.CF_PAGES_COMMIT_SHA,
      entryPoint: 'pages',
      operation: 'proxy.request',
      outcome: 'failed',
      ...failure,
    })
  })

  it.each([
    { PAGES_PROXY_GRAFANA_OTLP_LOGS_AUTHORIZATION: '' },
    { PAGES_PROXY_GRAFANA_OTLP_LOGS_ENDPOINT: '' },
    {
      PAGES_PROXY_GRAFANA_OTLP_LOGS_ENDPOINT:
        'http://collector.example.test/otlp/v1/logs',
    },
    {
      PAGES_PROXY_GRAFANA_OTLP_LOGS_ENDPOINT:
        'https://synthetic:credential@collector.example.test/otlp/v1/logs',
    },
    {
      PAGES_PROXY_GRAFANA_OTLP_LOGS_ENDPOINT:
        'https://collector.example.test/otlp/v1/logs?synthetic=private',
    },
  ])(
    'does not export with missing or unsafe collector configuration (%j)',
    async (override) => {
      const collector = vi.fn<typeof fetch>()
      await exportEdgeFailure({ ...env, ...override }, failure, collector)
      expect(collector).not.toHaveBeenCalled()
    },
  )

  it('drops more than eight concurrent exports and frees capacity after the deadline', async () => {
    vi.useFakeTimers()
    const collector = vi
      .fn<typeof fetch>()
      .mockImplementation(() => new Promise(() => undefined))
    const deliveries = Array.from({ length: 9 }, () =>
      exportEdgeFailure(env, failure, collector),
    )
    expect(collector).toHaveBeenCalledTimes(8)
    await vi.advanceTimersByTimeAsync(1_000)
    await Promise.all(deliveries)
    for (const [, init] of collector.mock.calls) {
      expect(init?.signal?.aborted).toBe(true)
    }
    collector.mockResolvedValueOnce(new Response())
    await exportEdgeFailure(env, failure, collector)
    expect(collector).toHaveBeenCalledTimes(9)
  })

  it('contains delivery failures without retries', async () => {
    const collector = vi
      .fn<typeof fetch>()
      .mockRejectedValue(new Error('private exporter failure'))
    await expect(
      exportEdgeFailure(env, failure, collector),
    ).resolves.toBeUndefined()
    expect(collector).toHaveBeenCalledOnce()
  })
})
