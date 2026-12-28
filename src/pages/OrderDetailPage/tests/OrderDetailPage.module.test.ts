import { act, waitFor } from '@testing-library/react'
import { HttpResponse, http } from 'msw'
import type * as reactRouter from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'
import { resetAuth } from '@/test/auth'
import { apiPath } from '@/test/mocks/handlers/context'
import { server } from '@/test/mocks/server'
import { renderHookWithProviders } from '@/test/render'
import { useOrderDetailPage } from '../OrderDetailPage.module'

vi.mock(
  '@/features/auth/auth',
  async () => (await import('@/test/auth')).authMock,
)
vi.mock('react-router-dom', async (original) => ({
  ...(await original<typeof reactRouter>()),
  useParams: () => ({ id: 'o1' }),
}))
beforeEach(resetAuth)
it('derives margin from server money and exposes failed delivery near its action', async () => {
  server.use(
    http.post(apiPath('/orders/o1/verify'), () =>
      HttpResponse.json(
        { error: { code: 'INTERNAL_ERROR', message: 'Delivery failed' } },
        { status: 500 },
      ),
    ),
  )
  const { result } = renderHookWithProviders(() => useOrderDetailPage())
  await waitFor(() => {
    expect(result.current.order).not.toBeNull()
  })
  expect(result.current.profit?.marginPercent).toBeCloseTo(
    (22.12 / 62.12) * 100,
  )
  await act(() => result.current.markDelivered())
  expect(result.current.markError).toBe('Delivery failed')
  expect(result.current.error).toBeNull()
})

vi.mock('@/features/sync/documentsApi', async () => ({
  documentFetch: (await import('@/lib/api')).apiFetch,
}))
