import { CheckoutEventNames } from '@paddle/paddle-js'
import { useEffect, useRef, useState } from 'react'
import {
  cancelCheckout,
  checkoutErrorMessage,
  loadCheckout,
  requestCheckout,
} from '@/features/billing/checkout'
import type { CheckoutOptions, PaidPlan } from '@/features/billing/usage'
import { runInBackground } from '@/lib/runInBackground'
import { recordCustomerAction } from '@/lib/telemetry'

type CheckoutAction = { controller: AbortController; close?: () => void }

export function usePaidCheckout({
  userId,
  shopId,
  email,
  options,
  refresh,
}: {
  userId: string
  shopId: string
  email?: string
  options: CheckoutOptions
  refresh: () => Promise<unknown>
}) {
  const [billingEmail, setBillingEmail] = useState(email ?? '')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<string>()
  const [error, setError] = useState<string>()
  const [confirming, setConfirming] = useState(false)
  const actions = useRef<CheckoutAction | null>(null)
  const open = options.open
  const checking = confirming || Boolean(open?.confirmationPending)

  useEffect(
    () => () => {
      const action = actions.current
      actions.current = null
      action?.controller.abort()
      action?.close?.()
    },
    [],
  )

  async function run(plan: PaidPlan, discardId?: string) {
    if (actions.current) return
    const controller = new AbortController()
    const action: CheckoutAction = { controller }
    actions.current = action
    const scope = { userId, shopId, signal: controller.signal }
    const operation = 'billing.checkout'
    let launchStartedAt: number | undefined
    const finish = () => {
      if (actions.current !== action) return
      actions.current = null
      setBusy(false)
    }
    setBusy(true)
    setError(undefined)
    setNotice(undefined)
    try {
      if (discardId) {
        const result = await cancelCheckout(scope, discardId)
        if (result.status === 'pending')
          setNotice('Checkout is still being verified. Try again shortly.')
        else setConfirming(false)
        await refresh()
        finish()
        return
      }
      const result = await requestCheckout(
        scope,
        plan,
        open ? undefined : billingEmail.trim() || undefined,
      )
      if (result.status !== 'ready') {
        if (result.status === 'pending')
          setNotice('Checkout is being prepared. Try again shortly.')
        if (result.status === 'existing')
          setNotice('A checkout for this shop is already open.')
        await refresh()
        finish()
        return
      }
      launchStartedAt = performance.now()
      let overlayStartedAt = launchStartedAt
      let completed = false
      const paddle = await loadCheckout(result, (event) => {
        if (controller.signal.aborted || actions.current !== action) return
        if (event.name === CheckoutEventNames.CHECKOUT_COMPLETED) {
          if (completed) return
          completed = true
          recordCustomerAction(
            { operation, stage: 'overlay', outcome: 'completed' },
            overlayStartedAt,
          )
          setConfirming(true)
          void requestCheckout(scope, plan, undefined, true)
            .catch(() => {
              if (!controller.signal.aborted)
                setNotice(
                  'Use Refresh usage to check when your plan is active.',
                )
            })
            .finally(() => {
              if (!controller.signal.aborted) runInBackground(refresh())
              finish()
            })
        }
        if (
          event.name === CheckoutEventNames.CHECKOUT_CLOSED ||
          event.name === CheckoutEventNames.CHECKOUT_ERROR ||
          event.name === CheckoutEventNames.CHECKOUT_FAILED
        ) {
          const dismissed = event.name === CheckoutEventNames.CHECKOUT_CLOSED
          if (!dismissed || !completed)
            recordCustomerAction(
              {
                operation,
                stage: 'overlay',
                outcome: dismissed ? 'dismissed' : 'failed',
              },
              overlayStartedAt,
            )
          if (!dismissed) setError('Checkout could not open. Try again.')
          runInBackground(refresh())
          finish()
        }
      })
      controller.signal.throwIfAborted()
      action.close = () => {
        paddle.Checkout.close()
      }
      overlayStartedAt = performance.now()
      paddle.Checkout.open({
        transactionId: result.transactionId,
        settings: { displayMode: 'overlay', allowLogout: false },
      })
      recordCustomerAction(
        { operation, stage: 'launch', outcome: 'launched' },
        launchStartedAt,
      )
      launchStartedAt = undefined
      runInBackground(refresh())
    } catch (failure) {
      if (launchStartedAt !== undefined)
        recordCustomerAction(
          {
            operation,
            stage: 'launch',
            outcome: controller.signal.aborted ? 'canceled' : 'failed',
          },
          launchStartedAt,
        )
      if (!controller.signal.aborted) {
        setError(checkoutErrorMessage(failure))
        runInBackground(refresh())
      }
      finish()
    }
  }

  return {
    billingEmail,
    setBillingEmail,
    busy,
    notice,
    error,
    open,
    checking,
    run,
  }
}
