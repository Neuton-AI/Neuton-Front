import { InstallContext, type InstallState } from "@/features/pwa/installContext";
import type { ShopMembership, ShopPermission } from "@/features/shops/types";
import { buildShop } from "@/test/factories/shops.factory";
import { apiPath } from "@/test/mocks/handlers/context";
import { server } from "@/test/mocks/server";
import { renderWithRouter } from "@/test/render";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import type React from "react";
import { Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SettingsHubPage } from "../SettingsHubPage";

const OWNER_PERMISSIONS: ShopPermission[] = [
  "orders.view_profit",
  "orders.create",
  "orders.edit",
  "orders.mark_delivered",
  "orders.undo_delivery",
  "orders.cancel",
  "settings.view",
  "settings.edit",
  "team.view",
  "team.view_invitations",
  "team.invite_member",
  "team.invite_admin",
  "team.cancel_member_invitation",
  "team.cancel_admin_invitation",
  "team.promote_member",
  "team.demote_admin",
  "team.remove_member",
  "team.remove_admin",
];

const hubAuthState = {
  user: { id: "u1", email: "baker@neuton.test" },
  userId: "userId-1" as string | null,
  session: {
    hasPassword: true,
    googleLinked: true,
  } as { hasPassword?: boolean; googleLinked?: boolean } | null | undefined,
  message: undefined as string | undefined,
  memberships: [] as ShopMembership[],
  activeShopId: "shop-1" as string | null,
  permissions: [...OWNER_PERMISSIONS] as ShopPermission[],
};

const setActiveShopIdMock = vi.fn((shopId: string) => {
  hubAuthState.activeShopId = shopId;
});
const reloadMock = vi.fn(async () => {});
const signOutMock = vi.fn(async (_everywhere?: boolean) => {});
const listSessionsMock = vi.fn(async () => []);

vi.mock("@/features/auth/auth", () => ({
  signOut: (everywhere?: boolean) => signOutMock(everywhere),
  listSessions: () => listSessionsMock(),
  restoreSession: vi.fn(async () => {}),
  useAuth: () => ({
    user: hubAuthState.user,
    userId: hubAuthState.userId,
    session: hubAuthState.session,
    message: hubAuthState.message,
    loading: false,
  }),
  useShopMemberships: () => ({
    memberships: hubAuthState.memberships,
    activeShopId: hubAuthState.activeShopId,
    hasPermission: (permission: ShopPermission) =>
      Boolean(hubAuthState.activeShopId) &&
      hubAuthState.permissions.includes(permission),
    loading: false,
    error: null,
    setActiveShopId: setActiveShopIdMock,
    reload: reloadMock,
  }),
  useCurrentShop: (
    memberships: ShopMembership[],
    activeShopId: string | null,
  ) => {
    const match = memberships.find((m) => m.shopId === activeShopId);
    return match ? match.shops : null;
  },
}));

const defaultShop = buildShop({
  id: "shop-1",
  name: "Sunrise Bakery",
  currency: "USD",
  timezone: "America/New_York",
  targetProfitMargin: "35",
  hourlyLaborCost: "18.00",
  deliveryBaseFee: "3.00",
});

const secondShop = buildShop({
  id: "shop-2",
  name: "Flour & Co",
  currency: "EUR",
  timezone: "Europe/Paris",
  targetProfitMargin: "40",
  hourlyLaborCost: "22.50",
  deliveryBaseFee: "4.50",
});

function resetHubAuth() {
  hubAuthState.user = { id: "u1", email: "baker@neuton.test" };
  hubAuthState.userId = "userId-1";
  hubAuthState.session = { hasPassword: true, googleLinked: true };
  hubAuthState.message = undefined;
  hubAuthState.memberships = [
    { shopId: "shop-1", role: "owner", shops: defaultShop },
    { shopId: "shop-2", role: "admin", shops: secondShop },
  ];
  hubAuthState.activeShopId = "shop-1";
  hubAuthState.permissions = [...OWNER_PERMISSIONS];
  setActiveShopIdMock.mockClear();
  reloadMock.mockClear();
  signOutMock.mockReset();
  signOutMock.mockResolvedValue(undefined);
  listSessionsMock.mockClear();
}

function renderHub(options?: { installState?: InstallState | null }) {
  const element: React.ReactElement = options?.installState ? (
    <InstallContext.Provider value={options.installState}>
      <SettingsHubPage />
    </InstallContext.Provider>
  ) : (
    <SettingsHubPage />
  );

  return renderWithRouter(
    <Routes>
      <Route path="/settings" element={element} />
      <Route path="/signin" element={<div>Sign in screen</div>} />
    </Routes>,
    { route: "/settings" },
  );
}

function mockLiveEndpoints(overrides?: {
  invitations?: Array<{
    id: string;
    shopId: string;
    shopName: string;
    offeredRole: "member" | "admin";
    createdAt: string;
    readAt: string | null;
  }>;
  sessionsSpy?: () => void;
}) {
  server.use(
    http.get(apiPath("/shop"), () => HttpResponse.json({ shop: defaultShop })),
    http.get(apiPath("/shop/team/members"), () =>
      HttpResponse.json({
        members: [
          { id: "m1", fullName: "Ada", email: "ada@neuton.test", role: "owner" },
          { id: "m2", fullName: "Ben", email: "ben@neuton.test", role: "admin" },
          { id: "m3", fullName: "Cleo", email: "cleo@neuton.test", role: "member" },
        ],
      }),
    ),
    http.get(apiPath("/shop/team/invitations"), () =>
      HttpResponse.json({
        invitations: [
          {
            id: "out-1",
            recipientId: "u9",
            fullName: "Dana",
            email: "dana@neuton.test",
            offeredRole: "member",
            createdAt: "2026-01-01T00:00:00Z",
          },
        ],
      }),
    ),
    http.get(apiPath("/billing/usage"), () =>
      HttpResponse.json({
        plan: "solo",
        canManageBilling: true,
        recipes: { used: 12, reserved: 0, limit: 20 },
        receipts: {
          used: 5,
          reserved: 0,
          limit: 50,
          resetsAt: "2026-02-01T00:00:00Z",
        },
      }),
    ),
    http.get(apiPath("/shop-invitations"), () =>
      HttpResponse.json({
        invitations: overrides?.invitations ?? [
          {
            id: "inv-1",
            shopId: "shop-9",
            shopName: "Night Oven",
            offeredRole: "member",
            createdAt: "2026-01-02T00:00:00Z",
            readAt: null,
          },
        ],
      }),
    ),
    http.get(apiPath("/auth/sessions"), () => {
      overrides?.sessionsSpy?.();
      return HttpResponse.json({ sessions: [] });
    }),
  );
}

beforeEach(resetHubAuth);

describe("SettingsHubPage", () => {
  it("renders active shop hero card, live summaries on all rows, no legacy controls, and zero listSessions calls", async () => {
    const sessionsHttpSpy = vi.fn();
    mockLiveEndpoints({ sessionsSpy: sessionsHttpSpy });

    renderHub();

    expect(screen.getByText("Workspace & account")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 1, name: "Settings" }),
    ).toBeInTheDocument();

    const hero = screen.getByRole("region", { name: "Active shop" });
    expect(hero).toHaveClass("bg-surface-dark");
    expect(within(hero).getByText("Sunrise Bakery")).toBeInTheDocument();
    expect(
      await within(hero).findByText("Owner · USD · Solo plan"),
    ).toBeInTheDocument();
    expect(
      within(hero).getByRole("button", { name: /Switch/i }),
    ).toBeInTheDocument();

    const shopSection = screen.getByRole("region", { name: "Sunrise Bakery" });
    expect(within(shopSection).getByText("Active shop")).toBeInTheDocument();

    const shopLink = within(shopSection).getByRole("link", {
      name: /Shop & pricing/i,
    });
    expect(shopLink).toHaveAttribute("href", "/settings/shop");
    expect(
      await within(shopLink).findByText("35% margin · $18/hr · $3.00 delivery"),
    ).toBeInTheDocument();

    const teamLink = within(shopSection).getByRole("link", { name: /Team/i });
    expect(teamLink).toHaveAttribute("href", "/settings/team");
    expect(
      await within(teamLink).findByText("3 members · 1 pending invite"),
    ).toBeInTheDocument();

    const planLink = within(shopSection).getByRole("link", {
      name: /Plan & billing/i,
    });
    expect(planLink).toHaveAttribute("href", "/settings/plan");
    expect(
      await within(planLink).findByText("Solo · 12 / 20 recipes used"),
    ).toBeInTheDocument();

    const accountSection = screen.getByRole("region", { name: "ACCOUNT" });
    expect(
      within(accountSection).getByText("baker@neuton.test"),
    ).toBeInTheDocument();

    const invitesLink = within(accountSection).getByRole("link", {
      name: /Shop invitations/i,
    });
    expect(invitesLink).toHaveAttribute("href", "/settings/invites");
    const unreadText = await within(invitesLink).findByText("1 new invitation");
    expect(unreadText).toHaveClass("text-brand-primary-active");
    expect(
      invitesLink.querySelector(".bg-semantic-error"),
    ).not.toBeNull();

    const securityLink = within(accountSection).getByRole("link", {
      name: /Sign-in & security/i,
    });
    expect(securityLink).toHaveAttribute("href", "/settings/security");
    expect(
      within(securityLink).getByText("Google · Password"),
    ).toBeInTheDocument();

    // No Me|Shop segmented tabs, no password form, no Delete shop button
    expect(screen.queryByRole("tablist")).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Current password/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Delete shop/i)).not.toBeInTheDocument();

    // Zero listSessions calls on the hub
    expect(listSessionsMock).not.toHaveBeenCalled();
    expect(sessionsHttpSpy).not.toHaveBeenCalled();
  });

  it("renders graceful static fallbacks when summary queries fail and omits plan in hero card", async () => {
    hubAuthState.session = undefined;

    server.use(
      http.get(apiPath("/shop"), () => new HttpResponse(null, { status: 500 })),
      http.get(
        apiPath("/shop/team/members"),
        () => new HttpResponse(null, { status: 500 }),
      ),
      http.get(
        apiPath("/shop/team/invitations"),
        () => new HttpResponse(null, { status: 500 }),
      ),
      http.get(
        apiPath("/billing/usage"),
        () => new HttpResponse(null, { status: 500 }),
      ),
      http.get(
        apiPath("/shop-invitations"),
        () => new HttpResponse(null, { status: 500 }),
      ),
    );

    renderHub();

    const hero = screen.getByRole("region", { name: "Active shop" });
    expect(within(hero).getByText("Owner · USD")).toBeInTheDocument();
    expect(within(hero).queryByText(/plan/i)).not.toBeInTheDocument();

    expect(
      screen.getByText("Store address & pricing defaults"),
    ).toBeInTheDocument();
    expect(screen.getByText("Members & invitations")).toBeInTheDocument();
    expect(screen.getByText("Plan limits & billing")).toBeInTheDocument();
    expect(screen.getByText("No pending invitations")).toBeInTheDocument();
    expect(screen.getByText("Password, Google & devices")).toBeInTheDocument();

    await waitFor(() => {
      expect(
        screen.getByText("Store address & pricing defaults"),
      ).toBeInTheDocument();
    });
    expect(listSessionsMock).not.toHaveBeenCalled();
  });

  it("opens SwitchShopSheet on Switch button, switches shops, and exposes + Create a new shop", async () => {
    mockLiveEndpoints();
    const createdShop = buildShop({
      id: "shop-3",
      name: "Sunday Bakes",
      currency: "USD",
    });
    const createShopSpy = vi.fn();

    server.use(
      http.post(apiPath("/shops"), async ({ request }) => {
        createShopSpy(await request.json());
        return HttpResponse.json({ shop: createdShop }, { status: 201 });
      }),
    );

    const user = userEvent.setup();
    renderHub();

    const hero = screen.getByRole("region", { name: "Active shop" });
    await within(hero).findByText("Owner · USD · Solo plan");

    await user.click(within(hero).getByRole("button", { name: /Switch/i }));

    const dialog = screen.getByRole("dialog", { name: "Switch shop" });
    expect(dialog).toBeInTheDocument();
    expect(
      within(dialog).getByRole("button", { name: /Sunrise Bakery/i }),
    ).toHaveTextContent("Owner · USD · Solo plan");

    await user.click(
      within(dialog).getByRole("button", { name: /Flour & Co/i }),
    );
    expect(setActiveShopIdMock).toHaveBeenCalledWith("shop-2");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByText("Switched to Flour & Co.")).toBeInTheDocument();
    // Wait for the exit transition to finish before reopening.
    await waitFor(() =>
      expect(document.querySelector('[role="dialog"]')).toBeNull(),
    );

    // Reopen and create a new shop
    await user.click(within(hero).getByRole("button", { name: /Switch/i }));
    const reopened = screen.getByRole("dialog", { name: "Switch shop" });
    await user.click(
      within(reopened).getByRole("button", { name: /Create a new shop/i }),
    );
    await user.type(
      within(reopened).getByLabelText(/Shop name/i),
      "Sunday Bakes",
    );
    await user.click(
      within(reopened).getByRole("button", { name: "Create shop" }),
    );

    await waitFor(() => expect(createShopSpy).toHaveBeenCalledTimes(1));
    expect(createShopSpy).toHaveBeenCalledWith({
      name: "Sunday Bakes",
      countryCode: "US",
    });
    expect(reloadMock).toHaveBeenCalledTimes(1);
    expect(setActiveShopIdMock).toHaveBeenCalledWith("shop-3");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByText("Sunday Bakes is ready.")).toBeInTheDocument();
  });

  it("renders CreateShopForm directly without hero card or shop section when memberships is empty", async () => {
    hubAuthState.memberships = [];
    hubAuthState.activeShopId = null;

    const shopApiSpy = vi.fn();
    server.use(
      http.get(apiPath("/shop"), () => {
        shopApiSpy();
        return HttpResponse.json({ shop: defaultShop });
      }),
      http.get(apiPath("/shop-invitations"), () =>
        HttpResponse.json({ invitations: [] }),
      ),
    );

    renderHub();

    expect(
      screen.getByRole("heading", { name: "Create your first shop" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/Shop name/i)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Create shop" }),
    ).toBeInTheDocument();

    expect(
      screen.queryByRole("region", { name: "Active shop" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: /Shop & pricing/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: /Plan & billing/i }),
    ).not.toBeInTheDocument();
    expect(shopApiSpy).not.toHaveBeenCalled();

    // Account section and Sign out remain available
    expect(
      screen.getByRole("region", { name: "ACCOUNT" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Sign out" }),
    ).toBeInTheDocument();
  });

  it("gates Shop & pricing and Team rows by role permissions", async () => {
    const teamApiSpy = vi.fn();
    mockLiveEndpoints();
    server.use(
      http.get(apiPath("/shop/team/members"), () => {
        teamApiSpy();
        return HttpResponse.json({ members: [] });
      }),
    );

    hubAuthState.memberships = [
      { shopId: "shop-1", role: "member", shops: defaultShop },
    ];
    hubAuthState.permissions = ["orders.create"];

    renderHub();

    const shopSection = screen.getByRole("region", { name: "Sunrise Bakery" });
    expect(
      within(shopSection).queryByRole("link", { name: /Shop & pricing/i }),
    ).not.toBeInTheDocument();
    expect(
      within(shopSection).queryByRole("link", { name: /Team/i }),
    ).not.toBeInTheDocument();
    expect(
      within(shopSection).getByRole("link", { name: /Plan & billing/i }),
    ).toBeInTheDocument();

    await within(shopSection).findByText("Solo · 12 / 20 recipes used");
    expect(teamApiSpy).not.toHaveBeenCalled();
  });

  it("shows read-only pending invitations without red dot and handles conditional Install app row", async () => {
    mockLiveEndpoints({
      invitations: [
        {
          id: "inv-read-1",
          shopId: "shop-8",
          shopName: "Old Mill",
          offeredRole: "member",
          createdAt: "2026-01-01T00:00:00Z",
          readAt: "2026-01-02T00:00:00Z",
        },
        {
          id: "inv-read-2",
          shopId: "shop-9",
          shopName: "Night Oven",
          offeredRole: "admin",
          createdAt: "2026-01-01T00:00:00Z",
          readAt: "2026-01-02T00:00:00Z",
        },
      ],
    });

    const installMock = vi.fn(async () => {});
    const installState: InstallState = {
      canInstall: true,
      showPopover: false,
      busy: false,
      error: null,
      install: installMock,
      dismiss: vi.fn(),
    };

    const user = userEvent.setup();
    renderHub({ installState });

    const invitesLink = screen.getByRole("link", { name: /Shop invitations/i });
    const pendingText = await within(invitesLink).findByText("2 pending");
    expect(pendingText).not.toHaveClass("text-semantic-error");
    expect(invitesLink.querySelector(".bg-semantic-error")).toBeNull();

    const installButton = screen.getByRole("button", { name: /Install app/i });
    expect(
      within(installButton).getByText("Add Neuton to your home screen"),
    ).toBeInTheDocument();

    await user.click(installButton);
    expect(installMock).toHaveBeenCalledTimes(1);
  });

  it("omits Install app row when canInstall is false and signs out current device to /signin", async () => {
    mockLiveEndpoints({ invitations: [] });
    hubAuthState.session = { hasPassword: true, googleLinked: false };

    const installState: InstallState = {
      canInstall: false,
      showPopover: false,
      busy: false,
      error: null,
      install: vi.fn(async () => {}),
      dismiss: vi.fn(),
    };

    const user = userEvent.setup();
    renderHub({ installState });

    expect(
      screen.queryByRole("button", { name: /Install app/i }),
    ).not.toBeInTheDocument();
    expect(screen.getByText("Password")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Sign out" }));

    expect(signOutMock).toHaveBeenCalledTimes(1);
    expect(signOutMock).toHaveBeenCalledWith(false);
    expect(await screen.findByText("Sign in screen")).toBeInTheDocument();
  });
});
