import { act, waitFor } from '@testing-library/react'
import { delay, HttpResponse, http } from 'msw'
import type * as reactRouter from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { authState, resetAuth } from '@/test/auth'
import { buildOrder } from '@/test/factories/order.factory'
import { buildRecipe } from '@/test/factories/recipes.factory'
import { formEvent } from '@/test/formEvent'
import { apiPath } from '@/test/mocks/handlers/context'
import { server } from '@/test/mocks/server'
import { renderHookWithProviders } from '@/test/render'
import { requireTestValue } from '../../../test/requireTestValue'
import { useNewOrderPage } from '../NewOrderPage.module'

const navigate = vi.hoisted(() => vi.fn())
const syncDocuments = vi.hoisted(() => vi.fn())
vi.mock('@/features/sync/engine', () => ({ syncDocuments }))
vi.mock(
  '@/features/auth/auth',
  async () => (await import('@/test/auth')).authMock,
)
vi.mock('@/features/sync/documentsApi', async () => ({
  documentFetch: (await import('@/lib/api')).apiFetch,
}))
vi.mock('react-router-dom', async (original) => ({
  ...(await original<typeof reactRouter>()),
  useNavigate: () => navigate,
}))
const event = formEvent()
const orderWriteSchema = z.object({
  items: z.array(
    z.object({
      recipeId: z.string(),
      quantity: z.number(),
      expectedUnitPrice: z.string(),
    }),
  ),
  confirmedUnavailableRecipeIds: z.array(z.string()).optional(),
})
const recipe = buildRecipe({
  status: 'verified',
  orderPricing: { unitPrice: '20.00', unitCost: '5.0000', costComplete: true },
})
beforeEach(() => {
  resetAuth()
  navigate.mockReset()
  syncDocuments.mockReset().mockRejectedValue(new Error('Sync delayed'))
  server.use(
    http.get(apiPath('/recipes'), () =>
      HttpResponse.json({ recipes: [recipe] }),
    ),
  )
})
const fill = (model: ReturnType<typeof useNewOrderPage>) => {
  model.handleFieldChange('customerName', '  Ada  ')
  model.handleFieldChange('destinationAddress', '  12 Main St  ')
}
describe('useNewOrderPage local integration', () => {
  it('prices partial zero selections immediately from the local catalog', async () => {
    server.use(
      http.get(apiPath('/recipes'), () =>
        HttpResponse.json({
          recipes: [
            {
              ...recipe,
              orderPricing: {
                unitPrice: '0.00',
                unitCost: '0.0000',
                costComplete: false,
              },
            },
          ],
        }),
      ),
    )
    const { result } = renderHookWithProviders(() => useNewOrderPage())
    await waitFor(() => {
      expect(result.current.recipes).toHaveLength(1)
    })
    act(() => {
      result.current.changeQuantity(
        requireTestValue(result.current.recipes[0]),
        2,
      )
    })
    expect(result.current.quantityOf(recipe.id)).toBe(2)
    expect(result.current.subtotal).toBe(0)
  })
  it('sends final zero fee, separate delivery date and reviewed prices without distance/overrides', async () => {
    let body: unknown
    server.use(
      http.post(apiPath('/orders'), async ({ request }) => {
        body = await request.json()
        return HttpResponse.json({
          order: buildOrder({ id: 'saved' }),
          totals: { totalAmount: 62.12, deliveryFee: 0, netProfit: 1 },
        })
      }),
    )
    const { result } = renderHookWithProviders(() => useNewOrderPage())
    await waitFor(() => {
      expect(result.current.recipes).toHaveLength(1)
    })
    act(() => {
      result.current.changeQuantity(
        requireTestValue(result.current.recipes[0]),
        1,
      )
      fill(result.current)
      result.current.handleFieldChange('orderDate', '2026-11-19')
      result.current.handleFieldChange('deliveryDate', '2026-11-22')
      result.current.handleFieldChange('deliveryFee', '0')
    })
    await act(() => result.current.submit(event))
    expect(body).toEqual({
      customerName: 'Ada',
      destinationAddress: '12 Main St',
      orderDate: '2026-11-19T12:00:00.000Z',
      deliveryDate: '2026-11-22',
      deliveryFee: '0',
      items: [{ recipeId: recipe.id, quantity: 1, expectedUnitPrice: '20.00' }],
    })
    expect(navigate).toHaveBeenCalledWith('/orders/saved', {
      state: { fresh: true },
    })
  })
  it('retains the selected draft and form edits after a failed save and submits once', async () => {
    let writes = 0
    server.use(
      http.post(apiPath('/orders'), () => {
        writes++
        return HttpResponse.json(
          { error: { code: 'SERVICE_UNAVAILABLE', message: 'Cannot save' } },
          { status: 503 },
        )
      }),
    )
    const { result } = renderHookWithProviders(() => useNewOrderPage())
    await waitFor(() => {
      expect(result.current.recipes).toHaveLength(1)
    })
    act(() => {
      result.current.changeQuantity(
        requireTestValue(result.current.recipes[0]),
        1,
      )
      fill(result.current)
    })
    await act(() => result.current.submit(event))
    expect(result.current.itemsError).toBe('Cannot save')
    expect(result.current.quantityOf(recipe.id)).toBe(1)
    expect(result.current.formValues.customerName).toBe('  Ada  ')
    expect(writes).toBe(1)
    expect(navigate).not.toHaveBeenCalled()
  })
  it('rejects empty, anonymous, blank-required, invalid fee and invalid-date submissions', async () => {
    const { result, rerender } = renderHookWithProviders(() =>
      useNewOrderPage(),
    )
    await waitFor(() => {
      expect(result.current.loading).toBe(false)
    })
    await act(() => result.current.submit(event))
    act(() => {
      result.current.changeQuantity(
        requireTestValue(result.current.recipes[0]),
        1,
      )
    })
    await act(() => result.current.submit(event))
    expect(result.current.itemsError).toMatch(/required/)
    act(() => {
      fill(result.current)
      result.current.handleFieldChange('deliveryFee', '0.001')
    })
    await act(() => result.current.submit(event))
    expect(result.current.itemsError).toMatch(/delivery fee/i)
    act(() => {
      result.current.handleFieldChange('deliveryFee', '0')
      result.current.handleFieldChange('deliveryDate', '2026-02-29')
    })
    await act(() => result.current.submit(event))
    expect(result.current.itemsError).toMatch(/date/i)
    authState.userId = null
    rerender()
    await act(() => result.current.submit(event))
    expect(result.current.lines).toEqual([])
    expect(navigate).not.toHaveBeenCalled()
  })

  it.each(['price', 'availability', 'both'] as const)(
    'reconciles a %s conflict and waits for an explicit retry',
    async (kind) => {
      const first = { ...recipe, id: '00000000-0000-4000-8000-000000000001' }
      const second = {
        ...recipe,
        id: '00000000-0000-4000-8000-000000000002',
        name: 'Cake',
      }
      const lostItem = kind !== 'price'
      const changedPrice = kind !== 'availability'
      const currentPrice = changedPrice ? '30.00' : '20.00'
      const writes = vi.fn<(body: z.infer<typeof orderWriteSchema>) => void>()
      server.use(
        http.get(apiPath('/recipes'), () =>
          HttpResponse.json({ recipes: [first, second] }),
        ),
        http.post(apiPath('/orders'), async ({ request }) => {
          const payload: unknown = await request.json()
          writes(orderWriteSchema.parse(payload))
          if (writes.mock.calls.length > 1)
            return HttpResponse.json({
              order: buildOrder({ id: 'saved' }),
              totals: { totalAmount: 62.12, deliveryFee: 0 },
            })
          return HttpResponse.json(
            {
              error: {
                code: 'ORDER_REVIEW_REQUIRED',
                message: 'Review the updated order before saving.',
                details: {
                  reasons: [
                    ...(changedPrice ? ['PRICE_CHANGED'] : []),
                    ...(lostItem ? ['AVAILABILITY_CHANGED'] : []),
                  ],
                  unavailable: lostItem
                    ? [{ recipeId: second.id, reason: 'INACTIVE' }]
                    : [],
                  priceChanges: changedPrice
                    ? [
                        {
                          recipeId: first.id,
                          name: first.name,
                          expectedUnitPrice: '20.00',
                          currentUnitPrice: currentPrice,
                        },
                      ]
                    : [],
                  currentItems: [
                    {
                      recipeId: first.id,
                      name: first.name,
                      unitPrice: currentPrice,
                      costComplete: true,
                    },
                    ...(lostItem
                      ? []
                      : [
                          {
                            recipeId: second.id,
                            name: second.name,
                            unitPrice: '20.00',
                            costComplete: true,
                          },
                        ]),
                  ],
                },
              },
            },
            { status: 409 },
          )
        }),
      )
      const { result } = renderHookWithProviders(() => useNewOrderPage())
      await waitFor(() => {
        expect(result.current.recipes).toHaveLength(2)
      })
      act(() => {
        fill(result.current)
        result.current.changeQuantity(first, 1)
        result.current.changeQuantity(second, 1)
      })
      await act(() => result.current.submit(event))
      expect(syncDocuments).toHaveBeenCalledOnce()
      expect(writes).toHaveBeenCalledOnce()
      expect(navigate).not.toHaveBeenCalled()
      expect(result.current.formValues.customerName).toBe('  Ada  ')
      expect(result.current.lines[0]?.unitPrice).toBe(currentPrice)
      expect(result.current.unavailableIds).toEqual(lostItem ? [second.id] : [])
      expect(result.current.reviewOpen).toBe(false)
      await act(() => result.current.submit(event))
      if (lostItem) {
        expect(writes).toHaveBeenCalledOnce()
        expect(result.current.reviewOpen).toBe(true)
        await act(() => result.current.confirmReview())
      }
      expect(writes).toHaveBeenCalledTimes(2)
      expect(requireTestValue(writes.mock.calls[1])[0].items[0]).toEqual({
        recipeId: first.id,
        quantity: 1,
        expectedUnitPrice: currentPrice,
      })
      expect(
        requireTestValue(writes.mock.calls[1])[0].confirmedUnavailableRecipeIds,
      ).toEqual(lostItem ? [second.id] : undefined)
      expect(navigate).toHaveBeenCalledWith('/orders/saved', {
        state: { fresh: true },
      })
    },
  )

  it('blocks duplicate pending writes and refreshes a server-only all-unavailable result', async () => {
    const writes = vi.fn()
    server.use(
      http.post(apiPath('/orders'), async () => {
        writes()
        await delay(30)
        return HttpResponse.json(
          {
            error: {
              code: 'NO_AVAILABLE_ITEMS',
              message: 'No selected items are currently available.',
            },
          },
          { status: 409 },
        )
      }),
    )
    const { result } = renderHookWithProviders(() => useNewOrderPage())
    await waitFor(() => {
      expect(result.current.recipes).toHaveLength(1)
    })
    act(() => {
      fill(result.current)
      result.current.changeQuantity(recipe, 1)
    })
    await act(async () => {
      await Promise.all([
        result.current.submit(event),
        result.current.submit(event),
      ])
    })
    expect(writes).toHaveBeenCalledOnce()
    expect(result.current.itemsError).toBe('No available items to save')
    expect(result.current.quantityOf(recipe.id)).toBe(1)
    expect(syncDocuments).toHaveBeenCalledOnce()
    expect(navigate).not.toHaveBeenCalled()
  })

  it.each([201, 409])(
    'ignores a late %i response after leaving and returning to the original shop',
    async (status) => {
      let release!: () => void
      const responseReady = new Promise<void>((resolve) => {
        release = resolve
      })
      const received = vi.fn()
      server.use(
        http.post(apiPath('/orders'), async () => {
          received()
          await responseReady
          const body =
            status === 201
              ? { order: { id: 'old-order' } }
              : {
                  error: {
                    code: 'NO_AVAILABLE_ITEMS',
                    message: 'No selected items are currently available.',
                  },
                }
          return HttpResponse.json(body, { status })
        }),
      )
      const { result, rerender } = renderHookWithProviders(() =>
        useNewOrderPage(),
      )
      await waitFor(() => {
        expect(result.current.recipes).toHaveLength(1)
      })
      act(() => {
        fill(result.current)
        result.current.changeQuantity(recipe, 1)
      })
      let pending: Promise<void> | undefined
      try {
        act(() => {
          pending = result.current.submit(event)
        })
        await waitFor(() => {
          expect(received).toHaveBeenCalledOnce()
        })
        authState.activeShopId = 'shop-2'
        rerender()
        expect(result.current.lines).toEqual([])
        authState.activeShopId = 'shop-1'
        rerender()
        act(() => {
          result.current.handleFieldChange('customerName', 'New customer')
          result.current.changeQuantity(recipe, 2)
        })
      } finally {
        await act(async () => {
          release()
          await pending
        })
      }
      expect(result.current.formValues.customerName).toBe('New customer')
      expect(result.current.quantityOf(recipe.id)).toBe(2)
      expect(result.current.itemsError).toBeUndefined()
      expect(syncDocuments).not.toHaveBeenCalled()
      expect(navigate).not.toHaveBeenCalled()
    },
  )
})
