import type * as paddleModule from '@paddle/paddle-js'
import { CheckoutEventNames, type PaddleSetupOptions } from '@paddle/paddle-js'
import { act, renderHook, waitFor } from '@testing-library/react'
import { HttpResponse, http } from 'msw'
import { expect, it, vi } from 'vitest'
import * as telemetry from '@/lib/telemetry'
import { usePaidCheckout } from '@/pages/SettingsPage/components/PaidCheckout.module'
import { apiPath } from '@/test/mocks/handlers/context'
import { server } from '@/test/mocks/server'

const paddleSdk = vi.hoisted(() => ({
  initializePaddle: vi.fn<(options: PaddleSetupOptions) => Promise<unknown>>(),
}))
vi.mock('@paddle/paddle-js', async (original) => ({
  ...(await original<typeof paddleModule>()),
  initializePaddle: paddleSdk.initializePaddle,
}))

const checkoutUrl = apiPath('/billing/checkout')
const ready = {
  status: 'ready',
  transactionId: 'txn_fixture',
  clientToken: 'client_token_fixture',
  environment: 'sandbox',
}

function setupCheckout() {
  const actions = vi.spyOn(telemetry, 'recordCustomerAction')
  const open = vi.fn()
  paddleSdk.initializePaddle.mockResolvedValue({
    Checkout: { open, close: vi.fn() },
  })
  const checkout = renderHook(() =>
    usePaidCheckout({
      userId: 'user_fixture',
      shopId: 'shop_fixture',
      email: 'billing@example.test',
      options: { availablePlans: ['solo'], open: null },
      refresh: () => Promise.resolve(),
    }),
  )
  return { ...checkout, actions, open }
}

function emitCheckoutEvent(name: CheckoutEventNames) {
  const callback = paddleSdk.initializePaddle.mock.calls[0]?.[0].eventCallback
  if (!callback) throw new Error('Expected a Paddle overlay listener')
  act(() => {
    callback({ name })
  })
}

it('reports overlay dismissal and explicit cancellation as separate customer outcomes', async () => {
  const requests: unknown[] = []
  server.use(
    http.post(checkoutUrl, async ({ request }) => {
      requests.push(await request.json())
      return HttpResponse.json(ready)
    }),
    http.delete(checkoutUrl, async ({ request }) => {
      requests.push(await request.json())
      return HttpResponse.json({ status: 'closed' })
    }),
  )
  const { actions, open, result } = setupCheckout()

  await act(() => result.current.run('solo'))
  expect(open).toHaveBeenCalledOnce()
  emitCheckoutEvent(CheckoutEventNames.CHECKOUT_CLOSED)
  expect(result.current.busy).toBe(false)
  expect(result.current.error).toBeUndefined()
  await act(() => result.current.run('solo', 'checkout_fixture'))
  expect(requests).toEqual([
    { plan: 'solo', billingEmail: 'billing@example.test' },
    { checkoutId: 'checkout_fixture' },
  ])
  expect(actions.mock.calls.map(([action]) => action)).toEqual([
    { operation: 'billing.checkout', stage: 'prepare', outcome: 'ready' },
    { operation: 'billing.checkout', stage: 'launch', outcome: 'launched' },
    { operation: 'billing.checkout', stage: 'overlay', outcome: 'dismissed' },
    { operation: 'billing.checkout', stage: 'cancel', outcome: 'closed' },
  ])
})

it('records the verify-only API result after Paddle reports completion', async () => {
  const requests: unknown[] = []
  server.use(
    http.post(checkoutUrl, async ({ request }) => {
      requests.push(await request.json())
      return HttpResponse.json(
        requests.length === 1 ? ready : { status: 'pending' },
      )
    }),
  )
  const { actions, result } = setupCheckout()

  await act(() => result.current.run('solo'))
  emitCheckoutEvent(CheckoutEventNames.CHECKOUT_COMPLETED)
  emitCheckoutEvent(CheckoutEventNames.CHECKOUT_CLOSED)
  await waitFor(() => {
    expect(actions).toHaveBeenCalledTimes(4)
  })
  expect(actions.mock.calls.map(([action]) => action)).toEqual([
    { operation: 'billing.checkout', stage: 'prepare', outcome: 'ready' },
    { operation: 'billing.checkout', stage: 'launch', outcome: 'launched' },
    { operation: 'billing.checkout', stage: 'overlay', outcome: 'completed' },
    { operation: 'billing.checkout', stage: 'verify', outcome: 'pending' },
  ])
  expect(requests[1]).toEqual({ plan: 'solo', verifyOnly: true })
})
