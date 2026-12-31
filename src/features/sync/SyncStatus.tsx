import type React from 'react'
import { SyncConflicts } from './SyncConflicts'
import { useSyncStatus } from './SyncStatus.module'

export const SyncStatus: React.FC = () => {
  useSyncStatus()
  return <SyncConflicts />
}
