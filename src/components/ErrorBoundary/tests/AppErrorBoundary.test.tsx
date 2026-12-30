import type * as faroWebSdk from '@grafana/faro-web-sdk'
import { fireEvent, screen, waitFor } from '@testing-library/react'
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

const diagnosticIdPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

const telemetry: { api?: { pushError: Mock<PushError> } } = vi.hoisted(() => ({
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

describe('AppErrorBoundary', () => {
  it('renders the fallback and reports only the classified error and route', () => {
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
    expect(Object.keys(options.context)).toEqual(['route', 'diagnosticId'])
    expect(options.context.route).toBe('/catalog/recipes/:id')
    expect(options.context.diagnosticId).toMatch(diagnosticIdPattern)
    expect(options.type).toBe('ReactRenderError')
    expect(options.stackFrames).toEqual([])
    expect(JSON.stringify(options)).not.toContain('private-')
  })

  it('shows a copyable browser diagnostic ID for the failed render', () => {
    renderWithRouter(
      <AppErrorBoundary>
        <BrokenPage />
      </AppErrorBoundary>,
      {
        route:
          '/catalog/recipes/private-shop?token=private-token#private-email',
      },
    )

    const button = screen.getByRole('button', { name: 'Copy diagnostic ID' })
    expect(button).toBeInTheDocument()
    const diagnosticId = screen.getByTestId('diagnostic-id-value')
    expect(diagnosticId).toBeInTheDocument()
    expect(diagnosticId.textContent).toMatch(diagnosticIdPattern)
  })

  it('copies only the diagnostic ID and shows copied feedback', async () => {
    renderWithRouter(
      <AppErrorBoundary>
        <BrokenPage />
      </AppErrorBoundary>,
      {
        route: '/dashboard',
      },
    )

    const writeText = vi.fn().mockResolvedValue(undefined)
    const originalClipboard = Reflect.get(navigator, 'clipboard')
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    })
    try {
      const button = screen.getByRole('button', {
        name: 'Copy diagnostic ID',
      })
      const value = screen.getByTestId('diagnostic-id-value').textContent

      fireEvent.click(button)

      expect(writeText).toHaveBeenCalledOnce()
      expect(writeText).toHaveBeenCalledWith(value)
      await waitFor(() =>
        expect(screen.getByText('Copied')).toBeInTheDocument(),
      )
      expect(window.getSelection()?.toString()).toBe('')
    } finally {
      Object.defineProperty(navigator, 'clipboard', {
        value: originalClipboard,
        configurable: true,
      })
    }
  })

  it('selects only the diagnostic ID when clipboard access is denied', () => {
    renderWithRouter(
      <AppErrorBoundary>
        <BrokenPage />
      </AppErrorBoundary>,
      {
        route: '/dashboard',
      },
    )

    const originalClipboard = Reflect.get(navigator, 'clipboard')
    Object.defineProperty(navigator, 'clipboard', {
      value: undefined,
      configurable: true,
    })
    try {
      const button = screen.getByRole('button', {
        name: 'Copy diagnostic ID',
      })
      const value = screen.getByTestId('diagnostic-id-value').textContent

      fireEvent.click(button)

      expect(screen.queryByText('Copied')).not.toBeInTheDocument()
      expect(window.getSelection()?.toString()).toBe(value)
    } finally {
      Object.defineProperty(navigator, 'clipboard', {
        value: originalClipboard,
        configurable: true,
      })
    }
  })

  it('uses the fallback when a lazy chunk rejects and Faro is unavailable', async () => {
    delete telemetry.api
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
    expect(
      screen.getByRole('button', { name: 'Copy diagnostic ID' }),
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
