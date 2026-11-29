import { authState, resetAuth } from "@/test/auth";
import { apiPath } from "@/test/mocks/handlers/context";
import { server } from "@/test/mocks/server";
import { renderWithRouter } from "@/test/render";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { beforeEach, expect, it, vi } from "vitest";
import { ProfilePage } from "../ProfilePage";
vi.mock(
  "@/features/auth/auth",
  async () => (await import("@/test/auth")).authMock,
);
beforeEach(resetAuth);
it("opens personal Profile and the Member roster without requesting shop settings", async () => {
  authState.role = "member";
  authState.permissions = ["team.view"];
  const settings = vi.fn(() => new HttpResponse(null, { status: 403 }));
  server.use(
    http.get(apiPath("/shop"), settings),
    http.get(apiPath("/shop/team/members"), () => HttpResponse.json({ members: [
      { id: "membership-1", fullName: "Maya Cohen", email: "maya@example.test", role: "admin" },
    ] })),
  );
  const user = userEvent.setup();
  renderWithRouter(<ProfilePage />);
  expect(screen.getByRole("heading", { name: "Profile" })).toBeVisible();
  expect(screen.getByText("testtest@gmail.com")).toBeVisible();
  await user.click(screen.getByRole("tab", { name: "shop" }));
  expect(screen.queryByRole("spinbutton", { name: "Target profit margin" })).toBeNull();
  await user.click(screen.getByRole("link", { name: "Team" }));
  expect(await screen.findByText("Maya Cohen")).toBeVisible();
  expect(settings).not.toHaveBeenCalled();
});

it("keeps Team reachable when Admin settings fail to load", async () => {
  authState.role = "admin";
  authState.permissions = ["settings.view", "team.view"];
  server.use(http.get(apiPath("/shop"), () => HttpResponse.json(
    { error: { message: "Settings unavailable" } }, { status: 500 },
  )));
  renderWithRouter(<ProfilePage />, { route: "/profile?tab=shop" });
  expect(await screen.findByText("Settings unavailable")).toBeVisible();
  expect(screen.getByRole("link", { name: "Team" })).toBeVisible();
});
