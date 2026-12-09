import { renderWithRouter } from "@/test/render";
import { screen, within } from "@testing-library/react";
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
  const country = screen.getByRole("button", { name: "Country" });
  expect(country).toHaveTextContent("United States");
  expect(createShop).toBeDisabled();
  const shopName = screen.getByRole("textbox", { name: "Shop name" });
  await user.type(shopName, "Bakery");
  await user.click(createShop);
  expect(model.createShop).toHaveBeenLastCalledWith({ name: "Bakery", countryCode: "US" });

  await user.click(country);
  const search = screen.getByRole("combobox", { name: "Search countries" });
  expect(search).toHaveFocus();
  await user.type(search, "sPaIn");
  expect(screen.getByRole("option", { name: "Spain" })).toBeVisible();
  await user.click(shopName);
  expect(screen.queryByRole("listbox")).toBeNull();
  expect(country).toHaveTextContent("United States");

  await user.click(country);
  expect(screen.getByRole("combobox")).toHaveValue("");
  await user.type(screen.getByRole("combobox"), "eS");
  const options = within(screen.getByRole("listbox")).getAllByRole("option");
  expect(options[0]).toHaveAccessibleName("Spain");
  await user.click(options[0]);
  expect(country).toHaveTextContent("Spain");
  expect(country).toHaveFocus();
  await user.click(createShop);
  expect(model.createShop).toHaveBeenLastCalledWith({ name: "Bakery", countryCode: "ES" });
  await user.click(screen.getByRole("tab", { name: "shop" }));
  expect(model.setTab).toHaveBeenCalledWith("shop");
  await user.click(screen.getByRole("button", { name: "Sign out" }));
  expect(model.signOut).toHaveBeenCalledOnce();
});
