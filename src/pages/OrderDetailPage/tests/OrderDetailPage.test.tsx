import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import type { OrderDetail, OrderStatus } from '@/features/orders/types'
import type { ShopPermission } from '@/features/shops/types'
import type * as apiModule from '@/lib/api'
import type { RequestOptions } from '@/lib/api'
import { ApiError } from '@/lib/api'
import { asyncMock } from '@/test/asyncMock'
import { renderWithRouter } from '@/test/render'
import { requireTestValue } from '../../../test/requireTestValue'

const api = vi.hoisted(() => ({
  apiFetch:
    vi.fn<(path: string, options?: RequestOptions) => Promise<unknown>>(),
}))

vi.mock('@/lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof apiModule>()),
  apiFetch: api.apiFetch,
}))

const state = vi.hoisted(
  (): { role: string; permissions: ShopPermission[] } => ({
    role: 'owner',
    permissions: ['orders.view_profit'],
  }),
)

vi.mock('@/features/auth/auth', async () => {
  const { buildShop } = await import('@/test/factories/shops.factory')
  const shop = buildShop()
  return {
    useAuth: () => ({
      session: null,
      loading: false,
      user: { id: 'u1' },
      userId: 'userId-1',
    }),
    useShopMemberships: () => ({
      memberships: [{ shopId: 'shop-1', role: state.role, shops: shop }],
      activeShopId: 'shop-1',
      hasPermission: (permission: ShopPermission) =>
        state.permissions.includes(permission),
      loading: false,
      error: null,
      setActiveShopId: vi.fn(),
      reload: vi.fn(),
    }),
    useCurrentShop: () => shop,
  }
})

const { OrderDetailPage } = await import(
  '@/pages/OrderDetailPage/OrderDetailPage'
)

function makeOrderDetail(status: OrderStatus): OrderDetail {
  return {
    id: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
    orderNumber: 42,
    shopId: 'shop-1',
    userId: 'u1',
    customerName: 'Maya C.',
    orderDate: '2026-09-28T10:00:00.000Z',
    destinationAddress: '123 Main St',
    deliveryFee: '10.00',
    appliedProfitMargin: '30.00',
    totalCost: '40.00',
    totalAmount: '62.12',
    status,
    cancellationMadeItems: status === 'cancelled' ? false : null,
    cancelledAt: status === 'cancelled' ? '2026-09-29T10:00:00.000Z' : null,
    cancelledByUserId: null,
    stockAdded: [],
    netProfit: 22.12,
    createdAt: '2026-09-28T10:00:00.000Z',
    items: [
      {
        id: 'li-1',
        recipeId: 'r-1',
        name: 'Focaccia',
        quantity: '2.000',
        costComplete: true,
        unitCost: '20.00',
        unitPrice: '31.06',
      },
    ],
  }
}

function mockApi(beforeUndo?: () => void) {
  const current: { status: OrderStatus } = { status: 'processing' }

  api.apiFetch.mockImplementation(
    asyncMock((path: string, options?: { syncSnapshot?: boolean }) => {
      if (path.endsWith('/undo-delivery')) {
        beforeUndo?.()
        current.status = 'processing'
        return { order: makeOrderDetail(current.status), syncVersion: 101 }
      }
      if (options?.syncSnapshot)
        return { order: makeOrderDetail(current.status), syncVersion: 100 }
      if (path.endsWith('/verify')) {
        current.status = 'delivered'
        const { items: _dropped, ...row } = makeOrderDetail('delivered')
        return { order: row }
      }
      return { order: makeOrderDetail(current.status) }
    }),
  )

  return current
}

beforeEach(() => {
  api.apiFetch.mockReset()
  state.role = 'owner'
  state.permissions = [
    'orders.view_profit',
    'orders.edit',
    'orders.mark_delivered',
    'orders.undo_delivery',
    'orders.cancel',
    'payments.view',
    'payments.record',
    'payments.record_refund',
  ]
})

function renderDetail() {
  return renderWithRouter(
    <Routes>
      <Route path="/orders/:id" element={<OrderDetailPage />} />
      <Route path="/orders/:id/edit" element={<h1>Edit order</h1>} />
      <Route path="/orders" element={<h1>Orders</h1>} />
    </Routes>,
    { route: '/orders/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee' },
  )
}

describe('OrderDetailPage profit', () => {
  it.each(['admin', 'member'] as const)(
    'hides profit and costs from %s even on an older response',
    async (role) => {
      state.role = role
      state.permissions = ['payments.view']
      const order = makeOrderDetail('processing')
      const paymentSummary = {
        status: 'deposited',
        totalReceived: '20.00',
        balanceDue: '42.12',
        refundDue: '0.00',
        depositAmount: '20.00',
        depositDate: null,
      }
      api.apiFetch.mockResolvedValue({ order: { ...order, paymentSummary } })
      renderDetail()
      expect(await screen.findByText('Focaccia')).toBeInTheDocument()
      expect(screen.getByText('2 × $31.06')).toBeInTheDocument()
      expect(
        within(screen.getByRole('region', { name: 'Payments' })).getByText(
          '$42.12',
        ),
      ).toBeInTheDocument()
      expect(screen.queryByText('Profit')).not.toBeInTheDocument()
      expect(screen.queryByText(/% margin/)).not.toBeInTheDocument()
      expect(screen.queryByText('Production cost')).not.toBeInTheDocument()
      expect(screen.queryByText('$22.12')).not.toBeInTheDocument()
      expect(screen.queryByText('$40.00')).not.toBeInTheDocument()
    },
  )

  it('renders an order with redacted amounts while the active shop grants profit access', async () => {
    const {
      netProfit: _profit,
      totalCost: _cost,
      appliedProfitMargin: _margin,
      items,
      ...order
    } = makeOrderDetail('processing')
    api.apiFetch.mockResolvedValue({
      order: {
        ...order,
        items: items.map(({ unitCost: _unitCost, ...item }) => item),
      },
    })
    renderDetail()
    expect(await screen.findByText('Focaccia')).toBeInTheDocument()
    expect(screen.getByText('2 × $31.06')).toBeInTheDocument()
    expect(screen.queryByText('Profit')).not.toBeInTheDocument()
    expect(
      screen.queryByText(/% margin|NaN|Production cost/),
    ).not.toBeInTheDocument()
  })
})

describe('OrderDetailPage payments', () => {
  it('lets a Member record a deposit and see the updated history and balance', async () => {
    state.role = 'member'
    state.permissions = ['payments.view', 'payments.record']
    const user = userEvent.setup()
    const {
      netProfit: _profit,
      totalCost: _cost,
      appliedProfitMargin: _margin,
      ...order
    } = makeOrderDetail('processing')
    const initial = {
      status: 'unpaid' as const,
      totalReceived: '0.00',
      balanceDue: '62.12',
      refundDue: '0.00',
      depositAmount: '0.00',
      depositDate: null,
    }
    let snapshot: { order: OrderDetail; syncVersion: number } = {
      order: { ...order, paymentSummary: initial },
      syncVersion: 100,
    }
    api.apiFetch.mockImplementation(
      asyncMock((path: string, options?: { syncSnapshot?: boolean }) => {
        if (path.endsWith('/payments')) {
          snapshot = {
            order: {
              ...order,
              paymentSummary: {
                ...initial,
                status: 'deposited',
                totalReceived: '20.00',
                balanceDue: '42.12',
                depositAmount: '20.00',
              },
              paymentHistory: [
                {
                  id: 'deposit-1',
                  kind: 'deposit',
                  amount: '20.00',
                  occurredAt: '2026-09-28T10:00:00.000Z',
                  recordedAt: '2026-09-28T10:00:00.000Z',
                  recordedByUserId: 'u1',
                },
              ],
            },
            syncVersion: Date.now(),
          }
          return snapshot
        }
        return options?.syncSnapshot ? snapshot : { order: snapshot.order }
      }),
    )
    renderDetail()
    await user.click(
      await screen.findByRole('button', { name: 'Record payment' }),
    )
    const dialog = await screen.findByRole('dialog', { name: 'Record payment' })
    await user.click(within(dialog).getByRole('radio', { name: 'Deposit' }))
    const amount = within(dialog).getByLabelText('Amount')
    await user.clear(amount)
    await user.type(amount, '20.00')
    await user.click(
      within(dialog).getByRole('button', { name: 'Record payment' }),
    )
    await waitFor(() => {
      expect(
        document.querySelector(
          '[role="dialog"][aria-labelledby="confirm-dialog-title"]',
        ),
      ).toBeNull()
    })
    const payments = await screen.findByRole('region', { name: 'Payments' })
    expect(await within(payments).findByText('Deposited')).toBeInTheDocument()
    expect(within(payments).getByText('$42.12')).toBeInTheDocument()
    expect(within(payments).getByText('Deposit')).toBeInTheDocument()
    const paymentCall = api.apiFetch.mock.calls.find(([path]) =>
      /\/payments$/.test(path),
    )
    expect(requireTestValue(paymentCall)[0]).toMatch(/\/payments$/)
    const paymentOptions = requireTestValue(requireTestValue(paymentCall)[1])
    expect(paymentOptions.method).toBe('POST')
    expect(paymentOptions.body).toMatchObject({
      kind: 'deposit',
      amount: '20.00',
    })
    expect(paymentOptions.sync).toMatchObject({ baseVersion: 100 })
  })

  it('keeps order prices visible when the session has no payment-history grant', async () => {
    state.permissions = ['orders.view_profit']
    mockApi()
    renderDetail()
    expect(await screen.findByText('2 × $31.06')).toBeVisible()
    expect(
      screen.queryByRole('region', { name: 'Payments' }),
    ).not.toBeInTheDocument()
  })

  it('preserves a stale payment draft and requires another confirmation after reload', async () => {
    const user = userEvent.setup()
    const order = makeOrderDetail('processing')
    let baseVersion = 100
    const submittedVersions: number[] = []
    api.apiFetch.mockImplementation(
      asyncMock((path: string, options?: RequestOptions) => {
        if (path.endsWith('/payments')) {
          submittedVersions.push(
            requireTestValue(
              requireTestValue(requireTestValue(options).sync).baseVersion,
            ),
          )
          baseVersion = 101
          throw new ApiError('This order changed', 409)
        }
        const current: OrderDetail = {
          ...order,
          paymentSummary: {
            status: 'unpaid',
            totalReceived: '0.00',
            balanceDue: baseVersion === 100 ? '62.12' : '40.00',
            refundDue: '0.00',
            depositAmount: '0.00',
            depositDate: null,
          },
        }
        return options?.syncSnapshot
          ? { order: current, syncVersion: baseVersion }
          : { order: current }
      }),
    )
    renderDetail()
    await user.click(
      await screen.findByRole('button', { name: 'Record payment' }),
    )
    const dialog = within(
      await screen.findByRole('dialog', { name: 'Record payment' }),
    )
    const amount = dialog.getByLabelText('Amount')
    await user.clear(amount)
    await user.type(amount, '20.00')
    const confirm = dialog.getByRole('button', { name: 'Record payment' })
    await user.click(confirm)
    expect(await dialog.findByText('This order changed')).toBeInTheDocument()
    expect(confirm).toBeDisabled()
    await user.click(dialog.getByRole('button', { name: 'Reload order' }))
    await waitFor(() => expect(confirm).toBeEnabled())
    expect(amount).toHaveValue(20)
    expect(
      dialog.getByText('Balance due after payment · $20.00'),
    ).toBeInTheDocument()
    expect(submittedVersions).toEqual([100])
    await user.click(confirm)
    await waitFor(() => {
      expect(submittedVersions).toEqual([100, 101])
    })
  })
})

describe('OrderDetailPage refunds', () => {
  function mockRefund() {
    const order = makeOrderDetail('cancelled')
    const summary = {
      status: 'pending_refund' as const,
      totalReceived: '20.00',
      balanceDue: '0.00',
      refundDue: '20.00',
      depositAmount: '20.00',
      depositDate: '2026-09-28T10:00:00.000Z',
    }
    const deposit = {
      id: 'deposit-1',
      kind: 'deposit' as const,
      amount: '20.00',
      occurredAt: '2026-09-28T10:00:00.000Z',
      recordedAt: '2026-09-28T10:00:00.000Z',
      recordedByUserId: 'u1',
    }
    let snapshot: { order: OrderDetail; syncVersion: number } = {
      order: { ...order, paymentSummary: summary, paymentHistory: [deposit] },
      syncVersion: 100,
    }
    const submissions: Array<{
      body: { occurredAt: string }
      sync: NonNullable<RequestOptions['sync']>
    }> = []
    api.apiFetch.mockImplementation(
      asyncMock((path: string, options?: RequestOptions) => {
        if (path.endsWith('/refund')) {
          const request = requireTestValue(options)
          const body = z.object({ occurredAt: z.string() }).parse(request.body)
          const sync = requireTestValue(request.sync)
          submissions.push({ body, sync })
          if (submissions.length === 1)
            throw new ApiError('Connection lost', 503)
          snapshot = {
            order: {
              ...order,
              paymentSummary: {
                ...summary,
                status: 'refunded',
                refundDue: '0.00',
              },
              paymentHistory: [
                deposit,
                {
                  ...deposit,
                  id: 'refund-1',
                  kind: 'refund',
                  occurredAt: body.occurredAt,
                },
              ],
            },
            syncVersion: sync.updatedAt,
          }
          return snapshot
        }
        return options?.syncSnapshot ? snapshot : { order: snapshot.order }
      }),
    )
    return submissions
  }

  it('requires confirmation, preserves a failed refund, and retries the same mutation', async () => {
    state.role = 'admin'
    state.permissions = ['payments.view', 'payments.record_refund']
    const user = userEvent.setup()
    const submissions = mockRefund()
    renderDetail()
    const payments = await screen.findByRole('region', { name: 'Payments' })
    const action = await within(payments).findByRole('button', {
      name: 'Record refund',
    })
    await user.click(action)
    let dialog = within(
      await screen.findByRole('dialog', { name: 'Record refund' }),
    )
    expect(await dialog.findByText('Refund due · $20.00')).toBeInTheDocument()
    expect(dialog.getByRole('button', { name: 'Record refund' })).toBeDisabled()
    await user.click(dialog.getByRole('button', { name: 'Back' }))
    expect(action).toHaveFocus()
    expect(submissions).toHaveLength(0)
    await waitFor(() => {
      expect(
        document.querySelector(
          '[role="dialog"][aria-labelledby="confirm-dialog-title"]',
        ),
      ).toBeNull()
    })

    await user.click(action)
    dialog = within(
      await screen.findByRole('dialog', { name: 'Record refund' }),
    )
    const date = dialog.getByLabelText('Refunded on')
    await user.clear(date)
    await user.type(date, '2026-09-29')
    await user.click(dialog.getByRole('checkbox', { name: /already returned/ }))
    await user.click(dialog.getByRole('button', { name: 'Record refund' }))
    expect(await dialog.findByText('Connection lost')).toBeInTheDocument()
    expect(within(payments).getByText('Pending refund')).toBeInTheDocument()
    expect(date).toHaveValue('2026-09-29')
    await user.click(dialog.getByRole('button', { name: 'Record refund' }))
    await waitFor(() => {
      expect(
        document.querySelector(
          '[role="dialog"][aria-labelledby="confirm-dialog-title"]',
        ),
      ).toBeNull()
    })
    expect(await within(payments).findAllByText('Refunded')).toHaveLength(2)
    const history = within(payments).getByRole('list', {
      name: 'Payment history',
    })
    expect(within(history).getByText('-$20.00')).toBeInTheDocument()
    expect(within(history).getByText(/Sep 29, 2026/)).toBeInTheDocument()
    expect(submissions).toHaveLength(2)
    expect(requireTestValue(submissions[1]).sync).toEqual(
      requireTestValue(submissions[0]).sync,
    )
    expect(requireTestValue(submissions[0]).sync.baseVersion).toBe(100)
    expect(requireTestValue(submissions[0]).body).toEqual({
      occurredAt: new Date('2026-09-29T00:00').toISOString(),
    })
  })

  it('shows refund information to members without offering the action', async () => {
    state.role = 'member'
    state.permissions = ['payments.view', 'payments.record']
    mockRefund()
    renderDetail()
    expect(await screen.findByText('Pending refund')).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Record refund' }),
    ).not.toBeInTheDocument()
  })
})

describe('OrderDetailPage delivery', () => {
  it('shows the order number, customer, date, and profit metrics', async () => {
    mockApi()
    renderDetail()

    expect(await screen.findByText('Processing')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Maya C.' })).toBeInTheDocument()
    expect(screen.getByText('Order #42')).toBeInTheDocument()
    const profit = requireTestValue(screen.getByText('Profit').parentElement)
    expect(within(profit).getByText('$22.12')).toBeInTheDocument()
    expect(within(profit).getByText('36% margin')).toBeInTheDocument()
    expect(screen.queryByText('Distance fee')).not.toBeInTheDocument()
  })

  it('keeps manual actions and hides attachments from older order responses', async () => {
    api.apiFetch.mockResolvedValue({
      order: {
        ...makeOrderDetail('processing'),
        documentUrl: 'https://example.test/order.pdf',
        sources: [
          {
            sourceId: 'old-source',
            storagePath: 'shop-1/orders/old.pdf',
            originalFilename: 'old.pdf',
            contentType: 'application/pdf',
          },
        ],
      },
    })
    renderDetail()

    expect(await screen.findByRole('button', { name: 'Edit' })).toBeVisible()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeVisible()
    expect(screen.queryByText('Original scans')).not.toBeInTheDocument()
    expect(
      screen.queryByRole('link', { name: 'View attached document' }),
    ).not.toBeInTheDocument()
  })

  it('shows the three footer actions in order for a processing order', async () => {
    const user = userEvent.setup()
    mockApi()
    renderDetail()

    await screen.findByRole('button', { name: 'Deliver' })
    const footer = screen.getByRole('group', { name: 'Order actions' })
    const buttons = within(footer).getAllByRole('button')
    expect(buttons.map((button) => button.textContent)).toEqual([
      'Cancel',
      'Edit',
      'Deliver',
    ])
    await user.click(within(footer).getByRole('button', { name: 'Edit' }))
    expect(
      await screen.findByRole('heading', { name: 'Edit order' }),
    ).toBeInTheDocument()
  })

  it('gives Members an edit action on processing orders', async () => {
    state.role = 'member'
    state.permissions = ['orders.edit']
    mockApi()
    renderDetail()
    const footer = await screen.findByRole('group', { name: 'Order actions' })
    expect(
      within(footer)
        .getAllByRole('button')
        .map((button) => requireTestValue(button.textContent).trim()),
    ).toEqual(['Edit'])
  })

  it('lets an owner dismiss or confirm undo delivery while keeping the order open', async () => {
    const user = userEvent.setup()
    const current = mockApi()
    current.status = 'delivered'
    renderDetail()

    const action = await screen.findByRole('button', { name: 'Undo delivery' })
    await user.click(action)
    let dialog = screen.getByRole('dialog', { name: 'Undo delivery?' })
    expect(
      within(dialog).getByText(
        'Only undo delivery if the order was marked Delivered by mistake.',
      ),
    ).toBeInTheDocument()
    await user.click(
      within(dialog).getByRole('button', { name: 'Keep delivered' }),
    )
    expect(current.status).toBe('delivered')
    expect(action).toHaveFocus()
    await waitFor(() => {
      expect(
        document.querySelector(
          '[role="dialog"][aria-labelledby="confirm-dialog-title"]',
        ),
      ).toBeNull()
    })
    await user.click(action)
    dialog = screen.getByRole('dialog', { name: 'Undo delivery?' })
    const confirm = within(dialog).getByRole('button', {
      name: 'Undo delivery',
    })
    await waitFor(() => expect(confirm).toBeEnabled())
    await user.click(confirm)
    expect(await screen.findByText('Processing')).toBeInTheDocument()
    expect(screen.getByText('Focaccia')).toBeInTheDocument()
    const undoCall = api.apiFetch.mock.calls.find(([path]) =>
      /\/undo-delivery$/.test(path),
    )
    expect(requireTestValue(undoCall)[0]).toMatch(/\/undo-delivery$/)
    const undoOptions = requireTestValue(requireTestValue(undoCall)[1])
    expect(undoOptions.method).toBe('POST')
    expect(undoOptions.body).toEqual({ confirmedMarkedByMistake: true })
    expect(undoOptions.sync).toMatchObject({ baseVersion: 100 })
  })

  it('hides undo delivery from members', async () => {
    state.role = 'member'
    state.permissions = ['orders.edit']
    mockApi().status = 'delivered'
    renderDetail()
    expect(await screen.findByText('Delivered')).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Undo delivery' }),
    ).not.toBeInTheDocument()
  })

  it('keeps a retryable error in the dialog and reuses the sync request', async () => {
    const user = userEvent.setup()
    const beforeUndo = vi.fn().mockImplementationOnce(() => {
      throw new Error('Connection lost')
    })
    mockApi(beforeUndo).status = 'delivered'
    renderDetail()

    await user.click(
      await screen.findByRole('button', { name: 'Undo delivery' }),
    )
    const dialog = screen.getByRole('dialog', { name: 'Undo delivery?' })
    const confirm = within(dialog).getByRole('button', {
      name: 'Undo delivery',
    })
    await waitFor(() => expect(confirm).toBeEnabled())
    await user.click(confirm)
    expect(
      await within(dialog).findByText('Connection lost'),
    ).toBeInTheDocument()
    await user.click(confirm)
    expect(await screen.findByText('Processing')).toBeInTheDocument()
    const attempts = api.apiFetch.mock.calls.filter(([path]) =>
      path.endsWith('/undo-delivery'),
    )
    expect(attempts).toHaveLength(2)
    expect(requireTestValue(requireTestValue(attempts[1])[1]).sync).toEqual(
      requireTestValue(requireTestValue(attempts[0])[1]).sync,
    )
  })

  it('sends the delivered transition and flips the sheet to delivered', async () => {
    state.role = 'admin'
    state.permissions = [
      'orders.edit',
      'orders.mark_delivered',
      'orders.undo_delivery',
      'orders.cancel',
    ]
    const user = userEvent.setup()
    mockApi()
    renderDetail()

    await user.click(await screen.findByRole('button', { name: 'Deliver' }))

    await waitFor(() => {
      expect(api.apiFetch).toHaveBeenCalledWith(
        '/orders/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee/verify',
        expect.objectContaining({
          method: 'POST',
          shopId: 'shop-1',
        }),
      )
    })
    expect(await screen.findByText('Delivered')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Deliver' })).toBeNull()
    expect(screen.getByText('Focaccia')).toBeInTheDocument()
  })

  it('keeps the button in place and explains a failed transition', async () => {
    const user = userEvent.setup()
    api.apiFetch.mockImplementation(
      asyncMock((path: string) => {
        if (path.endsWith('/verify')) {
          throw new Error('Order is already delivered')
        }
        return { order: makeOrderDetail('processing') }
      }),
    )
    renderDetail()

    await user.click(await screen.findByRole('button', { name: 'Deliver' }))

    expect(
      await screen.findByText('Order is already delivered'),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Deliver' })).toBeInTheDocument()
  })
})

describe('OrderDetailPage cancellation', () => {
  it('shows the invoice number as the headline handle', async () => {
    api.apiFetch.mockResolvedValue({ order: makeOrderDetail('processing') })
    renderDetail()

    expect(await screen.findByText('Order #42')).toBeInTheDocument()
  })

  it('requires an explicit No before permanently deleting and returning to Orders', async () => {
    const user = userEvent.setup()
    const order = {
      ...makeOrderDetail('processing'),
      paymentSummary: {
        status: 'unpaid',
        totalReceived: '0.00',
        balanceDue: '62.12',
        refundDue: '0.00',
        depositAmount: '0.00',
        depositDate: null,
      },
    }
    api.apiFetch.mockImplementation(
      asyncMock((path: string, options?: { syncSnapshot?: boolean }) => {
        if (path.endsWith('/cancel'))
          return { outcome: 'deleted', orderId: order.id }
        return options?.syncSnapshot ? { order, syncVersion: 100 } : { order }
      }),
    )
    renderDetail()

    await user.click(await screen.findByRole('button', { name: 'Cancel' }))

    const dialog = await screen.findByRole('dialog', {
      name: 'Cancel order',
    })
    expect(
      within(dialog).getByText('Was anything made for this order?'),
    ).toBeInTheDocument()
    expect(api.apiFetch).not.toHaveBeenCalledWith(
      '/orders/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee/cancel',
      expect.objectContaining({ method: 'POST' }),
    )

    await user.click(within(dialog).getByRole('radio', { name: 'No' }))
    await user.click(
      within(dialog).getByRole('button', { name: 'Delete order' }),
    )

    await waitFor(() => {
      const cancelCall = api.apiFetch.mock.calls.find(([path]) =>
        path.endsWith('/cancel'),
      )
      expect(requireTestValue(cancelCall)[0]).toBe(
        '/orders/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee/cancel',
      )
      const cancelOptions = requireTestValue(requireTestValue(cancelCall)[1])
      expect(cancelOptions.method).toBe('POST')
      expect(cancelOptions.shopId).toBe('shop-1')
      expect(cancelOptions.body).toEqual({ madeItems: false, stockItems: [] })
      expect(cancelOptions.sync).toMatchObject({ baseVersion: 100 })
    })
    expect(
      await screen.findByRole('heading', { name: 'Orders' }),
    ).toBeInTheDocument()
  })

  it('closes the confirmation without deleting when cancelled', async () => {
    const user = userEvent.setup()
    api.apiFetch.mockResolvedValue({ order: makeOrderDetail('processing') })
    renderDetail()

    await user.click(await screen.findByRole('button', { name: 'Cancel' }))
    const dialog = await screen.findByRole('dialog', {
      name: 'Cancel order',
    })

    await user.click(within(dialog).getByRole('button', { name: 'Keep order' }))

    expect(screen.queryByRole('dialog', { name: 'Cancel order' })).toBeNull()
    expect(api.apiFetch).not.toHaveBeenCalledWith(
      '/orders/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee/cancel',
      expect.objectContaining({ method: 'POST' }),
    )
  })

  it('refreshes a stale cancellation after a deposit and waits for a new decision', async () => {
    const user = userEvent.setup()
    const order: OrderDetail = {
      ...makeOrderDetail('processing'),
      paymentSummary: {
        status: 'unpaid',
        totalReceived: '0.00',
        balanceDue: '62.12',
        refundDue: '0.00',
        depositAmount: '0.00',
        depositDate: null,
      },
    }
    let current = { order, syncVersion: 100 }
    let attempts = 0
    let failReload = true
    api.apiFetch.mockImplementation(
      asyncMock((path: string, options?: { syncSnapshot?: boolean }) => {
        if (path.endsWith('/cancel')) {
          attempts++
          if (attempts === 1) {
            current = {
              order: {
                ...order,
                paymentSummary: {
                  ...requireTestValue(order.paymentSummary),
                  status: 'deposited',
                  totalReceived: '20.00',
                  balanceDue: '42.12',
                },
              },
              syncVersion: 101,
            }
            throw new ApiError(
              'This order changed. Reload it before canceling.',
              409,
            )
          }
          current = {
            order: {
              ...current.order,
              status: 'cancelled',
              cancellationMadeItems: false,
              paymentSummary: {
                ...requireTestValue(current.order.paymentSummary),
                status: 'pending_refund',
                balanceDue: '0.00',
                refundDue: '20.00',
              },
            },
            syncVersion: 102,
          }
          return { ...current, outcome: 'cancelled', stockAdded: [] }
        }
        if (options?.syncSnapshot && attempts === 1 && failReload) {
          failReload = false
          throw new ApiError('Could not reload the order. Try again.', 503)
        }
        return options?.syncSnapshot ? current : { order: current.order }
      }),
    )
    renderDetail()
    await user.click(await screen.findByRole('button', { name: 'Cancel' }))
    const dialog = () =>
      within(screen.getByRole('dialog', { name: 'Cancel order' }))
    await user.click(dialog().getByRole('radio', { name: 'No' }))
    await user.click(dialog().getByRole('button', { name: 'Delete order' }))
    await user.click(
      await dialog().findByRole('button', { name: 'Reload order' }),
    )
    expect(
      await dialog().findByText('Could not reload the order. Try again.'),
    ).toBeInTheDocument()
    expect(
      dialog().getByRole('button', { name: 'Delete order' }),
    ).toBeDisabled()
    await user.click(dialog().getByRole('button', { name: 'Reload order' }))
    await waitFor(() =>
      expect(dialog().getByRole('radio', { name: 'No' })).not.toBeChecked(),
    )
    expect(attempts).toBe(1)
    await user.click(dialog().getByRole('radio', { name: 'No' }))
    expect(dialog().getByText('Refund due · $20.00')).toBeInTheDocument()
    await user.click(dialog().getByRole('button', { name: 'Cancel order' }))
    expect(await screen.findByText('Pending refund')).toBeInTheDocument()
    expect(
      screen.getByText('Nothing was made for this order.'),
    ).toBeInTheDocument()
  })

  it('dismisses the confirmation with Escape but keeps the order sheet open', async () => {
    const user = userEvent.setup()
    api.apiFetch.mockResolvedValue({ order: makeOrderDetail('processing') })
    renderDetail()

    await user.click(await screen.findByRole('button', { name: 'Cancel' }))
    await screen.findByRole('dialog', { name: 'Cancel order' })

    await user.keyboard('{Escape}')

    expect(screen.queryByRole('dialog', { name: 'Cancel order' })).toBeNull()
    expect(
      screen.getByRole('dialog', { name: 'Order details' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus()
  })

  it('shows the saved production decision and finished stock for a canceled order', async () => {
    const order = makeOrderDetail('cancelled')
    order.cancellationMadeItems = true
    order.stockAdded = [
      {
        id: 'stock-1',
        recipeId: 'r-1',
        sourceOrderItemId: 'li-1',
        quantityAdded: 2,
        quantityRemaining: 2,
        unitCost: '20.00',
        costComplete: true,
        createdAt: '2026-09-29T10:00:00.000Z',
      },
    ]
    api.apiFetch.mockResolvedValue({ order })
    renderDetail()

    expect(await screen.findByText('Canceled')).toBeInTheDocument()
    expect(
      screen.getByText('Items were made for this order.'),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('list', { name: 'Finished stock added' }),
    ).toHaveTextContent('Focaccia')
    expect(screen.queryByRole('button', { name: 'Deliver' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull()
  })
})

vi.mock('@/features/sync/documentsApi', async () => ({
  documentFetch: (await import('@/lib/api')).apiFetch,
}))
