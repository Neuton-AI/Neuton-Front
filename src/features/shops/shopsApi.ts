import { shopsKeys } from '@/features/shops/keys';
import { type Shop } from '@/features/shops/types';
import { restoreSession } from '@/features/auth/auth';
import { apiFetch } from '@/lib/api';
import type { ShopId, UserId } from '@/lib/queryTypes';
import { enabled } from '@/lib/queryTypes';
import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';

export function useShopSettings(userId: UserId, shopId: ShopId): UseQueryResult<{ shop: Shop }> {
  return useQuery({
    queryKey: shopsKeys.shop(userId, shopId),
    queryFn: ({ signal }) => apiFetch<{ shop: Shop }>('/shop', { userId, shopId, signal }),
    enabled: enabled(userId, shopId),
  });
}

export type UpdateShopBody = {
  storeAddress: string | null;
  targetProfitMargin: number;
  hourlyLaborCost: number;
  deliveryBaseFee: number;
};

export function useUpdateShop(
  userId: UserId,
  shopId: ShopId,
): UseMutationResult<{ shop: Shop }, Error, UpdateShopBody> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: UpdateShopBody) =>
      apiFetch<{ shop: Shop }>('/shop', { method: 'PATCH', userId, shopId, body }),
    onSuccess: (data) => {
      queryClient.setQueryData(shopsKeys.shop(userId, shopId), data);
    },
  });
}

export function useDeleteShop(userId: UserId, shopId: ShopId): UseMutationResult<void, Error, string> {
  return useMutation({
    mutationFn: (name: string) =>
      apiFetch<void>(`/shops/${shopId}`, { method: 'DELETE', userId, shopId, body: { name } }),
    onSuccess: () => {
      void restoreSession();
    },
  });
}

export type CreateShopBody = {
  name: string;
  countryCode: string;
};

export function useCreateShop(userId: UserId): UseMutationResult<{ shop: Shop }, Error, CreateShopBody> {
  return useMutation({
    mutationFn: (body: CreateShopBody) =>
      apiFetch<{ shop: Shop }>('/shops', { method: 'POST', userId, body }),
  });
}
