import type * as faroWebSdk from '@grafana/faro-web-sdk'
import { type TransportItem, TransportItemType } from '@grafana/faro-web-sdk'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { lazy, Suspense } from 'react'
import { Route, Routes } from 'react-router-dom'
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  type Mock,
  vi,
} from 'vitest'
import { AppErrorBoundary } from '@/components/ErrorBoundary/AppErrorBoundary'
import { prepareFaroItem } from '@/components/ErrorBoundary/reportRenderError'
import { renderWithRouter } from '@/test/render'
import { requireTestValue } from '../../../test/requireTestValue'

type PushError = (
  error: Error,
  options: {
    type: string
    stackFrames: unknown[]
    context: Record<string, string>
  },
) => void

const telemetry: { api: { pushError: Mock<PushError> } | undefined } =
  vi.hoisted(() => ({
    api: undefined,
  }))

vi.mock('@grafana/faro-web-sdk', async (importOriginal) => ({
  ...(await importOriginal<typeof faroWebSdk>()),
  faro: telemetry,
}))

function BrokenPage(): never {
  throw new Error('private email and token', { cause: 'private shop' })
}

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
  telemetry.api = { pushError: vi.fn<PushError>() }
})

afterEach(() => vi.restoreAllMocks())

describe('Faro transport filtering', () => {
  function resourceEvent(url: string, status: string): TransportItem {
    return {
      type: TransportItemType.EVENT,
      payload: {
        name: 'faro.performance.resource',
        timestamp: '0',
        attributes: { name: url, responseStatus: status },
      },
      meta: {},
    }
  }

  it('drops fetch events while retaining trace batches', () => {
    expect(
      prepareFaroItem({
        type: TransportItemType.EVENT,
        payload: { name: 'faro.tracing.fetch', timestamp: '0' },
        meta: {},
      }),
    ).toBeNull()

    const trace: TransportItem = {
      type: TransportItemType.TRACE,
      payload: { resourceSpans: [] },
      meta: {},
    }
    expect(prepareFaroItem(trace)).toBe(trace)
  })

  it.each(['200', '204', '299'])(
    'drops same-origin API resource timing for HTTP %s',
    (status) => {
      expect(
        prepareFaroItem(
          resourceEvent(`${location.origin}/api/v1/orders?limit=1`, status),
        ),
      ).toBeNull()
    },
  )

  it.each(['0', '302', '401', '503', ''])(
    'retains same-origin API resource timing for status %s',
    (status) => {
      const item = resourceEvent(`${location.origin}/api/v1/orders`, status)
      expect(prepareFaroItem(item)).toBe(item)
    },
  )

  it('retains resource timing outside the same-origin API', () => {
    for (const url of [
      `${location.origin}/assets/logo.png`,
      'https://third-party.test/api/v1/orders',
      'invalid URL',
    ]) {
      const item = resourceEvent(url, '200')
      expect(prepareFaroItem(item)).toBe(item)
    }
  })
})

describe('AppErrorBoundary', () => {
  it('renders the fallback and reports safe route and component details', () => {
    renderWithRouter(
      <AppErrorBoundary>
        <BrokenPage />
      </AppErrorBoundary>,
      {
        route:
          '/catalog/recipes/private-shop?token=private-token#private-email',
      },
    )

    expect(
      screen.getByRole('heading', { name: 'Something went wrong' }),
    ).toBeInTheDocument()
    const pushError = requireTestValue(telemetry.api).pushError
    expect(pushError).toHaveBeenCalledOnce()
    const [error, options] = requireTestValue(pushError.mock.calls[0])
    expect(error.message).toBe('React render failed')
    expect(error.cause).toBeUndefined()
    expect(options.context).toMatchObject({
      route: '/catalog/recipes/:id',
      environment: 'test',
    })
    expect(options.context.componentStack).toContain('at BrokenPage')
    expect(typeof options.context.version).toBe('string')
    expect(options.context.componentStack).not.toContain('.tsx:')
    expect(JSON.stringify(options)).not.toContain('private-')
    expect(
      prepareFaroItem({
        type: TransportItemType.EXCEPTION,
        payload: { type: options.type, value: error.message, timestamp: '0' },
        meta: {
          app: { name: 'Neuton-Front' },
          page: {
            url: 'https://example.test/catalog/recipes/private-shop?token=private-token',
          },
        },
      })?.meta,
    ).toEqual({
      app: { name: 'Neuton-Front' },
      page: { url: 'https://example.test/catalog/recipes/:id' },
    })
  })

  it('uses the fallback when a lazy chunk rejects and Faro is unavailable', async () => {
    telemetry.api = undefined
    const BrokenChunk = lazy(() =>
      Promise.reject(new Error('Loading chunk failed')),
    )
    renderWithRouter(
      <AppErrorBoundary>
        <Suspense fallback={<p>Loading</p>}>
          <BrokenChunk />
        </Suspense>
      </AppErrorBoundary>,
    )

    expect(
      await screen.findByRole('heading', { name: 'Something went wrong' }),
    ).toBeInTheDocument()
  })

  it('recovers when the dashboard link changes routes', async () => {
    const user = userEvent.setup()
    renderWithRouter(
      <AppErrorBoundary>
        <Routes>
          <Route path="/orders" element={<BrokenPage />} />
          <Route path="/dashboard" element={<h1>Dashboard</h1>} />
        </Routes>
      </AppErrorBoundary>,
      { route: '/orders' },
    )

    await user.click(screen.getByRole('link', { name: 'Back to Dashboard' }))

    expect(
      await screen.findByRole('heading', { name: 'Dashboard' }),
    ).toBeInTheDocument()
    expect(requireTestValue(telemetry.api).pushError).toHaveBeenCalledOnce()
  })
})
