import type { ShopPermission } from '@/features/shops/types'
import type { DocumentData } from '@/features/sync/types'

export type OrderCacheAccess = { profit: boolean; payments: boolean }

const profitFields = new Set([
  'netProfit',
  'profit',
  'profitSnapshot',
  'profitCorrection',
  'appliedProfitMargin',
  'profitMargin',
  'profitMarginPercent',
  'totalCost',
  'unitCost',
])
const paymentFields = new Set(['paymentSummary', 'paymentHistory'])

let accessByScope = new Map<string, OrderCacheAccess>()

export function orderCacheAccess(
  permissions: readonly ShopPermission[] | undefined,
): OrderCacheAccess {
  const grants = Array.isArray(permissions) ? permissions : []
  return {
    profit: grants.includes('orders.view_profit'),
    payments: grants.includes('payments.view'),
  }
}

export function setOrderCacheAccess(scopes: Map<string, OrderCacheAccess>) {
  accessByScope = scopes
}

export function currentOrderCacheAccess(scope: string) {
  return accessByScope.get(scope) ?? orderCacheAccess(undefined)
}

export function projectOrderCache(
  data: DocumentData,
  access: OrderCacheAccess,
): DocumentData
export function projectOrderCache(
  data: DocumentData | undefined,
  access: OrderCacheAccess,
): DocumentData | undefined
export function projectOrderCache(
  data: DocumentData | undefined,
  access: OrderCacheAccess,
): DocumentData | undefined {
  if (!data || (access.profit && access.payments)) return data
  function strip(value: unknown): unknown {
    if (Array.isArray(value)) {
      const projected = value.map(strip)
      return projected.some((entry, index) => entry !== value[index])
        ? projected
        : value
    }
    if (!value || typeof value !== 'object') return value
    const entries: [string, unknown][] = []
    let changed = false
    for (const [field, entry] of Object.entries(value)) {
      if (
        (!access.profit && profitFields.has(field)) ||
        (!access.payments && paymentFields.has(field))
      ) {
        changed = true
        continue
      }
      const projected = strip(entry)
      if (projected !== entry) changed = true
      entries.push([field, projected])
    }
    return changed ? Object.fromEntries(entries) : value
  }
  const projected = strip(data)
  if (projected === data) return data
  if (
    !projected ||
    typeof projected !== 'object' ||
    !('id' in projected) ||
    typeof projected.id !== 'string'
  ) {
    throw new Error('Order cache projection lost its document ID')
  }
  return { ...projected, id: projected.id }
}
