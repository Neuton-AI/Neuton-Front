import { act, waitFor } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { authState, resetAuth } from '@/test/auth'
import { renderHookWithProviders } from '@/test/render'
import { useDashboardPage } from '../DashboardPage.module'

vi.mock(
  '@/features/auth/auth',
  async () => (await import('@/test/auth')).authMock,
)
beforeEach(resetAuth)
it('loads analytics and switches derived profitability without another view calculation', async () => {
  authState.permissions = ['dashboard.view_financials']
  const { result } = renderHookWithProviders(() => useDashboardPage())
  await waitFor(() => {
    expect(result.current.summary?.netProfit).toBe(11)
  })
  expect(result.current.profitPerOrder).toBe(5.5)
  act(() => {
    result.current.setProfitability('median')
  })
  expect(result.current.profitPerOrder).toBe(4)
  act(() => {
    result.current.setPeriod('7d')
  })
  expect(result.current.periodLabel).toBe('7D')
})
