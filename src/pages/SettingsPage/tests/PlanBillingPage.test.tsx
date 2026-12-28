import type * as paddleModule from '@paddle/paddle-js'
import { CheckoutEventNames } from '@paddle/paddle-js'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as checkout from '@/features/billing/checkout'
import { authState, resetAuth } from '@/test/auth'
import { apiPath } from '@/test/mocks/handlers/context'
import { server } from '@/test/mocks/server'
import { renderWithRouter } from '@/test/render'
import { PlanBillingPage } from '../components/PlanBillingPage'

type PaddleInitOptions = {
  eventCallback?: (event: {
    name?: string
    data?: { transaction_id?: string }
  }) => void
}

const paddleSdk = vi.hoisted(() => ({
  initializePaddle: vi.fn<(options: PaddleInitOptions) => Promise<unknown>>(),
}))

vi.mock('@paddle/paddle-js', async (original) => ({
  ...(await original<typeof paddleModule>()),
  initializePaddle: paddleSdk.initializePaddle,
}))
vi.mock(
  '@/features/auth/auth',
  async () => (await import('@/test/auth')).authMock,
)
beforeEach(resetAuth)

function renderPlanBilling(route = '/settings/plan') {
  return renderWithRouter(
    <Routes>
      <Route path="/settings" element={<h1>Settings hub</h1>} />
      <Route path="/settings/plan" element={<PlanBillingPage />} />
      <Route path="/catalog" element={<h1>Catalog</h1>} />
    </Routes>,
    { route },
  )
}

describe('PlanBillingPage', () => {
  it('renders Settings back header, shop subtitle, usage meters, and omits Back to shop and Sign out', async () => {
    server.use(
      http.get(apiPath('/billing/usage'), ({ request }) => {
        expect(request.headers.get('x-shop-id')).toBe('shop-1')
        return HttpResponse.json({
          plan: 'solo',
          canManageBilling: true,
          recipes: { used: 4, reserved: 0, limit: 10 },
          receipts: {
            used: 25,
            reserved: 0,
            limit: 25,
            resetsAt: '2027-01-01T05:00:00.000Z',
          },
        })
      }),
    )

    renderPlanBilling()

    const backLink = within(screen.getByRole('main')).getByRole('link', {
      name: 'Settings',
    })
    expect(backLink).toHaveAttribute('href', '/settings')
    expect(
      screen.getByRole('heading', { level: 1, name: 'Plan & billing' }),
    ).toBeVisible()
    expect(screen.getByText('testShop')).toBeVisible()
    expect(screen.queryByRole('link', { name: /back to shop/i })).toBeNull()
    expect(screen.queryByRole('button', { name: /sign out/i })).toBeNull()

    expect(await screen.findByText('Solo')).toBeVisible()
    expect(screen.getByRole('meter', { name: 'Recipes' })).toHaveAttribute(
      'value',
      '4',
    )
    expect(
      screen.getByRole('meter', { name: 'Receipts this month' }),
    ).toHaveAttribute('value', '25')
    expect(
      within(
        screen.getByRole('list', { name: 'Capacity limits' }),
      ).getAllByText('At limit'),
    ).toHaveLength(1)
    expect(screen.getByText(/resets/i)).toBeVisible()
    expect(
      screen.getByRole('link', { name: 'Paddle refund policy' }),
    ).toHaveAttribute('href', 'https://www.paddle.com/legal/refund-policy')
    expect(
      screen.getByRole('list', { name: 'Tax treatment' }),
    ).toHaveTextContent('final total before payment')
  })

  it('redirects to /settings when there is no active shop', async () => {
    authState.hasMembership = false
    authState.activeShopId = null

    renderPlanBilling()

    expect(
      await screen.findByRole('heading', { name: 'Settings hub' }),
    ).toBeVisible()
  })

  it('shows non-owner notice and hides billing actions when user cannot manage billing', async () => {
    authState.role = 'member'
    server.use(
      http.get(apiPath('/billing/usage'), () =>
        HttpResponse.json({
          plan: 'free',
          canManageBilling: false,
          recipes: { used: 5, reserved: 0, limit: 5 },
          receipts: {
            used: 2,
            reserved: 0,
            limit: 10,
            resetsAt: '2027-01-01T05:00:00.000Z',
          },
        }),
      ),
    )

    renderPlanBilling()

    expect(await screen.findByText('Free')).toBeVisible()
    expect(
      screen.getByText(/ask the shop owner about plan changes/i),
    ).toBeVisible()
    expect(
      screen.queryByRole('button', { name: 'Open Paddle billing portal' }),
    ).toBeNull()
    expect(
      screen.queryByRole('link', { name: 'Paddle refund policy' }),
    ).toBeNull()
    expect(screen.queryByRole('button', { name: /sign out/i })).toBeNull()
  })

  it('supports Team upgrade preview and confirmation without switching usage until active', async () => {
    let state = 'idle'
    const preview = vi.fn(() =>
      HttpResponse.json({
        id: 'quote-a',
        dueNow: 6315,
        nextTotal: 9253,
        recurringTotal: 9253,
        currency: 'USD',
        renewsAt: '2027-01-01T00:00:00Z',
        expiresAt: '2027-01-01T00:00:00Z',
      }),
    )
    const confirm = vi.fn(async ({ request }: { request: Request }) => {
      expect(await request.json()).toEqual({ id: 'quote-a' })
      expect(request.headers.get('x-shop-id')).toBe('shop-1')
      state = 'confirming'
      return HttpResponse.json({ status: state })
    })

    server.use(
      http.get(apiPath('/billing/usage'), () =>
        HttpResponse.json({
          plan: state === 'done' ? 'team' : 'solo',
          canManageBilling: true,
          recipes: { used: 3, reserved: 0, limit: state === 'done' ? 200 : 10 },
          receipts: {
            used: 4,
            reserved: 0,
            limit: state === 'done' ? 100 : 25,
            resetsAt: '2027-01-01T00:00:00Z',
          },
          upgrade:
            state === 'done'
              ? undefined
              : { available: state === 'idle', status: state },
          portal: { cancellationAt: null, paymentReviewAt: null },
        }),
      ),
      http.post(apiPath('/billing/upgrade/preview'), preview),
      http.post(apiPath('/billing/upgrade'), confirm),
    )

    const user = userEvent.setup()
    renderPlanBilling()

    await user.click(
      await screen.findByRole('button', { name: 'Preview Team upgrade' }),
    )
    const dialog = await screen.findByRole('dialog', {
      name: 'Upgrade to Team?',
    })
    expect(within(dialog).getByText('$63.15')).toBeVisible()
    expect(within(dialog).getByText('$92.53')).toBeVisible()
    await user.click(
      within(dialog).getByRole('button', { name: 'Confirm upgrade' }),
    )
    expect(
      await screen.findByText(/verifying your upgrade payment/i),
    ).toBeVisible()

    state = 'done'
    await user.click(screen.getByRole('button', { name: 'Refresh usage' }))
    expect(await screen.findByText('Team')).toBeVisible()
    expect(screen.queryByRole('region', { name: 'Upgrade to Team' })).toBeNull()
    expect(
      screen.getByRole('button', { name: 'Open Paddle billing portal' }),
    ).toBeVisible()
  })

  it('opens billing portal and handles paid checkout flow', async () => {
    let plan = 'free'
    server.use(
      http.get(apiPath('/billing/usage'), () =>
        HttpResponse.json({
          plan,
          canManageBilling: true,
          recipes: { used: 0, reserved: 0, limit: 5 },
          receipts: {
            used: 0,
            reserved: 0,
            limit: 10,
            resetsAt: '2027-01-01T00:00:00Z',
          },
          checkout: {
            availablePlans: plan === 'free' ? ['solo', 'team'] : [],
            open: null,
          },
          portal:
            plan === 'solo'
              ? { cancellationAt: null, paymentReviewAt: null }
              : undefined,
        }),
      ),
      http.post(
        apiPath('/billing/portal'),
        () => new HttpResponse(null, { status: 503 }),
      ),
    )

    const start = vi
      .spyOn(checkout, 'requestCheckout')
      .mockResolvedValueOnce({
        status: 'ready',
        transactionId: 'txn_fixture',
        environment: 'sandbox',
        clientToken: 'test_fixture',
      })
      .mockResolvedValue({ status: 'pending' })
    const open = vi.fn()
    paddleSdk.initializePaddle.mockImplementation((options) => {
      open.mockImplementation(() => {
        options.eventCallback?.({
          name: CheckoutEventNames.CHECKOUT_COMPLETED,
        })
      })
      return Promise.resolve({ Checkout: { open, close: vi.fn() } })
    })

    try {
      const user = userEvent.setup()
      renderPlanBilling()

      await user.click(
        await screen.findByRole('button', { name: 'Choose Solo' }),
      )
      expect(open).toHaveBeenCalledWith({
        transactionId: 'txn_fixture',
        settings: { displayMode: 'overlay', allowLogout: false },
      })
      await waitFor(() => {
        expect(start.mock.calls[1]?.[3]).toBe(true)
      })
      expect(
        await screen.findByText(/waiting for paddle to confirm/i),
      ).toBeVisible()

      plan = 'solo'
      await user.click(screen.getByRole('button', { name: 'Refresh usage' }))
      expect(await screen.findByText('Solo')).toBeVisible()

      await user.click(
        screen.getByRole('button', { name: 'Open Paddle billing portal' }),
      )
      expect(
        await screen.findByText(
          'Could not open the Paddle billing portal. Try again.',
        ),
      ).toBeVisible()
    } finally {
      start.mockRestore()
    }
  })
})
