import { useState } from 'react'
import { useParams } from 'react-router-dom'
import { useSheetClose } from '@/components/Sheet/Sheet.module'
import {
  useAuth,
  useCurrentShop,
  useShopMemberships,
} from '@/features/auth/auth'
import { useReceipt, useVerifyReceipt } from '@/features/receipts/receiptsApi'
import type { VerifyReceiptBody } from '@/features/receipts/types'
import { runInBackground } from '@/lib/runInBackground'

export function useReceiptDetailPage() {
  const { id = '' } = useParams()

  const { user, userId } = useAuth()

  const { memberships, activeShopId, hasPermission } = useShopMemberships(
    user?.id,
  )

  const shop = useCurrentShop(memberships, activeShopId)

  const receiptQuery = useReceipt(userId, activeShopId, id)

  const receipt = receiptQuery.data?.receipt ?? null

  const verifyMutation = useVerifyReceipt(userId, activeShopId)

  const [verifyError, setVerifyError] = useState<string | null>(null)

  const loading = receiptQuery.isLoading && !receipt

  const error = receiptQuery.error
    ? receiptQuery.error instanceof Error
      ? receiptQuery.error.message
      : 'Could not load the receipt.'
    : null

  const currency = shop?.currency ?? 'USD'

  const close = useSheetClose('/catalog?tab=receipts')

  const isDraft = receipt?.status === 'unverified'
  const canEditDraft = isDraft && hasPermission('receipts.edit_draft')
  const canVerify = isDraft && hasPermission('receipts.verify')

  const verify = async () => {
    if (
      !userId ||
      !activeShopId ||
      !id ||
      !canVerify ||
      verifyMutation.isPending ||
      receipt.items.length === 0
    ) {
      return
    }

    setVerifyError(null)
    const body: VerifyReceiptBody = {
      items: receipt.items.map((item) => ({ id: item.id, accepted: true })),
    }
    try {
      await verifyMutation.mutateAsync({ id, body })
    } catch (cause) {
      setVerifyError(
        cause instanceof Error
          ? cause.message
          : 'Could not verify the receipt.',
      )
    }
  }

  const failureMessage =
    receipt?.status === 'failed' ? (receipt.errorMessage ?? null) : null

  const receiptCurrency = receipt?.currency ?? currency

  const handleRetry = () => {
    runInBackground(receiptQuery.refetch())
  }
  const verifyPending = verifyMutation.isPending
  return {
    userId,
    activeShopId,
    receipt,
    verifyError,
    loading,
    error,
    close,
    canEditDraft,
    canVerify,
    verify,
    failureMessage,
    receiptCurrency,
    handleRetry,
    verifyPending,
  }
}
export type ReceiptDetailPageModel = ReturnType<typeof useReceiptDetailPage>
