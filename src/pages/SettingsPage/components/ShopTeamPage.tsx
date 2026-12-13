import { BottomNav } from "@/components/BottomNav/BottomNav";
import { Layout } from "@/components/Layout/Layout";
import { Navigate } from "react-router-dom";
import { ShopTeam } from "./ShopTeam/ShopTeam";
import { useShopTeamPage } from "./ShopTeamPage.module";

export function ShopTeamPage() {
  const { userId, activeShopId, activeShop, canViewTeam, role } = useShopTeamPage();

  if (!userId) return null;
  if (!canViewTeam || !activeShopId || !activeShop) {
    return <Navigate to="/settings" replace />;
  }

  return (
    <Layout
      mainContent={
        <ShopTeam
          key={`${userId}/${activeShopId}/${role ?? ""}`}
          userId={userId}
          shopId={activeShopId}
          shopName={activeShop.name}
        />
      }
      footer={<BottomNav />}
    />
  );
}
