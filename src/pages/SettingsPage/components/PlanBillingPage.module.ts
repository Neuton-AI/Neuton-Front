import { useEffect, useRef } from 'react'
import {
  useAuth,
  useCurrentShop,
  useShopMemberships,
} from '@/features/auth/auth'

export function usePlanBillingPage() {
  const { user, userId } = useAuth()
  const { memberships, activeShopId, hasPermission } = useShopMemberships(
    user?.id,
  )
  const activeShop = useCurrentShop(memberships, activeShopId)
  const canArchiveRecipes = hasPermission('recipes.archive')
  const headingRef = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    headingRef.current?.focus()
  }, [])

  return {
    userId,
    email: user?.email ?? undefined,
    activeShopId,
    activeShop,
    canArchiveRecipes,
    headingRef,
  }
}
