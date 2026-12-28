import { act } from '@testing-library/react'
import { HttpResponse, http } from 'msw'
import { describe, expect, it, vi } from 'vitest'
import { analyticsKeys } from '@/features/analytics/keys'
import { inventoryKeys } from '@/features/inventory/keys'
import { buildReceiptDetail } from '@/test/factories/receipts.factory'
import { apiPath, requireContext } from '@/test/mocks/handlers/context'
import { server } from '@/test/mocks/server'
import { createTestQueryClient, renderHookWithProviders } from '@/test/render'
import { receiptsKeys } from './keys'
import { useReceipt, useReceipts, useVerifyReceipt } from './receiptsApi'

describe('receipts API contracts', () => {
  it('does not request an inactive list or an unidentified detail', () => {
    const list = renderHookWithProviders(() =>
      useReceipts('userId-1', 'shop-1', false),
    )
    const detail = renderHookWithProviders(() =>
      useReceipt('userId-1', 'shop-1', ''),
    )
    expect(list.result.current.fetchStatus).toBe('idle')
    expect(detail.result.current.fetchStatus).toBe('idle')
  })
  it('updates processing receipts on invalidation without periodic polling', async () => {
    vi.useFakeTimers()
    let calls = 0
    server.use(
      http.get(apiPath('/receipts/rc-1'), () => {
        calls += 1
        return HttpResponse.json({
          receipt: buildReceiptDetail({
            status: calls === 1 ? 'processing' : 'unverified',
          }),
        })
      }),
    )
    const { result, queryClient } = renderHookWithProviders(() =>
      useReceipt('userId-1', 'shop-1', 'rc-1'),
    )
    await act(() => vi.advanceTimersByTimeAsync(20))
    expect(result.current.data?.receipt.status).toBe('processing')
    await act(() => vi.advanceTimersByTimeAsync(3020))
    expect(calls).toBe(1)
    await act(() =>
      queryClient.invalidateQueries({
        queryKey: receiptsKeys.receipt('shop-1', 'rc-1'),
      }),
    )
    await act(() => vi.advanceTimersByTimeAsync(20))
    expect(result.current.data?.receipt.status).toBe('unverified')
    await act(() => vi.advanceTimersByTimeAsync(6000))
    expect(calls).toBe(2)
  })
  it('posts accepted line IDs and invalidates receipts, inventory and money', async () => {
    let body: unknown
    server.use(
      http.post(apiPath('/receipts/rc-1/verify'), async ({ request }) => {
        body = await request.json()
        return (
          requireContext(request) ??
          HttpResponse.json({
            receiptId: 'rc-1',
            status: 'verified',
            accepted: 1,
            rejected: 0,
          })
        )
      }),
    )
    const client = createTestQueryClient()
    client.setDefaultOptions({ queries: { gcTime: Infinity, retry: false } })
    client.setQueryData(receiptsKeys.receipt('shop-1', 'rc-1'), {
      receipt: buildReceiptDetail(),
    })
    client.setQueryData(receiptsKeys.receipts('shop-1'), {})
    client.setQueryData(inventoryKeys.inventory('shop-1'), {})
    client.setQueryData(analyticsKeys.dashboard('shop-1', '30d'), {})
    const { result } = renderHookWithProviders(
      () => useVerifyReceipt('userId-1', 'shop-1'),
      {
        queryClient: client,
      },
    )
    const payload = { items: [{ id: 'li-1', accepted: true }] }
    await act(() => result.current.mutateAsync({ id: 'rc-1', body: payload }))
    expect(body).toEqual(payload)
    expect(client.getQueryData(receiptsKeys.receipt('shop-1', 'rc-1'))).toEqual(
      {
        receipt: { ...buildReceiptDetail(), status: 'verified' },
      },
    )
    expect(
      client.getQueryState(receiptsKeys.receipts('shop-1'))?.isInvalidated,
    ).toBe(true)
    expect(
      client.getQueryState(inventoryKeys.inventory('shop-1'))?.isInvalidated,
    ).toBe(true)
    expect(
      client.getQueryState(analyticsKeys.dashboard('shop-1', '30d'))
        ?.isInvalidated,
    ).toBe(true)
    client.clear()
  })
})

vi.mock('@/features/sync/documentsApi', async () => ({
  documentFetch: (await import('@/lib/api')).apiFetch,
}))
