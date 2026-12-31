import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { authState, resetAuth } from '@/test/auth'
import type * as liveSyncModule from './liveSync'

const syncMocks = vi.hoisted(() => ({
  syncDocuments: vi.fn(() => Promise.resolve()),
  connectLiveSync: vi.fn(),
  disconnectLiveSync: vi.fn(),
  storeDocuments: vi.fn(),
  storeSubscribe: vi.fn(),
  unsubscribeStore: vi.fn(),
  errorsFor: vi.fn(() => Promise.resolve([])),
}))

vi.mock('@/features/auth/auth', async () => ({
  ...(await import('@/test/auth')).authMock,
  restoreSession: vi.fn(() => Promise.resolve(undefined)),
}))

vi.mock('./engine', () => ({
  syncDocuments: syncMocks.syncDocuments,
}))

vi.mock('./errors', () => ({
  errorsFor: syncMocks.errorsFor,
}))

vi.mock('./liveSync', async () => {
  const actual = await vi.importActual<typeof liveSyncModule>('./liveSync')
  return {
    ...actual,
    connectLiveSync: syncMocks.connectLiveSync,
  }
})

vi.mock('./store', () => ({
  documents: syncMocks.storeDocuments,
  subscribe: syncMocks.storeSubscribe,
}))

vi.mock('./SyncConflicts', () => ({
  SyncConflicts: () => <div data-testid="sync-conflicts" />,
}))

import { SyncStatus } from './SyncStatus'

describe('SyncStatus', () => {
  beforeEach(() => {
    resetAuth()
    vi.clearAllMocks()
    syncMocks.connectLiveSync.mockReturnValue(syncMocks.disconnectLiveSync)
    syncMocks.storeSubscribe.mockReturnValue(syncMocks.unsubscribeStore)
    syncMocks.storeDocuments.mockResolvedValue([])
  })

  it('mounts SyncConflicts without rendering any sync popup and runs background sync orchestration', async () => {
    const queryClient = new QueryClient()
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries')
    let onStoreChange: (() => void) | undefined
    syncMocks.storeSubscribe.mockImplementation((listener: () => void) => {
      onStoreChange = listener
      return syncMocks.unsubscribeStore
    })
    syncMocks.storeDocuments
      .mockResolvedValueOnce([
        { key: 'recipe:1', updatedAt: 1, syncStatus: 'synced' },
      ])
      .mockResolvedValueOnce([
        { key: 'recipe:1', updatedAt: 2, syncStatus: 'synced' },
      ])

    const { container, getByTestId, unmount } = render(
      <QueryClientProvider client={queryClient}>
        <SyncStatus />
      </QueryClientProvider>,
    )

    expect(getByTestId('sync-conflicts')).toBeInTheDocument()
    expect(container.querySelector('.sync-popup')).toBeNull()

    await waitFor(() => {
      expect(syncMocks.syncDocuments).toHaveBeenCalledTimes(1)
    })
    expect(syncMocks.connectLiveSync).toHaveBeenCalledTimes(1)
    expect(syncMocks.storeSubscribe).toHaveBeenCalledTimes(1)

    onStoreChange?.()
    await waitFor(() => {
      expect(invalidateSpy).toHaveBeenCalledTimes(1)
    })

    unmount()
    expect(syncMocks.disconnectLiveSync).toHaveBeenCalledTimes(1)
    expect(syncMocks.unsubscribeStore).toHaveBeenCalledTimes(1)
  })

  it('does not start sync when there is no active shop', () => {
    authState.activeShopId = null
    const queryClient = new QueryClient()

    const { container, getByTestId } = render(
      <QueryClientProvider client={queryClient}>
        <SyncStatus />
      </QueryClientProvider>,
    )

    expect(getByTestId('sync-conflicts')).toBeInTheDocument()
    expect(container.querySelector('.sync-popup')).toBeNull()
    expect(syncMocks.syncDocuments).not.toHaveBeenCalled()
    expect(syncMocks.connectLiveSync).not.toHaveBeenCalled()
  })
})
