import { type UseQueryResult, useQuery } from '@tanstack/react-query'
import { z } from 'zod'
import { inventoryKeys } from '@/features/inventory/keys'
import { inventoryItemSchema } from '@/features/inventory/responseSchemas'
import type { InventoryItem } from '@/features/inventory/types'
import { apiFetchJson } from '@/lib/apiResponse'
import type { ShopId, UserId } from '@/lib/queryTypes'
import { enabled } from '@/lib/queryTypes'

export function useInventory(
  userId: UserId,
  shopId: ShopId,
  active = true,
): UseQueryResult<{ items: InventoryItem[] }> {
  return useQuery({
    queryKey: inventoryKeys.inventory(shopId),
    queryFn: ({ signal }) =>
      apiFetchJson(
        '/inventory',
        {
          userId,
          shopId,
          signal,
        },
        z.looseObject({
          items: z.array(inventoryItemSchema),
        }),
      ),
    enabled: enabled(userId, shopId) && active,
  })
}
