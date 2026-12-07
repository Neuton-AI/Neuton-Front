import {
  signOut as clearSession,
  useAuth,
  useCurrentShop,
  useShopMemberships,
} from "@/features/auth/auth";
import { useCreateShop, type CreateShopBody } from "@/features/shops/shopsApi";
import { useIncomingInvitations } from "@/features/shops/shopInvitationsApi";
import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
type Tab = "me" | "shop";
export function useProfilePage() {
  const { user, userId, message: sessionNotice } = useAuth();

  const { memberships, activeShopId, setActiveShopId, reload, hasPermission } =
    useShopMemberships(user?.id);

  const activeShop = useCurrentShop(memberships, activeShopId);

  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") === "shop" ? "shop" : "me";
  const inbox = useIncomingInvitations(tab === "me" ? userId : null);
  const unreadInvites = inbox.data?.invitations.filter((invitation) => invitation.readAt === null).length || 0;
  const teamOpen = tab === "shop" && params.get("view") === "team";
  const planOpen = tab === "shop" && params.get("view") === "plan";
  const canArchiveRecipes = hasPermission("recipes.archive");
  const canViewTeam = hasPermission("team.view");
  const canViewSettings = hasPermission("settings.view");
  const canEditSettings = hasPermission("settings.edit");
  const setTab = (next: Tab) => setParams((current) => {
    const updated = new URLSearchParams(current);
    updated.delete("view");
    if (next === "shop") updated.set("tab", next);
    else updated.delete("tab");
    return updated;
  }, { replace: true });

  const [notice, setNotice] = useState<string | null>(null);

  const navigate = useNavigate();
  const signOut = async (everywhere = false) => {
    try {
      await clearSession(everywhere);
      navigate("/signin", { replace: true });
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Sign-out could not be confirmed.');
    }
  };

  const createShopMutation = useCreateShop(userId);

  const createShop = async ({ name, countryCode }: CreateShopBody) => {
    if (!userId || createShopMutation.isPending || name.trim().length < 2)
      return;
    setNotice(null);
    try {
      const { shop } = await createShopMutation.mutateAsync({ name: name.trim(), countryCode });
      // Refresh the membership list before selecting the new shop.
      await reload();
      setActiveShopId(shop.id);
      setNotice(`${shop.name} is ready.`);
    } catch (cause) {
      setNotice(
        cause instanceof Error ? cause.message : "Could not create the shop.",
      );
    }
  };
  const createShopPending = createShopMutation.isPending;
  const role = memberships.find((m) => m.shopId === activeShopId)?.role;
  const handleSelectShop = (shopId: string, name: string) => {
    setActiveShopId(shopId);
    setNotice(`Switched to ${name}.`);
  };
  const handleSaved = () => setNotice("Shop settings saved.");
  return {
    role,
    handleSelectShop,
    handleSaved,
    user,
    userId,
    memberships,
    activeShopId,
    activeShop,
    tab,
    unreadInvites,
    teamOpen,
    planOpen,
    canArchiveRecipes,
    canViewTeam,
    canViewSettings,
    canEditSettings,
    setTab,
    notice,
    sessionNotice,
    setNotice,
    signOut,
    createShop,
    createShopPending,
  };
}
export type ProfilePageModel = ReturnType<typeof useProfilePage>;
