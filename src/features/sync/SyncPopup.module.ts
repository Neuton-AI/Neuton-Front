import { useState } from 'react'
import { planUsagePath } from '@/features/billing/usage'
import { runInBackground } from '@/lib/runInBackground'
import type { SyncError } from './errors'

const label = (value: string) => value.charAt(0).toUpperCase() + value.slice(1)

export function useSyncPopup({
  title,
  message,
  errors,
  retry,
  exportPending,
  onSignIn,
  onRetryGallery,
  onAbandonGallery,
}: {
  title: string
  message: string
  errors: SyncError[]
  retry: (quotaOperationId?: string) => void
  exportPending: () => Promise<void>
  onSignIn: () => void
  onRetryGallery?: (recipeId: string) => void
  onAbandonGallery?: (recipeId: string) => void
}) {
  const [index, setIndex] = useState(0)
  const selected = errors.at(index % Math.max(errors.length, 1))
  const isGalleryFullConflict =
    selected?.technical.code === 'RECIPE_GALLERY_FULL' &&
    selected.entity === 'recipe' &&
    Boolean(selected.documentId)
  const canExportDeniedWork =
    selected?.category === 'permission_denied' &&
    selected.savedLocally === true &&
    selected.phase !== 'storage-put'
  const text = selected?.message ?? message
  let context = title
  if (selected) {
    let operationLabel = label(selected.operation)
    if (selected.operation === 'metadata-check') operationLabel = 'Sync'
    if (selected.operation === 'gallery') operationLabel = 'Photos'
    context = `${label(selected.entity)} · ${operationLabel}`
  }
  let recoveryPath: string | null = null
  if (isGalleryFullConflict && selected.documentId) {
    recoveryPath = `/catalog/recipes/${selected.documentId}/edit`
  } else if (selected?.recovery === 'review-usage') {
    recoveryPath = planUsagePath
  } else if (selected?.recovery === 'request-access') {
    recoveryPath = '/settings/shop'
  } else if (
    selected?.documentId &&
    ['recipe', 'receipt', 'order'].includes(selected.entity)
  ) {
    recoveryPath =
      selected.entity === 'order'
        ? `/orders/${selected.documentId}`
        : `/catalog/${selected.entity}s/${selected.documentId}`
  }

  const recover = () => {
    if (selected?.recovery === 'sign-in') {
      onSignIn()
    } else if (selected?.recovery === 'export') {
      runInBackground(exportPending())
    } else {
      retry(
        selected?.recovery === 'review-usage'
          ? selected.operationId
          : undefined,
      )
    }
  }

  let recoveryLabel = 'Retry sync'
  if (isGalleryFullConflict) {
    recoveryLabel = 'Make room'
  } else if (selected?.recovery === 'sign-in') {
    recoveryLabel = 'Sign in'
  } else if (selected?.recovery === 'export') {
    recoveryLabel = 'Export work'
  } else if (selected?.recovery === 'review-usage') {
    recoveryLabel = 'Plan & usage'
  } else if (selected?.recovery === 'request-access') {
    recoveryLabel = 'Ask owner'
  } else if (
    ['review-document', 'resolve-conflict'].includes(selected?.recovery ?? '')
  ) {
    recoveryLabel = 'Review document'
  }

  const retryGallery = () => {
    if (isGalleryFullConflict && selected.documentId && onRetryGallery) {
      onRetryGallery(selected.documentId)
    }
  }

  const abandonGallery = () => {
    if (isGalleryFullConflict && selected.documentId && onAbandonGallery) {
      onAbandonGallery(selected.documentId)
    }
  }

  return {
    index,
    setIndex,
    selected,
    text,
    context,
    recoveryPath,
    recover,
    recoveryLabel,
    canExportDeniedWork,
    isGalleryFullConflict,
    retryGallery,
    abandonGallery,
  }
}
