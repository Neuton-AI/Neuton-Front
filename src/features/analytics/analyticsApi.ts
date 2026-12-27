import { type UseQueryResult, useQuery } from '@tanstack/react-query'
import { analyticsKeys } from '@/features/analytics/keys'
import type {
  DashboardPeriod,
  DashboardSummary,
  LowStockResponse,
  RecentOrdersResponse,
} from '@/features/analytics/types'
import { apiFetch } from '@/lib/api'
import type { ShopId, UserId } from '@/lib/queryTypes'
import { enabled } from '@/lib/queryTypes'

export function useDashboardSummary(
  userId: UserId,
  shopId: ShopId,
  period: DashboardPeriod,
  allowed: boolean,
): UseQueryResult<DashboardSummary> {
  return useQuery({
    queryKey: [...analyticsKeys.dashboard(shopId, period), userId],
    queryFn: ({ signal }) =>
      apiFetch<DashboardSummary>(`/analytics/dashboard?period=${period}`, {
        userId,
        shopId,
        signal,
      }),
    enabled: allowed && enabled(userId, shopId),
    placeholderData: (previous, query) =>
      allowed && query?.queryKey[1] === shopId && query?.queryKey[3] === userId
        ? previous
        : undefined,
  })
}

export function useDashboardLowStock(
  userId: UserId,
  shopId: ShopId,
  allowed: boolean,
) {
  return useQuery({
    queryKey: analyticsKeys.lowStock(shopId, userId),
    queryFn: ({ signal }) =>
      apiFetch<LowStockResponse>('/analytics/low-stock', {
        userId,
        shopId,
        signal,
      }),
    enabled: allowed && enabled(userId, shopId),
  })
}

export function useDashboardRecentOrders(
  userId: UserId,
  shopId: ShopId,
  allowed: boolean,
) {
  return useQuery({
    queryKey: analyticsKeys.recentOrders(shopId, userId),
    queryFn: ({ signal }) =>
      apiFetch<RecentOrdersResponse>('/analytics/recent-orders', {
        userId,
        shopId,
        signal,
      }),
    enabled: allowed && enabled(userId, shopId),
  })
}
