import { renderWithRouter } from "@/test/render";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { ProfilePage } from "../ProfilePage";
import { useProfilePage, type ProfilePageModel } from "../ProfilePage.module";
vi.mock("../ProfilePage.module", () => ({ useProfilePage: vi.fn() }));
vi.mock("@/features/auth/auth", () => ({ useAuth: () => ({ session: null }) }));
it("renders account status and forwards tab and sign-out actions", async () => {
  const model: ProfilePageModel = {
    role: undefined,
    canViewTeam: false,
    canViewSettings: false,
    canEditSettings: false,
    handleSelectShop: vi.fn(),
    handleSaved: vi.fn(),
    user: null,
    userId: null,
    memberships: [],
    activeShopId: null,
    activeShop: null,
    tab: "me",
    unreadInvites: 0,
    teamOpen: false,
    planOpen: false,
    canArchiveRecipes: false,
    setTab: vi.fn(),
    notice: "Shop ready",
    sessionNotice: undefined,
    setNotice: vi.fn(),
    signOut: vi.fn(),
    createShop: vi.fn(),
    createShopPending: false,
  };
  vi.mocked(useProfilePage).mockReturnValue(model);
  renderWithRouter(<ProfilePage />);
  const user = userEvent.setup();
  expect(screen.getByText("Shop ready")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "My Invites" })).toHaveAttribute("href", "/profile/invites");
  expect(screen.getByRole("heading", { name: "Your shops" })).toBeVisible();
  const createShop = screen.getByRole("button", { name: "Create shop" });
  await user.type(screen.getByRole("textbox", { name: "Shop name" }), "Bakery");
  expect(createShop).toBeDisabled();
  await user.type(screen.getByRole("textbox", { name: "Shop country code" }), "es");
  await user.click(createShop);
  expect(model.createShop).toHaveBeenCalledWith({ name: "Bakery", countryCode: "ES" });
  await user.click(screen.getByRole("tab", { name: "shop" }));
  expect(model.setTab).toHaveBeenCalledWith("shop");
  await user.click(screen.getByRole("button", { name: "Sign out" }));
  expect(model.signOut).toHaveBeenCalledOnce();
});
