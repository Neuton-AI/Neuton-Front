import type React from 'react'
import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { FullPageLoader } from '@/components/feedback'
import { planUsagePath } from '@/features/billing/usage'
import { InvitationNotifications } from '@/features/shops/InvitationNotifications'
import { ErrorPage } from '@/pages/ErrorPage/ErrorPage'

const CapturePage = lazy(() =>
  import('@/pages/CapturePage/CapturePage').then((m) => ({
    default: m.CapturePage,
  })),
)
const CatalogPage = lazy(() =>
  import('@/pages/CatalogPage/CatalogPage').then((m) => ({
    default: m.CatalogPage,
  })),
)
const DashboardPage = lazy(() =>
  import('@/pages/DashboardPage/DashboardPage').then((m) => ({
    default: m.DashboardPage,
  })),
)
const NewOrderPage = lazy(() =>
  import('@/pages/NewOrderPage/NewOrderPage').then((m) => ({
    default: m.NewOrderPage,
  })),
)
const EditOrderPage = lazy(() =>
  import('@/pages/NewOrderPage/NewOrderPage').then((m) => ({
    default: m.EditOrderPage,
  })),
)
const NotFoundPage = lazy(() =>
  import('@/pages/NotFoundPage/NotFoundPage').then((m) => ({
    default: m.NotFoundPage,
  })),
)
const OrderDetailPage = lazy(() =>
  import('@/pages/OrderDetailPage/OrderDetailPage').then((m) => ({
    default: m.OrderDetailPage,
  })),
)
const OrdersPage = lazy(() =>
  import('@/pages/OrdersPage/OrdersPage').then((m) => ({
    default: m.OrdersPage,
  })),
)
const SettingsHubPage = lazy(() =>
  import('@/pages/SettingsPage/SettingsHubPage').then((m) => ({
    default: m.SettingsHubPage,
  })),
)
const ShopSettingsPage = lazy(() =>
  import('@/pages/SettingsPage/components/ShopSettingsPage').then((m) => ({
    default: m.ShopSettingsPage,
  })),
)
const ShopTeamPage = lazy(() =>
  import('@/pages/SettingsPage/components/ShopTeamPage').then((m) => ({
    default: m.ShopTeamPage,
  })),
)
const PlanBillingPage = lazy(() =>
  import('@/pages/SettingsPage/components/PlanBillingPage').then((m) => ({
    default: m.PlanBillingPage,
  })),
)
const SecuritySettingsPage = lazy(() =>
  import('@/pages/SettingsPage/components/SecuritySettingsPage').then((m) => ({
    default: m.SecuritySettingsPage,
  })),
)
const ShopInvitesPage = lazy(() =>
  import('@/pages/ShopInvitesPage/ShopInvitesPage').then((m) => ({
    default: m.ShopInvitesPage,
  })),
)
const ReceiptDetailPage = lazy(() =>
  import('@/pages/ReceiptDetailPage/ReceiptDetailPage').then((m) => ({
    default: m.ReceiptDetailPage,
  })),
)
const RecipeDetailPage = lazy(() =>
  import('@/pages/RecipeDetailPage/RecipeDetailPage').then((m) => ({
    default: m.RecipeDetailPage,
  })),
)
const RecipeEditPage = lazy(() =>
  import('@/pages/RecipeEditPage/RecipeEditPage').then((m) => ({
    default: m.RecipeEditPage,
  })),
)

export const AuthenticatedRoutes: React.FC = () => {
  return (
    <InvitationNotifications>
      <Suspense fallback={<FullPageLoader />}>
        <Routes>
          <Route path="dashboard" element={<DashboardPage />} />
          <Route path="catalog" element={<CatalogPage />} />
          <Route path="orders" element={<OrdersPage />} />
          <Route path="orders/new" element={<NewOrderPage />} />
          <Route path="orders/:id" element={<OrderDetailPage />} />
          <Route path="orders/:id/edit" element={<EditOrderPage />} />
          <Route path="catalog/recipes/:id" element={<RecipeDetailPage />} />
          <Route path="catalog/recipes/:id/edit" element={<RecipeEditPage />} />
          <Route path="catalog/receipts/:id" element={<ReceiptDetailPage />} />
          <Route path="settings" element={<SettingsHubPage />} />
          <Route path="settings/shop" element={<ShopSettingsPage />} />
          <Route path="settings/team" element={<ShopTeamPage />} />
          <Route path="settings/plan" element={<PlanBillingPage />} />
          <Route path="settings/invites" element={<ShopInvitesPage />} />
          <Route path="settings/security" element={<SecuritySettingsPage />} />
          <Route
            path="checkout"
            element={<Navigate to={planUsagePath} replace />}
          />
          <Route path="capture" element={<CapturePage />} />
          <Route path="error" element={<ErrorPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </Suspense>
    </InvitationNotifications>
  )
}
