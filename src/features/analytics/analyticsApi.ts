import { analyticsKeys } from '@/features/analytics/keys';
import type { DashboardPeriod, DashboardSummary, LowStockResponse, RecentOrdersResponse } from '@/features/analytics/types';
import { apiFetch } from '@/lib/api';
import type { ShopId, UserId } from '@/lib/queryTypes';
import { enabled } from '@/lib/queryTypes';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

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
    // Keep the previous period on screen while the next one loads, so a tab
    // switch never flashes the chart empty.
    placeholderData: (previous, query) =>
      allowed && query?.queryKey[1] === shopId && query?.queryKey[3] === userId ? previous : undefined,
  });
}

export function useDashboardLowStock(userId: UserId, shopId: ShopId, allowed: boolean) {
  return useQuery({
    queryKey: analyticsKeys.lowStock(shopId, userId),
    queryFn: ({ signal }) => apiFetch<LowStockResponse>('/analytics/low-stock', { userId, shopId, signal }),
    enabled: allowed && enabled(userId, shopId),
  });
}

export function useDashboardRecentOrders(userId: UserId, shopId: ShopId, allowed: boolean) {
  return useQuery({
    queryKey: analyticsKeys.recentOrders(shopId, userId),
    queryFn: ({ signal }) => apiFetch<RecentOrdersResponse>('/analytics/recent-orders', { userId, shopId, signal }),
    enabled: allowed && enabled(userId, shopId),
  });
}
