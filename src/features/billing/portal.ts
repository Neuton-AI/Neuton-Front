import { useEffect, useRef, useState } from 'react'
import { z } from 'zod'
import { requestScopeSignal } from '@/lib/api'
import { apiFetchJson } from '@/lib/apiResponse'

type Destination = 'overview' | 'payment'

export function useBillingPortal(userId: string, shopId: string) {
  const [pending, setPending] = useState<Destination>()
  const [failed, setFailed] = useState(false)
  const request = useRef<AbortController | null>(null)

  useEffect(() => () => request.current?.abort(), [])

  async function open(destination: Destination) {
    if (request.current) return
    const controller = new AbortController()
    request.current = controller
    setPending(destination)
    setFailed(false)
    try {
      const signal = requestScopeSignal(userId, shopId, controller.signal)
      const { url } = await apiFetchJson(
        '/billing/portal',
        {
          method: 'POST',
          body: { destination },
          userId,
          shopId,
          signal,
        },
        z.looseObject({
          url: z.string(),
        }),
      )
      signal?.throwIfAborted()
      window.location.assign(url)
    } catch {
      if (!controller.signal.aborted) setFailed(true)
    } finally {
      request.current = null
      if (!controller.signal.aborted) setPending(undefined)
    }
  }

  return { open, pending, failed }
}
