import {
  type UseMutationResult,
  type UseQueryResult,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { z } from 'zod'
import { restoreSession } from '@/features/auth/auth'
import { shopsKeys } from '@/features/shops/keys'
import { shopSchema } from '@/features/shops/responseSchemas'
import type { Shop } from '@/features/shops/types'
import { apiFetchJson } from '@/lib/apiResponse'
import type { ShopId, UserId } from '@/lib/queryTypes'
import { enabled } from '@/lib/queryTypes'
import { runInBackground } from '@/lib/runInBackground'

export function useShopSettings(
  userId: UserId,
  shopId: ShopId,
): UseQueryResult<{ shop: Shop }> {
  return useQuery({
    queryKey: shopsKeys.shop(userId, shopId),
    queryFn: ({ signal }) =>
      apiFetchJson(
        '/shop',
        { userId, shopId, signal },
        z.looseObject({
          shop: shopSchema,
        }),
      ),
    enabled: enabled(userId, shopId),
  })
}

export type UpdateShopBody = {
  storeAddress: string | null
  targetProfitMargin: number
  hourlyLaborCost: number
  deliveryBaseFee: number
}

export function useUpdateShop(
  userId: UserId,
  shopId: ShopId,
): UseMutationResult<{ shop: Shop }, Error, UpdateShopBody> {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (body: UpdateShopBody) =>
      apiFetchJson(
        '/shop',
        {
          method: 'PATCH',
          userId,
          shopId,
          body,
        },
        z.looseObject({
          shop: shopSchema,
        }),
      ),
    onSuccess: (data) => {
      queryClient.setQueryData(shopsKeys.shop(userId, shopId), data)
    },
  })
}

export function useDeleteShop(
  userId: UserId,
  shopId: ShopId,
): UseMutationResult<void, Error, string> {
  return useMutation({
    mutationFn: (name: string) =>
      apiFetchJson(
        `/shops/${String(shopId)}`,
        {
          method: 'DELETE',
          userId,
          shopId,
          body: { name },
        },
        z.undefined(),
      ),
    onSuccess: () => {
      runInBackground(restoreSession())
    },
  })
}

export type CreateShopBody = {
  name: string
  countryCode: string
}

export function useCreateShop(
  userId: UserId,
): UseMutationResult<{ shop: Shop }, Error, CreateShopBody> {
  return useMutation({
    mutationFn: (body: CreateShopBody) =>
      apiFetchJson(
        '/shops',
        { method: 'POST', userId, body },
        z.looseObject({
          shop: shopSchema,
        }),
      ),
  })
}
