import { vi } from 'vitest'
import type { SessionShop, ShopPermission } from '@/features/shops/types'
import { buildShop } from './factories/shops.factory'

const ownerPermissions: ShopPermission[] = [
  'orders.view_profit',
  'orders.create',
  'orders.edit',
  'orders.mark_delivered',
  'orders.undo_delivery',
  'orders.cancel',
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
]

type AuthState = {
  userId: string | null
  activeShopId: string | null
  role: 'owner' | 'admin' | 'member'
  permissions: ShopPermission[]
  loading: boolean
  shop: SessionShop
  hasMembership: boolean
}

export const authState: AuthState = {
  userId: 'userId-1',
  activeShopId: 'shop-1',
  role: 'owner',
  permissions: [...ownerPermissions],
  loading: false,
  shop: buildShop(),
  hasMembership: true,
}
const selectShop = vi.fn()
const reloadMemberships = vi.fn(() => Promise.resolve(undefined))
const signOut = vi.fn()
export const authMock = {
  signOut,
  useAuth: () => ({
    user: { id: 'u1', email: 'testtest@gmail.com' },
    userId: authState.userId,
    loading: authState.loading,
  }),
  useShopMemberships: () => ({
    memberships: authState.hasMembership
      ? [{ shopId: 'shop-1', role: authState.role, shops: authState.shop }]
      : [],
    activeShopId: authState.activeShopId,
    hasPermission: (permission: ShopPermission) =>
      !authState.loading &&
      authState.hasMembership &&
      authState.activeShopId === 'shop-1' &&
      authState.permissions.includes(permission),
    loading: authState.loading,
    error: null,
    setActiveShopId: selectShop,
    reload: reloadMemberships,
  }),
  useCurrentShop: () => (authState.hasMembership ? authState.shop : null),
}
export function resetAuth() {
  Object.assign(authState, {
    userId: 'userId-1',
    activeShopId: 'shop-1',
    role: 'owner',
    permissions: [...ownerPermissions],
    loading: false,
    shop: buildShop(),
    hasMembership: true,
  })
  selectShop.mockReset()
  reloadMemberships.mockClear()
  signOut.mockReset()
}
