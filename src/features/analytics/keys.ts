import type { DashboardPeriod } from '@/features/analytics/types'
import type { ShopId, UserId } from '@/lib/queryTypes'
export const analyticsKeys = {
  dashboard: (shopId: ShopId, period: DashboardPeriod) =>
    ['dashboard', shopId, period] as const,
  dashboardRoot: ['dashboard'] as const,
  lowStock: (shopId: ShopId, userId: UserId) =>
    ['dashboard', shopId, 'low-stock', userId] as const,
  recentOrders: (shopId: ShopId, userId: UserId) =>
    ['dashboard', shopId, 'recent-orders', userId] as const,
}
