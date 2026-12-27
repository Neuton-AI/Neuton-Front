import type { Paddle, PaddleEventData } from '@paddle/paddle-js'
import { ApiError, apiFetch } from '@/lib/api'
import type { PaidPlan } from './usage'

type ReadyCheckout = {
  status: 'ready'
  transactionId: string
  environment: 'sandbox' | 'live'
  clientToken: string
}
type CheckoutResult =
  ReadyCheckout | { status: 'pending' | 'existing' | 'closed' }
type Scope = { userId: string; shopId: string; signal: AbortSignal }

export function checkoutErrorMessage(error: unknown) {
  return error instanceof ApiError
    ? error.message
    : 'Checkout is unavailable. Try again.'
}

export function requestCheckout(
  scope: Scope,
  plan: PaidPlan,
  billingEmail?: string,
  verifyOnly?: boolean,
) {
  return apiFetch<CheckoutResult>('/billing/checkout', {
    ...scope,
    method: 'POST',
    body: { plan, billingEmail, verifyOnly },
  })
}

export function cancelCheckout(scope: Scope, checkoutId: string) {
  return apiFetch<{ status: 'pending' | 'closed' }>('/billing/checkout', {
    ...scope,
    method: 'DELETE',
    body: { checkoutId },
  })
}

export async function loadCheckout(
  checkout: ReadyCheckout,
  listener: (event: PaddleEventData) => void,
): Promise<Paddle> {
  const { initializePaddle } = await import('@paddle/paddle-js')
  const paddle = await initializePaddle({
    environment: checkout.environment === 'sandbox' ? 'sandbox' : 'production',
    token: checkout.clientToken,
    eventCallback: (event) => {
      const transactionId = event.data?.transaction_id
      if (!transactionId || transactionId === checkout.transactionId)
        listener(event)
    },
  })
  if (!paddle) throw new Error('Checkout could not load')
  return paddle
}
