const shopPermissionKeys = [
  'orders.view',
  'orders.view_profit',
  'orders.create',
  'orders.edit',
  'orders.mark_delivered',
  'orders.undo_delivery',
  'orders.cancel',
  'recipes.view',
  'recipes.create',
  'recipes.edit',
  'recipes.verify',
  'recipes.archive',
  'receipts.view',
  'receipts.upload',
  'receipts.edit_draft',
  'receipts.verify',
  'inventory.view',
  'inventory.adjust',
  'payments.view',
  'payments.record',
  'payments.record_refund',
  'dashboard.view_financials',
  'settings.view',
  'settings.edit',
  'team.view',
  'team.view_invitations',
  'team.invite_member',
  'team.invite_admin',
  'team.cancel_member_invitation',
  'team.cancel_admin_invitation',
  'team.promote_member',
  'team.demote_admin',
  'team.remove_member',
  'team.remove_admin',
] as const;

export type ShopPermission = (typeof shopPermissionKeys)[number];

export function isShopPermission(permission: string): permission is ShopPermission {
  return shopPermissionKeys.some((key) => key === permission);
}

export type Shop = {
  id: string;
  name: string;
  slug: string;
  currency: string;
  timezone: string;
  storeAddress: string | null;
  targetProfitMargin: string;
  hourlyLaborCost: string;
  /** Default delivery fee for new orders; zero is valid. */
  deliveryBaseFee: string;
  /** Legacy stored value, no longer edited in shop settings. */
  deliveryRatePerKm: string;
  createdAt: string;
  updatedAt: string;
};

type SessionShopFields = 'id' | 'name' | 'currency' | 'timezone' | 'deliveryBaseFee';
export type SessionShop = Pick<Shop, SessionShopFields> & Partial<Omit<Shop, SessionShopFields>>;

export type ShopMembership = {
  shopId: string;
  role: 'owner' | 'admin' | 'member';
  shops: SessionShop;
  permissions?: readonly ShopPermission[];
};
