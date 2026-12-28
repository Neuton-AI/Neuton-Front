import { useEffect, useRef, useState } from 'react'
import { z } from 'zod'
import { ApiError } from '@/lib/api'
import { apiFetchJson } from '@/lib/apiResponse'

const quoteSchema = z.looseObject({
  id: z.string(),
  currency: z.literal('USD'),
  dueNow: z.number(),
  nextTotal: z.number(),
  recurringTotal: z.number(),
  renewsAt: z.string(),
})

type Quote = {
  id: string
  currency: 'USD'
  dueNow: number
  nextTotal: number
  recurringTotal: number
  renewsAt: string
}

export function useTeamUpgrade(
  userId: string,
  shopId: string,
  refresh: () => Promise<unknown>,
) {
  const [quote, setQuote] = useState<Quote>()
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<string>()
  const running = useRef<AbortController | null>(null)

  useEffect(() => () => running.current?.abort(), [])

  async function run(confirmId?: string) {
    if (running.current) return
    const controller = new AbortController()
    running.current = controller
    setBusy(true)
    setNotice(undefined)
    const scope = {
      userId,
      shopId,
      signal: controller.signal,
      method: 'POST' as const,
    }
    try {
      if (!confirmId) {
        setQuote(
          await apiFetchJson('/billing/upgrade/preview', scope, quoteSchema),
        )
        return
      }
      const result = await apiFetchJson(
        '/billing/upgrade',
        {
          ...scope,
          body: { id: confirmId },
        },
        z.looseObject({
          status: z.enum(['confirming', 'declined', 'failed', 'completed']),
        }),
      )
      setQuote(undefined)
      if (result.status === 'failed')
        setNotice('Paddle could not start the upgrade. Try again.')
      await refresh()
    } catch (error) {
      if (controller.signal.aborted) return
      setQuote(undefined)
      if (error instanceof ApiError && error.code === 'BILLING_UPGRADE_STALE') {
        setNotice(
          'The upgrade quote changed or expired. Get a new quote to continue.',
        )
      } else if (confirmId) {
        setNotice(
          'Could not confirm the upgrade. Check Plan & usage for the latest status.',
        )
      } else {
        setNotice('Could not get an upgrade quote. Try again.')
      }
      if (confirmId) await refresh()
    } finally {
      running.current = null
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  return {
    quote,
    busy,
    notice,
    run,
    dismiss: () => {
      if (!busy) setQuote(undefined)
    },
  }
}
