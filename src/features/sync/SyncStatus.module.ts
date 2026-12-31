import { useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import {
  restoreSession,
  useAuth,
  useShopMemberships,
} from '@/features/auth/auth'
import {
  ApiError,
  refreshDeniedShopAccess,
  requestScopeSignal,
} from '@/lib/api'
import { runInBackground } from '@/lib/runInBackground'
import { syncDocuments } from './engine'
import { errorsFor } from './errors'
import { connectLiveSync, createSyncScheduler } from './liveSync'
import * as store from './store'
import { scopeFor } from './types'

export function useSyncStatus(): void {
  const { userId, user, sessionId } = useAuth()
  const { activeShopId, scopeRevision } = useShopMemberships(user?.id)
  const client = useQueryClient()

  useEffect(() => {
    if (!userId || !activeShopId) return
    const scope = scopeFor(userId, activeShopId)
    const transfer = new AbortController()
    const signal = requestScopeSignal(userId, activeShopId, transfer.signal)
    let refreshing = false
    let documentVersion: string | undefined

    const refresh = async () => {
      if (refreshing) return
      refreshing = true
      try {
        const documents = await store.documents(scope.key)
        if (transfer.signal.aborted || signal?.aborted) return
        const nextVersion = documents
          .map((row) => `${row.key}:${row.updatedAt}:${row.syncStatus}`)
          .join('|')
        if (documentVersion !== undefined && nextVersion !== documentVersion) {
          runInBackground(
            client.invalidateQueries({
              predicate: (query) =>
                [
                  'receipt',
                  'receipts',
                  'recipe',
                  'recipes',
                  'order',
                  'orders',
                ].includes(String(query.queryKey[0])),
              refetchType: 'active',
            }),
          )
        }
        documentVersion = nextVersion
      } catch {
        void 0
      } finally {
        refreshing = false
      }
    }

    const stopped = () => transfer.signal.aborted
    const scheduler = createSyncScheduler(async () => {
      if (stopped()) return
      const startedAt = Date.now()
      try {
        await syncDocuments(
          scope,
          { userId, shopId: activeShopId, signal },
          { sessionId, queueIfRunning: true },
        )
      } catch (error) {
        if (
          error instanceof ApiError &&
          (error.status === 401 || error.status === 403)
        ) {
          throw error
        }
      }
      if (stopped()) return
      await refresh()
      if (!navigator.onLine || signal?.aborted) return
      let retryAt: number | undefined
      for (const row of await errorsFor(scope.key)) {
        if (
          row.state === 'unresolved' &&
          row.retryable &&
          row.nextRetryAt !== null &&
          row.nextRetryAt > startedAt
        ) {
          retryAt = Math.min(retryAt ?? Infinity, row.nextRetryAt)
        }
      }
      return retryAt
    })

    const sync = () => {
      scheduler.request()
    }
    const disconnect = connectLiveSync(
      {
        shopId: activeShopId,
        sessionId,
        signal,
        onInvalid: (status) => {
          if (status === 403) {
            runInBackground(refreshDeniedShopAccess())
          } else {
            runInBackground(restoreSession())
          }
        },
      },
      sync,
    )
    const unsubscribe = store.subscribe(() => {
      runInBackground(refresh())
    })
    runInBackground(refresh())
    sync()
    window.addEventListener('online', sync)
    window.addEventListener('offline', sync)
    window.addEventListener('focus', sync)
    return () => {
      transfer.abort()
      scheduler.stop()
      disconnect()
      unsubscribe()
      window.removeEventListener('online', sync)
      window.removeEventListener('offline', sync)
      window.removeEventListener('focus', sync)
    }
  }, [userId, activeShopId, client, sessionId, scopeRevision])
}
