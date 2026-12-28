import { type UseQueryResult, useQuery } from '@tanstack/react-query'
import { analyticsKeys } from '@/features/analytics/keys'
import { dashboardSummarySchema } from '@/features/analytics/responseSchemas'
import type {
  DashboardPeriod,
  DashboardSummary,
} from '@/features/analytics/types'
import { apiFetchJson } from '@/lib/apiResponse'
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
      apiFetchJson(
        `/analytics/dashboard?period=${period}`,
        {
          userId,
          shopId,
          signal,
        },
        dashboardSummarySchema,
      ),
    enabled: allowed && enabled(userId, shopId),
    placeholderData: (previous, query) =>
      allowed && query?.queryKey[1] === shopId && query?.queryKey[3] === userId
        ? previous
        : undefined,
  })
}
