import {
  type UseMutationResult,
  type UseQueryResult,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { z } from 'zod'
import { analyticsKeys } from '@/features/analytics/keys'
import { inventoryKeys } from '@/features/inventory/keys'
import { receiptsKeys } from '@/features/receipts/keys'
import {
  receiptDetailSchema,
  receiptSchema,
  receiptSummarySchema,
  verifyReceiptOutcomeSchema,
} from '@/features/receipts/responseSchemas'
import type {
  ReceiptDetail,
  ReceiptSummary,
  VerifyReceiptBody,
  VerifyReceiptOutcome,
} from '@/features/receipts/types'
import { documentFetchDecoded } from '@/features/sync/documentResponse'
import type { ShopId, UserId } from '@/lib/queryTypes'
import { enabled } from '@/lib/queryTypes'
import { runInBackground } from '@/lib/runInBackground'

export function useReceipts(
  userId: UserId,
  shopId: ShopId,
  active = true,
): UseQueryResult<{ receipts: ReceiptSummary[] }> {
  return useQuery({
    queryKey: receiptsKeys.receipts(shopId),
    queryFn: ({ signal }) =>
      documentFetchDecoded(
        '/receipts?limit=50',
        {
          userId,
          shopId,
          signal,
        },
        z.looseObject({
          receipts: z.array(receiptSummarySchema),
        }),
      ),
    enabled: enabled(userId, shopId) && active,
  })
}

export function useReceipt(
  userId: UserId,
  shopId: ShopId,
  id: string,
): UseQueryResult<{ receipt: ReceiptDetail }> {
  return useQuery({
    queryKey: receiptsKeys.receipt(shopId, id),
    queryFn: ({ signal }) =>
      documentFetchDecoded(
        `/receipts/${id}`,
        {
          userId,
          shopId,
          signal,
        },
        z.looseObject({
          receipt: receiptDetailSchema,
        }),
      ),
    enabled: enabled(userId, shopId) && Boolean(id),
    networkMode: 'always',
  })
}

export function useVerifyReceipt(
  userId: UserId,
  shopId: ShopId,
): UseMutationResult<
  VerifyReceiptOutcome,
  Error,
  { id: string; body: VerifyReceiptBody }
> {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, body }) =>
      documentFetchDecoded(
        `/receipts/${id}/verify`,
        {
          method: 'POST',
          userId,
          shopId,
          body,
        },
        verifyReceiptOutcomeSchema,
      ),
    onSuccess: (data, { id }) => {
      const key = receiptsKeys.receipt(shopId, id)
      queryClient.setQueryData<{ receipt: ReceiptDetail }>(key, (old) =>
        old ? { receipt: { ...old.receipt, status: data.status } } : old,
      )
      runInBackground(queryClient.invalidateQueries({ queryKey: key }))
      runInBackground(
        queryClient.invalidateQueries({
          queryKey: receiptsKeys.receipts(shopId),
        }),
      )
      runInBackground(
        queryClient.invalidateQueries({
          queryKey: inventoryKeys.inventory(shopId),
        }),
      )
      runInBackground(
        queryClient.invalidateQueries({
          queryKey: analyticsKeys.dashboardRoot,
        }),
      )
    },
  })
}

export function useUpdateReceiptMerchant(userId: UserId, shopId: ShopId) {
  const queryClient = useQueryClient()
  return useMutation({
    networkMode: 'always',
    mutationFn: ({ id, merchantName }: { id: string; merchantName: string }) =>
      documentFetchDecoded(
        `/receipts/${id}`,
        {
          method: 'PATCH',
          userId,
          shopId,
          body: { merchantName },
        },
        z.looseObject({
          receipt: receiptSchema,
        }),
      ),
    onSuccess: (data, { id }) => {
      const key = receiptsKeys.receipt(shopId, id)
      queryClient.setQueryData<{ receipt: ReceiptDetail }>(key, (old) =>
        old ? { receipt: { ...old.receipt, ...data.receipt } } : old,
      )
      runInBackground(queryClient.invalidateQueries({ queryKey: key }))
      runInBackground(
        queryClient.invalidateQueries({
          queryKey: receiptsKeys.receipts(shopId),
        }),
      )
    },
  })
}
