import type { ShopId, UserId } from '@/lib/queryTypes';
export const shopsKeys = {
  shop: (userId: UserId, shopId: ShopId) => ['shop', userId, shopId] as const,
};
