import {
  useAuth,
  useCurrentShop,
  useShopMemberships,
} from '@/features/auth/auth'

export function useShopTeamPage() {
  const { user, userId } = useAuth()
  const { memberships, activeShopId, hasPermission } = useShopMemberships(
    user?.id,
  )
  const activeShop = useCurrentShop(memberships, activeShopId)
  const canViewTeam = hasPermission('team.view')
  const role = memberships.find(
    (membership) => membership.shopId === activeShopId,
  )?.role

  return {
    userId,
    activeShopId,
    activeShop,
    canViewTeam,
    role,
  }
}
