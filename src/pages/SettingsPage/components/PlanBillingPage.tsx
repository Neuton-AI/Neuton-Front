import { Navigate } from 'react-router-dom'
import { BottomNav } from '@/components/BottomNav/BottomNav'
import { Layout } from '@/components/Layout/Layout'
import { usePlanBillingPage } from './PlanBillingPage.module'
import { PlanUsage } from './PlanUsage'
import { SettingsSubpageHeader } from './SettingsSubpageHeader'

export function PlanBillingPage() {
  const {
    userId,
    email,
    activeShopId,
    activeShop,
    canArchiveRecipes,
    headingRef,
  } = usePlanBillingPage()

  if (!userId) return null
  if (!activeShopId || !activeShop) {
    return <Navigate to="/settings" replace />
  }

  return (
    <Layout
      mainContent={
        <main className="flex flex-1 flex-col gap-4 px-4 pb-28 pt-[calc(var(--safe-top)+26px)]">
          <SettingsSubpageHeader
            title="Plan & billing"
            subtitle={activeShop.name}
            headingRef={headingRef}
          />
          <PlanUsage
            key={`${userId}/${activeShopId}`}
            userId={userId}
            shopId={activeShopId}
            timezone={activeShop.timezone}
            canArchive={canArchiveRecipes}
            email={email}
          />
        </main>
      }
      footer={<BottomNav />}
    />
  )
}
