import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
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
import { syncActivity, syncDocuments } from './engine'
import { errorsFor, type SyncError } from './errors'
import { connectLiveSync, createSyncScheduler } from './liveSync'
import {
  abandonBlockedGalleryUpload,
  retryBlockedGalleryUpload,
} from './recipePhotosSync'
import * as store from './store'
import { scopeFor } from './types'

const label = (value: string) =>
  value === 'metadata-check'
    ? 'Sync'
    : value.charAt(0).toUpperCase() + value.slice(1)

type Snapshot = {
  scope: string
  errors: SyncError[]
  pending: number
  activity?: ReturnType<typeof syncActivity.get>
  processing: number
}

export function useSyncStatus() {
  const { userId, user, sessionId } = useAuth()
  const { activeShopId, scopeRevision } = useShopMemberships(user?.id)
  const client = useQueryClient()
  const [snapshot, setSnapshot] = useState<Snapshot>()
  const [online, setOnline] = useState(navigator.onLine)
  const [opened, setOpened] = useState(false)
  const [localMessage, setLocalMessage] = useState('')
  const popup = useRef<HTMLElement>(null)
  const scopeKey =
    userId && activeShopId ? scopeFor(userId, activeShopId).key : null
  useEffect(() => {
    setOpened(false)
    setLocalMessage('')
  }, [scopeKey, scopeRevision])
  useEffect(() => {
    const close = (event: PointerEvent) => {
      if (
        !(event.target instanceof Node) ||
        !popup.current?.contains(event.target)
      ) {
        setOpened(false)
      }
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpened(false)
    }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [])
  useEffect(() => {
    const clear = () => {
      setSnapshot(undefined)
      setOpened(false)
    }
    window.addEventListener('neuton-account-change', clear)
    return () => {
      window.removeEventListener('neuton-account-change', clear)
    }
  }, [client])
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
        const [writes, scans, pulls, errors, documents] = await Promise.all([
          store.writes(scope.key),
          store.scans(scope.key),
          store.pulls(scope.key),
          errorsFor(scope.key),
          store.documents(scope.key),
        ])
        if (transfer.signal.aborted || signal?.aborted) return
        setSnapshot({
          scope: scope.key,
          errors: errors.filter((row) => row.state === 'unresolved'),
          pending: writes.length + scans.length + pulls.length,
          activity: syncActivity.get(scope.key),
          processing: documents.filter(
            (row) =>
              !row.localOnly &&
              ['pending', 'processing'].includes(String(row.data.status)),
          ).length,
        })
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
        if (!transfer.signal.aborted) setLocalMessage('Storage unavailable')
      } finally {
        refreshing = false
      }
    }
    const stopped = () => transfer.signal.aborted
    const scheduler = createSyncScheduler(async () => {
      if (stopped()) return
      const startedAt = Date.now()
      setOnline(navigator.onLine)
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
        )
          throw error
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
          if (status === 403) runInBackground(refreshDeniedShopAccess())
          else runInBackground(restoreSession())
        },
      },
      sync,
    )
    const unsubscribe = store.subscribe(() => {
      runInBackground(refresh())
    })
    runInBackground(refresh())
    sync()
    const displayTimer = window.setInterval(() => {
      runInBackground(refresh())
    }, 1000)
    window.addEventListener('online', sync)
    window.addEventListener('offline', sync)
    window.addEventListener('focus', sync)
    return () => {
      transfer.abort()
      scheduler.stop()
      disconnect()
      unsubscribe()
      clearInterval(displayTimer)
      window.removeEventListener('online', sync)
      window.removeEventListener('offline', sync)
      window.removeEventListener('focus', sync)
    }
  }, [userId, activeShopId, client, sessionId, scopeRevision])
  if (!userId || !activeShopId) return null
  const current = snapshot?.scope === scopeKey ? snapshot : undefined
  const errors = current?.errors ?? []
  const succeeded =
    current?.activity?.completedAt &&
    !current.activity.running &&
    Date.now() - current.activity.completedAt < 8000
  if (!errors.length && online && !succeeded && !localMessage) return null
  const tone: 'error' | 'success' =
    errors.length || localMessage || !online ? 'error' : 'success'
  const first = errors.at(0)
  const message =
    localMessage ||
    first?.message ||
    (!online
      ? 'Connection unavailable'
      : current?.activity?.message || 'Sync succeeded')
  const title = first
    ? `${label(first.entity)} · ${label(first.operation)}`
    : current?.activity
      ? `${label(current.activity.entity)} · ${label(current.activity.operation)}`
      : 'Sync'
  const retry = (retryQuotaOperationId?: string) => {
    setLocalMessage('')
    void syncDocuments(
      scopeFor(userId, activeShopId),
      { userId, shopId: activeShopId },
      { force: !retryQuotaOperationId, retryQuotaOperationId },
    ).catch(() => undefined)
  }
  const exportPending = async () => {
    const scope = scopeFor(userId, activeShopId)
    try {
      const signal = requestScopeSignal(userId, activeShopId)
      const [documents, writes, scans, rejected, blobs] = await Promise.all([
        store.documents(scope.key),
        store.writes(scope.key),
        store.scans(scope.key),
        store.rejectedWork(scope.key),
        store.blobsForExport(scope.key),
      ])
      const blobToDataUrl = (blob: Blob) =>
        new Promise<string>((resolve, reject) => {
          const reader = new FileReader()
          reader.onload = () => {
            if (typeof reader.result === 'string') {
              resolve(reader.result)
            } else {
              reject(new Error('Reading the draft blob as a data URL failed.'))
            }
          }
          reader.onerror = reject
          reader.readAsDataURL(blob)
        })
      const binary = await Promise.all(
        blobs.map(async (row) => {
          const items = row.files ?? (row.file ? [row.file] : [])
          return {
            key: row.key,
            files: await Promise.all(items.map(blobToDataUrl)),
          }
        }),
      )
      signal?.throwIfAborted()
      const url = URL.createObjectURL(
        new Blob(
          [
            JSON.stringify({
              documents,
              writes,
              scans,
              rejected,
              blobs: binary,
            }),
          ],
          { type: 'application/json' },
        ),
      )
      const link = document.createElement('a')
      link.href = url
      link.download = 'neuton-pending-work.json'
      link.click()
      setTimeout(() => {
        URL.revokeObjectURL(url)
      }, 1000)
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return
      setLocalMessage('Export failed')
    }
  }
  const onRetryGallery = (recipeId: string) => {
    setLocalMessage('')
    runInBackground(
      retryBlockedGalleryUpload(scopeFor(userId, activeShopId), recipeId, {
        userId,
        shopId: activeShopId,
      }).then((result) => {
        if (result.status !== 'synced' && result.message) {
          setLocalMessage(result.message)
        }
      }),
    )
  }
  const onAbandonGallery = (recipeId: string) => {
    setLocalMessage('')
    void abandonBlockedGalleryUpload(scopeFor(userId, activeShopId), recipeId, {
      userId,
      shopId: activeShopId,
    }).catch(() => undefined)
  }
  return {
    rootRef: popup,
    tone,
    title,
    message,
    errors,
    pending: current?.pending ?? 0,
    processing: current?.processing ?? 0,
    online,
    opened,
    setOpened,
    retry,
    exportPending,
    onSignIn: () => {
      runInBackground(restoreSession())
    },
    onRetryGallery,
    onAbandonGallery,
  }
}
