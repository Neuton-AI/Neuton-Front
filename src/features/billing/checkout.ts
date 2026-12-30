import type { Paddle, PaddleEventData } from '@paddle/paddle-js'
import { z } from 'zod'
import { ApiError } from '@/lib/api'
import { apiFetchJson } from '@/lib/apiResponse'
import { customerActionFailure, recordCustomerAction } from '@/lib/telemetry'
import type { PaidPlan } from './usage'

const checkoutResultSchema = z.union([
  z.looseObject({
    status: z.literal('ready'),
    transactionId: z.string(),
    environment: z.enum(['sandbox', 'live']),
    clientToken: z.string(),
  }),
  z.looseObject({
    status: z.enum(['pending', 'existing', 'closed']),
  }),
]) satisfies z.ZodType<CheckoutResult>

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

async function observeCheckoutResult<T extends CheckoutResult>(
  stage: 'prepare' | 'verify' | 'cancel',
  startedAt: number,
  request: Promise<T>,
): Promise<T> {
  const operation = 'billing.checkout'
  try {
    const result = await request
    recordCustomerAction(
      { operation, stage, outcome: result.status },
      startedAt,
    )
    return result
  } catch (error) {
    recordCustomerAction(
      { operation, stage, ...customerActionFailure(error) },
      startedAt,
    )
    throw error
  }
}

export function requestCheckout(
  scope: Scope,
  plan: PaidPlan,
  billingEmail?: string,
  verifyOnly?: boolean,
) {
  return observeCheckoutResult(
    verifyOnly ? 'verify' : 'prepare',
    performance.now(),
    apiFetchJson(
      '/billing/checkout',
      {
        ...scope,
        method: 'POST',
        body: { plan, billingEmail, verifyOnly },
      },
      checkoutResultSchema,
    ),
  )
}

export function cancelCheckout(scope: Scope, checkoutId: string) {
  return observeCheckoutResult(
    'cancel',
    performance.now(),
    apiFetchJson(
      '/billing/checkout',
      {
        ...scope,
        method: 'DELETE',
        body: { checkoutId },
      },
      z.looseObject({
        status: z.enum(['pending', 'closed']),
      }),
    ),
  )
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
