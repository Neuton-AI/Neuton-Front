import {
  signOut as clearSession,
  useAuth,
  useCurrentShop,
  useShopMemberships,
} from "@/features/auth/auth";
import { useShopUsage } from "@/features/billing/usage";
import { useInstallApp } from "@/features/pwa/installContext";
import {
  useIncomingInvitations,
  type IncomingInvitation,
} from "@/features/shops/shopInvitationsApi";
import {
  useCreateShop,
  useShopSettings,
  type CreateShopBody,
} from "@/features/shops/shopsApi";
import {
  useOutgoingInvitations,
  useShopTeamMembers,
} from "@/features/shops/shopTeamApi";
import type { Shop } from "@/features/shops/types";
import { toNumber } from "@/lib/format";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { getCurrencySymbol } from "./components/ShopSettingsPage.module";

const PLAN_NAMES = { free: "Free", solo: "Solo", team: "Team" } as const;

export const FALLBACK_PRICING_SUMMARY = "Store address & pricing defaults";
export const FALLBACK_TEAM_SUMMARY = "Members & invitations";
export const FALLBACK_PLAN_SUMMARY = "Plan limits & billing";
export const FALLBACK_SECURITY_SUMMARY = "Password, Google & devices";

export type HubNotice = {
  tone: "success" | "error";
  message: string;
};

export type InvitesSummary = {
  summary: string;
  highlightSummary: boolean;
  showDot: boolean;
};

function formatCompactDecimal(value: number): string {
  if (Number.isInteger(value)) return String(value);
  return value.toFixed(2).replace(/0+$/, "");
}

function formatHourlyAmount(value: number, symbol: string): string {
  if (Number.isInteger(value)) return `${symbol}${value}/hr`;
  return `${symbol}${value.toFixed(2)}/hr`;
}

export function buildPricingSummary(shop: Shop | null | undefined): string {
  if (!shop) return FALLBACK_PRICING_SUMMARY;

  const symbol = getCurrencySymbol(shop.currency);
  const margin = formatCompactDecimal(toNumber(shop.targetProfitMargin));
  const labor = formatHourlyAmount(toNumber(shop.hourlyLaborCost), symbol);
  const delivery = `${symbol}${toNumber(shop.deliveryBaseFee).toFixed(2)} delivery`;

  return `${margin}% margin · ${labor} · ${delivery}`;
}

export function buildTeamSummary(
  memberCount: number | undefined,
  pendingInviteCount: number | undefined,
): string {
  if (memberCount === undefined) return FALLBACK_TEAM_SUMMARY;

  const membersPart =
    memberCount === 1 ? "1 member" : `${memberCount} members`;

  if (pendingInviteCount && pendingInviteCount > 0) {
    const invitesPart =
      pendingInviteCount === 1
        ? "1 pending invite"
        : `${pendingInviteCount} pending invites`;
    return `${membersPart} · ${invitesPart}`;
  }

  return membersPart;
}

export function buildPlanSummary(
  usage:
    | { plan: "free" | "solo" | "team"; recipes: { used: number; limit: number } }
    | null
    | undefined,
): string {
  if (!usage) return FALLBACK_PLAN_SUMMARY;

  const planName = PLAN_NAMES[usage.plan];
  return `${planName} · ${usage.recipes.used} / ${usage.recipes.limit} recipes used`;
}

export function buildActivePlanLabel(
  plan: "free" | "solo" | "team" | null | undefined,
): string | null {
  if (!plan) return null;
  return `${PLAN_NAMES[plan]} plan`;
}

export function buildInvitesSummary(
  invitations: IncomingInvitation[] | undefined,
): InvitesSummary {
  if (!invitations) {
    return {
      summary: "No pending invitations",
      highlightSummary: false,
      showDot: false,
    };
  }

  const unreadCount = invitations.filter(
    (invitation) => invitation.readAt === null,
  ).length;

  if (unreadCount > 0) {
    const summary =
      unreadCount === 1
        ? "1 new invitation"
        : `${unreadCount} new invitations`;
    return {
      summary,
      highlightSummary: true,
      showDot: true,
    };
  }

  if (invitations.length > 0) {
    return {
      summary: `${invitations.length} pending`,
      highlightSummary: false,
      showDot: false,
    };
  }

  return {
    summary: "No pending invitations",
    highlightSummary: false,
    showDot: false,
  };
}

export function buildSecuritySummary(
  session:
    | { hasPassword?: boolean; googleLinked?: boolean }
    | null
    | undefined,
): string {
  if (!session) return FALLBACK_SECURITY_SUMMARY;

  const hasKnownMethodState =
    typeof session.googleLinked === "boolean" ||
    typeof session.hasPassword === "boolean";

  if (!hasKnownMethodState) return FALLBACK_SECURITY_SUMMARY;

  const methods: string[] = [];
  if (session.googleLinked === true) methods.push("Google");
  if (session.hasPassword === true) methods.push("Password");

  if (methods.length === 0) return FALLBACK_SECURITY_SUMMARY;
  return methods.join(" · ");
}

export function useActiveShopSummaries({
  userId,
  shopId,
  canViewSettings,
}: {
  userId: string;
  shopId: string;
  canViewSettings: boolean;
}) {
  const usageQuery = useShopUsage(userId, shopId);
  const settingsQuery = useShopSettings(
    canViewSettings ? userId : null,
    canViewSettings ? shopId : null,
  );

  const activePlanLabel = buildActivePlanLabel(usageQuery.data?.plan);
  const pricingSummary = buildPricingSummary(settingsQuery.data?.shop);
  const planSummary = buildPlanSummary(usageQuery.data);

  return {
    activePlanLabel,
    pricingSummary,
    planSummary,
  };
}

export function useTeamSummary({
  userId,
  shopId,
  canViewInvitations,
}: {
  userId: string;
  shopId: string;
  canViewInvitations: boolean;
}) {
  const membersQuery = useShopTeamMembers(userId, shopId);
  const outgoingQuery = useOutgoingInvitations(
    userId,
    shopId,
    canViewInvitations,
  );

  const memberCount = membersQuery.data?.members.length;
  const pendingInviteCount = canViewInvitations
    ? outgoingQuery.data?.invitations.length
    : undefined;

  return buildTeamSummary(memberCount, pendingInviteCount);
}

export function useSettingsHubPage() {
  const { user, userId, session, message: sessionNotice } = useAuth();
  const { memberships, activeShopId, setActiveShopId, reload, hasPermission } =
    useShopMemberships(user?.id);
  const activeShop = useCurrentShop(memberships, activeShopId);
  const activeMembership =
    memberships.find((membership) => membership.shopId === activeShopId) ??
    null;

  const canViewSettings = hasPermission("settings.view");
  const canViewTeam = hasPermission("team.view");
  const canViewInvitations = hasPermission("team.view_invitations");

  const inbox = useIncomingInvitations(userId);
  const invitesSummary = buildInvitesSummary(inbox.data?.invitations);
  const securitySummary = buildSecuritySummary(session);
  const installApp = useInstallApp();

  const createShopMutation = useCreateShop(userId);
  const navigate = useNavigate();

  const [switchSheetOpen, setSwitchSheetOpen] = useState(false);
  const [notice, setNotice] = useState<HubNotice | null>(null);
  const [signingOut, setSigningOut] = useState(false);

  const email = user?.email ?? "—";

  const openSwitchSheet = () => {
    setSwitchSheetOpen(true);
  };

  const closeSwitchSheet = () => {
    setSwitchSheetOpen(false);
  };

  const handleSelectShop = (shopId: string, name: string) => {
    setActiveShopId(shopId);
    setNotice({ tone: "success", message: `Switched to ${name}.` });
  };

  const handleCreateShop = async ({ name, countryCode }: CreateShopBody) => {
    if (!userId || createShopMutation.isPending || name.trim().length < 2) {
      return;
    }

    setNotice(null);
    try {
      const { shop } = await createShopMutation.mutateAsync({
        name: name.trim(),
        countryCode,
      });
      await reload();
      setActiveShopId(shop.id);
      setSwitchSheetOpen(false);
      setNotice({ tone: "success", message: `${shop.name} is ready.` });
    } catch (cause) {
      setNotice({
        tone: "error",
        message:
          cause instanceof Error ? cause.message : "Could not create the shop.",
      });
    }
  };

  const handleSignOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    setNotice(null);

    try {
      await clearSession(false);
      navigate("/signin", { replace: true });
    } catch (cause) {
      setNotice({
        tone: "error",
        message:
          cause instanceof Error
            ? cause.message
            : "Sign-out could not be confirmed.",
      });
      setSigningOut(false);
    }
  };

  return {
    email,
    userId,
    memberships,
    activeShopId,
    activeShop,
    activeMembership,
    canViewSettings,
    canViewTeam,
    canViewInvitations,
    invitesSummary,
    securitySummary,
    installApp,
    switchSheetOpen,
    openSwitchSheet,
    closeSwitchSheet,
    handleSelectShop,
    handleCreateShop,
    createShopPending: createShopMutation.isPending,
    notice,
    sessionNotice,
    signingOut,
    handleSignOut,
  };
}
