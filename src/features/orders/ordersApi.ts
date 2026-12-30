import {
  type QueryClient,
  type UseMutationResult,
  type UseQueryResult,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { z } from 'zod'
import { analyticsKeys } from '@/features/analytics/keys'
import { ordersKeys } from '@/features/orders/keys'
import {
  cancelOrderResultSchema,
  createOrderResultSchema,
  orderDetailSchema,
  orderEditSnapshotSchema,
  orderSchema,
} from '@/features/orders/responseSchemas'
import type {
  CancelOrderBody,
  CancelOrderResult,
  CreateOrderResult,
  Order,
  OrderDetail,
  OrderEditSnapshot,
  RecordPaymentBody,
  ReviewedCreateOrderBody,
  StatusFilter,
  UpdateOrderBody,
} from '@/features/orders/types'
import { documentFetchDecoded } from '@/features/sync/documentResponse'
import { syncDocuments } from '@/features/sync/engine'
import {
  changed,
  projectStoredOrder,
  readDocument,
  readPendingWrites,
  transaction,
} from '@/features/sync/store'
import { documentKey, scopeFor } from '@/features/sync/types'
import { ApiError, requestScopeSignal } from '@/lib/api'
import { apiFetchJson } from '@/lib/apiResponse'
import type { ShopId, UserId } from '@/lib/queryTypes'
import { enabled } from '@/lib/queryTypes'
import { runInBackground } from '@/lib/runInBackground'
import {
  type BrowserMutationEventInput,
  recordMutationOutcome,
} from '@/lib/telemetry'

export function useOrders(
  userId: UserId,
  shopId: ShopId,
  statusFilter: StatusFilter,
): UseQueryResult<{ orders: Order[]; total: number }> {
  return useQuery({
    queryKey: ordersKeys.orders(shopId, statusFilter),
    queryFn: ({ signal }) =>
      documentFetchDecoded(
        statusFilter === 'all'
          ? '/orders?limit=100'
          : `/orders?limit=100&status=${statusFilter}`,
        { userId, shopId, signal },
        z.looseObject({
          orders: z.array(orderSchema),
          total: z.number(),
        }),
      ),
    enabled: enabled(userId, shopId),
  })
}
export function useOrder(
  userId: UserId,
  shopId: ShopId,
  id: string,
): UseQueryResult<{ order: OrderDetail }> {
  return useQuery({
    queryKey: ordersKeys.order(shopId, id),
    queryFn: ({ signal }) =>
      documentFetchDecoded(
        `/orders/${id}`,
        {
          userId,
          shopId,
          signal,
        },
        z.looseObject({
          order: orderDetailSchema,
        }),
      ),
    enabled: enabled(userId, shopId) && Boolean(id),
  })
}

export function useCreateOrder(
  userId: UserId,
  shopId: ShopId,
): UseMutationResult<CreateOrderResult, Error, ReviewedCreateOrderBody> {
  const queryClient = useQueryClient()
  return useMutation({
    retry: false,
    networkMode: 'always',
    mutationFn: async (body: ReviewedCreateOrderBody) => {
      const mutationId = crypto.randomUUID()
      const startedAt = performance.now()
      try {
        const result = await documentFetchDecoded(
          '/orders',
          {
            method: 'POST',
            userId,
            shopId,
            body,
          },
          createOrderResultSchema,
        )
        recordMutationOutcome({
          operation: 'order.create',
          stage: 'confirmed',
          outcome: 'succeeded',
          mutationId,
          orderId: result.order.id,
          durationMs: performance.now() - startedAt,
        })
        return result
      } catch (error) {
        const isRejected =
          error instanceof ApiError && error.status >= 400 && error.status < 500
        recordMutationOutcome({
          operation: 'order.create',
          stage: isRejected ? 'rejected' : 'failed',
          outcome: isRejected ? 'rejected' : 'failed',
          mutationId,
          diagnosticId:
            error instanceof ApiError ? error.diagnosticId : undefined,
          httpStatus: error instanceof ApiError ? error.status : undefined,
          durationMs: performance.now() - startedAt,
        })
        throw error
      }
    },
    onSuccess: () => {
      runInBackground(
        queryClient.invalidateQueries({ queryKey: ordersKeys.ordersRoot }),
      )
      runInBackground(
        queryClient.invalidateQueries({
          queryKey: analyticsKeys.dashboardRoot,
        }),
      )
    },
  })
}

export function useOrderForEdit(
  userId: UserId,
  shopId: ShopId,
  id: string,
  canEdit: boolean,
) {
  return useQuery({
    queryKey: ['order-for-edit', userId, shopId, id],
    queryFn: ({ signal }) =>
      apiFetchJson(
        `/orders/${id}`,
        {
          userId,
          shopId,
          signal,
          syncSnapshot: true,
        },
        orderEditSnapshotSchema,
      ),
    enabled: canEdit && enabled(userId, shopId) && Boolean(id),
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    networkMode: 'always',
    retry: false,
    refetchOnMount: 'always',
  })
}

export function useUpdateOrder(userId: UserId, shopId: ShopId) {
  return useOrderSnapshotMutation(userId, shopId, '', orderEditSnapshotSchema)
}

export function useUndoOrderDelivery(userId: UserId, shopId: ShopId) {
  return useOrderSnapshotMutation(
    userId,
    shopId,
    '/undo-delivery',
    orderEditSnapshotSchema,
  )
}

export function useRecordOrderPayment(userId: UserId, shopId: ShopId) {
  return useOrderSnapshotMutation(
    userId,
    shopId,
    '/payments',
    orderEditSnapshotSchema,
  )
}

export function useRecordOrderRefund(userId: UserId, shopId: ShopId) {
  return useOrderSnapshotMutation(
    userId,
    shopId,
    '/refund',
    orderEditSnapshotSchema,
  )
}

export function useCancelOrder(userId: UserId, shopId: ShopId) {
  return useOrderSnapshotMutation(
    userId,
    shopId,
    '/cancel',
    cancelOrderResultSchema,
  )
}

async function cacheOrderVersion(
  queryClient: QueryClient,
  userId: UserId,
  shopId: ShopId,
  id: string,
  version: number,
  order: OrderDetail | null,
  signal?: AbortSignal,
) {
  const scope = scopeFor(userId, shopId)
  const key = documentKey(scope, 'order', id)
  const queryKey = ordersKeys.order(shopId, id)
  const data = order ?? { id }
  const updateQuery = () => {
    if (order) queryClient.setQueryData(queryKey, { order })
    else queryClient.removeQueries({ queryKey, exact: true })
  }
  try {
    const accepted = await transaction(['documents', 'writes'], async (tx) => {
      const docs = tx.objectStore('documents')
      const current = await readDocument(docs, key)
      signal?.throwIfAborted()
      if (
        order &&
        current &&
        (current.deleted ||
          current.syncStatus === 'pending-push' ||
          current.updatedAt > version)
      ) {
        return false
      }
      if (!order) {
        const writes = tx.objectStore('writes')
        const pending = await readPendingWrites(writes, scope.key)
        signal?.throwIfAborted()
        for (const write of pending) {
          if (write.documentKey === key) writes.delete(write.key)
        }
      }
      docs.put(
        projectStoredOrder({
          key,
          scope: scope.key,
          kind: 'order',
          id,
          deleted: !order,
          updatedAt: version,
          serverVersion: version,
          serverData: data,
          data,
          syncStatus: 'synced',
          lastSyncedAt: Date.now(),
        }),
      )
      return true
    })
    signal?.throwIfAborted()
    if (accepted) {
      updateQuery()
      changed()
    }
  } catch {
    if (!signal?.aborted) {
      updateQuery()
      void syncDocuments(
        scope,
        { userId, shopId },
        { force: true, queueIfRunning: true },
      ).catch(() => undefined)
    }
  }
}

export function useCacheOrderSnapshot(userId: UserId, shopId: ShopId) {
  const client = useQueryClient()
  return (snapshot: OrderEditSnapshot) =>
    cacheOrderVersion(
      client,
      userId,
      shopId,
      snapshot.order.id,
      snapshot.syncVersion,
      snapshot.order,
      requestScopeSignal(userId, shopId),
    )
}

type OrderActionBodies = {
  '': UpdateOrderBody
  '/undo-delivery': { confirmedMarkedByMistake: true }
  '/payments': RecordPaymentBody
  '/refund': { occurredAt: string }
  '/cancel': CancelOrderBody
}
type OrderAction = keyof OrderActionBodies
const orderActionOperations: Record<
  OrderAction,
  BrowserMutationEventInput['operation']
> = {
  '': 'order.update',
  '/undo-delivery': 'order.undo_delivery',
  '/payments': 'order.payment',
  '/refund': 'order.refund',
  '/cancel': 'order.cancel',
}
function useOrderSnapshotMutation<
  Action extends OrderAction,
  Result extends OrderEditSnapshot | CancelOrderResult,
>(userId: UserId, shopId: ShopId, action: Action, schema: z.ZodType<Result>) {
  const queryClient = useQueryClient()
  const operation = orderActionOperations[action]
  return useMutation({
    retry: false,
    networkMode: 'always',
    mutationFn: async ({
      id,
      baseVersion,
      body,
      mutationId,
      version,
    }: {
      id: string
      baseVersion: number
      body: OrderActionBodies[Action]
      mutationId: string
      version: number
    }) => {
      const signal = requestScopeSignal(userId, shopId)
      const startedAt = performance.now()
      let snapshot: Result
      try {
        snapshot = await apiFetchJson(
          `/orders/${id}${action}`,
          {
            method: action === '' ? 'PATCH' : 'POST',
            userId,
            shopId,
            signal,
            body,
            sync: { id: mutationId, updatedAt: version, baseVersion },
          },
          schema,
        )
      } catch (error) {
        const isRejected =
          error instanceof ApiError && error.status >= 400 && error.status < 500
        recordMutationOutcome({
          operation,
          stage: isRejected ? 'rejected' : 'failed',
          outcome: isRejected ? 'rejected' : 'failed',
          mutationId,
          orderId: id,
          diagnosticId:
            error instanceof ApiError ? error.diagnosticId : undefined,
          httpStatus: error instanceof ApiError ? error.status : undefined,
          durationMs: performance.now() - startedAt,
        })
        throw error
      }
      recordMutationOutcome({
        operation,
        stage: 'confirmed',
        outcome: 'succeeded',
        mutationId,
        orderId: id,
        durationMs: performance.now() - startedAt,
      })
      if ('order' in snapshot)
        await cacheOrderVersion(
          queryClient,
          userId,
          shopId,
          id,
          snapshot.syncVersion,
          snapshot.order,
          signal,
        )
      else
        await cacheOrderVersion(
          queryClient,
          userId,
          shopId,
          id,
          version,
          null,
          signal,
        )
      return snapshot
    },
    onSuccess: () => {
      runInBackground(
        queryClient.invalidateQueries({ queryKey: ordersKeys.ordersRoot }),
      )
      runInBackground(
        queryClient.invalidateQueries({
          queryKey: analyticsKeys.dashboardRoot,
        }),
      )
    },
  })
}

export function useMarkOrderDelivered(
  userId: UserId,
  shopId: ShopId,
): UseMutationResult<{ order: Pick<Order, 'status'> }, Error, { id: string }> {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id }) =>
      documentFetchDecoded(
        `/orders/${id}/verify`,
        {
          method: 'POST',
          userId,
          shopId,
        },
        z.looseObject({
          order: orderSchema.pick({ status: true }),
        }),
      ),
    onSuccess: (data, { id }) => {
      const key = ordersKeys.order(shopId, id)
      queryClient.setQueryData<{ order: OrderDetail }>(key, (old) =>
        old ? { order: { ...old.order, status: data.order.status } } : old,
      )
      runInBackground(queryClient.invalidateQueries({ queryKey: key }))
      runInBackground(
        queryClient.invalidateQueries({ queryKey: ordersKeys.ordersRoot }),
      )
    },
  })
}
