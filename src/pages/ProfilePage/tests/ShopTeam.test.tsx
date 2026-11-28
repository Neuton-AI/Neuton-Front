import { authState, resetAuth } from "@/test/auth";
import { apiPath } from "@/test/mocks/handlers/context";
import { server } from "@/test/mocks/server";
import { renderWithRouter } from "@/test/render";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { beforeEach, expect, it, vi } from "vitest";
import { ProfilePage } from "../ProfilePage";

vi.mock("@/features/auth/auth", async () => (await import("@/test/auth")).authMock);
beforeEach(resetAuth);

const team = "/shop/team";
const invite = {
  id: "invite-1", recipientId: "candidate", fullName: "Dana Levin", email: "dana@example.test",
  offeredRole: "admin", createdAt: "2026-11-26T00:00:00Z",
};
const shopOwner = { id: "owner-1", fullName: "Ari Owner", email: "ari@example.test", role: "owner" };
const memberInvite = {
  ...invite, id: "invite-2", recipientId: "second", fullName: "Sam Levi",
  email: "sam@example.test", offeredRole: "member",
};

it("opens Team from Profile Shop and sends and cancels an invitation", async () => {
  let pending = false;
  server.use(
    http.get(apiPath(`${team}/members`), ({ request }) => {
      expect(request.headers.get("x-shop-id")).toBe("shop-1");
      return HttpResponse.json({ members: [
        shopOwner,
        { id: "membership-1", fullName: "Maya Cohen", email: "maya@example.test", role: "member" },
      ] });
    }),
    http.get(apiPath(`${team}/invitations`), () => HttpResponse.json({ invitations: pending ? [invite] : [] })),
    http.post(apiPath(`${team}/accounts/search`), () => HttpResponse.json({
      accounts: [{ id: "candidate", fullName: invite.fullName, email: invite.email, eligibility: "eligible" }],
      page: 1, pageCount: 1,
    })),
    http.post(apiPath(`${team}/invitations`), async ({ request }) => {
      expect(request.headers.get("x-shop-id")).toBe("shop-1");
      expect(await request.json()).toEqual({ recipientId: "candidate", offeredRole: "admin" });
      pending = true;
      return HttpResponse.json({ invitation: invite }, { status: 201 });
    }),
    http.delete(apiPath(`${team}/invitations/invite-1`), ({ request }) => {
      expect(request.headers.get("x-shop-id")).toBe("shop-1");
      pending = false;
      return new HttpResponse(null, { status: 204 });
    }),
  );
  const user = userEvent.setup();
  renderWithRouter(<ProfilePage />, { route: "/profile" });
  await user.click(screen.getByRole("tab", { name: "shop" }));
  await user.click(await screen.findByRole("link", { name: "Team" }));
  expect(await screen.findByRole("heading", { name: "Team" })).toBeInTheDocument();
  expect(await screen.findByText("maya@example.test")).toBeInTheDocument();
  const ownerRow = screen.getByText(shopOwner.email).closest("li")!;
  expect(ownerRow).toHaveTextContent("Owner");
  expect(within(ownerRow).queryByRole("button")).toBeNull();
  expect(await screen.findByText("No pending invitations")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Invite teammate" }));
  const picker = screen.getByRole("dialog", { name: "Invite teammate" });
  await user.type(within(picker).getByRole("searchbox"), "Dana");
  await user.click(await within(picker).findByRole("button", { name: "Dana Levin dana@example.test" }));
  await user.click(within(picker).getByRole("radio", { name: "Admin" }));
  await user.click(within(picker).getByRole("button", { name: "Send invite" }));
  expect(await screen.findByText("Invitation sent to Dana Levin")).toBeInTheDocument();
  const pendingList = await screen.findByRole("list", { name: "Pending invitations" });
  expect(within(pendingList).getByText("Invited as Admin")).toBeInTheDocument();
  await user.click(within(pendingList).getByRole("button", { name: /cancel invitation/i }));
  expect(await screen.findByText("No pending invitations")).toBeInTheDocument();
  expect(screen.queryByText("dana@example.test")).toBeNull();
  await user.click(screen.getByRole("link", { name: "Shop" }));
  expect(await screen.findByRole("tab", { name: "shop" })).toHaveAttribute("aria-selected", "true");
});

it("opens the Member roster directly without requesting invitations or account search", async () => {
  authState.role = "member";
  authState.permissions = ["team.view"];
  const roster = vi.fn(() => HttpResponse.json({ members: [shopOwner] }));
  const outgoing = vi.fn(() => new HttpResponse(null, { status: 403 }));
  const search = vi.fn(() => new HttpResponse(null, { status: 403 }));
  server.use(
    http.get(apiPath(`${team}/members`), roster),
    http.get(apiPath(`${team}/invitations`), outgoing),
    http.post(apiPath(`${team}/accounts/search`), search),
  );
  renderWithRouter(<ProfilePage />, { route: "/profile?tab=shop&view=team" });
  expect(await screen.findByText(shopOwner.email)).toBeVisible();
  expect(screen.queryByRole("button", { name: "Invite teammate" })).toBeNull();
  expect(screen.queryByRole("heading", { name: "Pending invitations" })).toBeNull();
  expect(roster).toHaveBeenCalledOnce();
  expect(outgoing).not.toHaveBeenCalled();
  expect(search).not.toHaveBeenCalled();
});

it.each(["admin", "owner"] as const)("shows both invitation roles independently of the roster as %s", async (role) => {
  authState.role = role;
  authState.permissions = ["team.view", "team.view_invitations"];
  server.use(
    http.get(apiPath(`${team}/members`), () => new HttpResponse(null, { status: 500 })),
    http.get(apiPath(`${team}/invitations`), () => HttpResponse.json({ invitations: [invite, memberInvite] })),
  );
  renderWithRouter(<ProfilePage />, { route: "/profile?tab=shop&view=team" });
  const invitations = within(await screen.findByRole("list", { name: "Pending invitations" }));
  expect(invitations.getByText("Invited as Admin")).toBeVisible();
  expect(invitations.getByText("Invited as Member")).toBeVisible();
});

it("lets an Admin search, send and cancel Member invitations only", async () => {
  authState.role = "admin";
  authState.permissions = ["team.view", "team.view_invitations", "team.invite_member", "team.cancel_member_invitation"];
  const candidate = { id: "new", fullName: "New Baker", email: "baker@example.test", eligibility: "eligible" };
  const sentInvite = {
    ...memberInvite, id: "invite-3", recipientId: candidate.id, fullName: candidate.fullName, email: candidate.email,
  };
  const send = vi.fn(async ({ request }: { request: Request }) => {
    expect(await request.json()).toEqual({ recipientId: candidate.id, offeredRole: "member" });
    return HttpResponse.json({ invitation: sentInvite });
  });
  const cancel = vi.fn(() => new HttpResponse(null, { status: 204 }));
  server.use(
    http.get(apiPath(`${team}/members`), () => HttpResponse.json({ members: [shopOwner] })),
    http.get(apiPath(`${team}/invitations`), () => HttpResponse.json({ invitations: [invite, memberInvite] })),
    http.post(apiPath(`${team}/accounts/search`), () => HttpResponse.json({ accounts: [candidate], page: 1, pageCount: 1 })),
    http.post(apiPath(`${team}/invitations`), send),
    http.delete(apiPath(`${team}/invitations/${memberInvite.id}`), cancel),
  );
  const user = userEvent.setup();
  renderWithRouter(<ProfilePage />, { route: "/profile?tab=shop&view=team" });
  expect(await screen.findByText("Invited as Admin")).toBeVisible();
  expect(screen.queryByRole("button", { name: `Cancel invitation for ${invite.email}` })).toBeNull();
  await user.click(screen.getByRole("button", { name: `Cancel invitation for ${memberInvite.email}` }));
  expect(await screen.findByText("Invitation canceled")).toBeVisible();
  expect(cancel).toHaveBeenCalledOnce();
  await user.click(screen.getByRole("button", { name: "Invite teammate" }));
  const picker = within(screen.getByRole("dialog", { name: "Invite teammate" }));
  await user.type(picker.getByRole("searchbox"), "Baker");
  await user.click(await picker.findByRole("button", { name: "New Baker baker@example.test" }));
  expect(picker.getByRole("radio", { name: "Member" })).toBeChecked();
  expect(picker.queryByRole("radio", { name: "Admin" })).toBeNull();
  await user.click(picker.getByRole("button", { name: "Send invite" }));
  expect(await screen.findByText("Invitation sent to New Baker")).toBeVisible();
  expect(send).toHaveBeenCalledOnce();
});

it("refreshes the roster and pending list when an invitation was already accepted", async () => {
  let accepted = false;
  server.use(
    http.get(apiPath(`${team}/members`), () => HttpResponse.json({ members: accepted ? [
      { id: "membership-dana", fullName: invite.fullName, email: invite.email, role: "admin" },
    ] : [] })),
    http.get(apiPath(`${team}/invitations`), () => HttpResponse.json({ invitations: accepted ? [] : [invite] })),
    http.delete(apiPath(`${team}/invitations/invite-1`), () => {
      accepted = true;
      return HttpResponse.json({ error: { message: "Already resolved" } }, { status: 409 });
    }),
  );
  renderWithRouter(<ProfilePage />, { route: "/profile?tab=shop&view=team" });
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: /cancel invitation/i }));
  expect(await screen.findByText("This invitation is no longer pending.")).toBeInTheDocument();
  expect(screen.getByText("No pending invitations")).toBeInTheDocument();
  expect(within(screen.getByRole("list", { name: "Team members" })).getByText(invite.email)).toBeInTheDocument();
});

it("lets an owner promote and downgrade a teammate in the selected shop", async () => {
  const member = { id: "maya-membership", fullName: "Maya Cohen", email: "maya@example.test", role: "member" };
  server.use(
    http.get(apiPath(`${team}/members`), () => HttpResponse.json({ members: [member] })),
    http.get(apiPath(`${team}/invitations`), () => HttpResponse.json({ invitations: [] })),
    http.patch(apiPath(`${team}/members/${member.id}`), async ({ request }) => {
      expect(request.headers.get("x-shop-id")).toBe("shop-1");
      const { role } = await request.json() as { role: string };
      member.role = role;
      return new HttpResponse(null, { status: 204 });
    }),
  );
  const user = userEvent.setup();
  renderWithRouter(<ProfilePage />, { route: "/profile?tab=shop&view=team" });
  const actions = await screen.findByRole("button", { name: "Actions for Maya Cohen" });
  await user.click(actions);
  await user.click(screen.getByRole("button", { name: "Promote to Admin" }));
  expect(await screen.findByText("Maya Cohen is now an Admin.")).toBeVisible();
  expect(actions.closest("li")).toHaveTextContent("Admin");
  await user.click(actions);
  await user.click(screen.getByRole("button", { name: "Downgrade to Member" }));
  expect(await screen.findByText("Maya Cohen is now a Member.")).toBeVisible();
  expect(actions.closest("li")).toHaveTextContent("Member");
});

it("keeps access when removal is canceled and revokes it after explicit confirmation", async () => {
  const member = { id: "maya-membership", fullName: "Maya Cohen", email: "maya@example.test", role: "admin" };
  let removed = false;
  const remove = vi.fn(({ request }: { request: Request }) => {
    expect(request.headers.get("x-shop-id")).toBe("shop-1");
    removed = true;
    return new HttpResponse(null, { status: 204 });
  });
  server.use(
    http.get(apiPath(`${team}/members`), () => HttpResponse.json({ members: removed ? [] : [member] })),
    http.get(apiPath(`${team}/invitations`), () => HttpResponse.json({ invitations: [] })),
    http.delete(apiPath(`${team}/members/${member.id}`), remove),
  );
  const user = userEvent.setup();
  renderWithRouter(<ProfilePage />, { route: "/profile?tab=shop&view=team" });
  const actions = await screen.findByRole("button", { name: "Actions for Maya Cohen" });
  await user.click(actions);
  await user.click(screen.getByRole("button", { name: "Remove access" }));
  let confirm = await screen.findByRole("dialog", { name: "Remove Maya Cohen?" });
  const cancel = within(confirm).getByRole("button", { name: "Cancel" });
  expect(cancel).toHaveFocus();
  await user.click(cancel);
  expect(actions).toHaveFocus();
  expect(remove).not.toHaveBeenCalled();

  await user.click(actions);
  await user.click(screen.getByRole("button", { name: "Remove access" }));
  confirm = await screen.findByRole("dialog", { name: "Remove Maya Cohen?" });
  await user.click(within(confirm).getByRole("button", { name: "Remove access" }));
  expect(await screen.findByText("Access removed for Maya Cohen.")).toBeVisible();
  expect(screen.getByText("No team members yet")).toBeVisible();
  expect(screen.getByRole("heading", { name: "Team members" })).toHaveFocus();
  expect(remove).toHaveBeenCalledOnce();
});

it("lets Admin remove a Member without exposing role changes or actions on elevated roles", async () => {
  authState.role = "admin";
  authState.permissions = ["team.view", "team.remove_member"];
  const admin = { id: "admin-1", fullName: "Alex Admin", email: "alex@example.test", role: "admin" };
  const member = { id: "member-1", fullName: "Maya Cohen", email: "maya@example.test", role: "member" };
  let removed = false;
  const remove = vi.fn(() => {
    removed = true;
    return new HttpResponse(null, { status: 204 });
  });
  server.use(
    http.get(apiPath(`${team}/members`), () => HttpResponse.json({
      members: removed ? [shopOwner, admin] : [shopOwner, admin, member],
    })),
    http.delete(apiPath(`${team}/members/${member.id}`), remove),
  );
  const user = userEvent.setup();
  renderWithRouter(<ProfilePage />, { route: "/profile?tab=shop&view=team" });
  await user.click(await screen.findByRole("button", { name: "Actions for Maya Cohen" }));
  expect(screen.queryByRole("button", { name: "Actions for Ari Owner" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Actions for Alex Admin" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Promote to Admin" })).toBeNull();
  await user.click(screen.getByRole("button", { name: "Remove access" }));
  const confirm = within(await screen.findByRole("dialog", { name: "Remove Maya Cohen?" }));
  await user.click(confirm.getByRole("button", { name: "Remove access" }));
  expect(await screen.findByText("Access removed for Maya Cohen.")).toBeVisible();
  expect(screen.queryByText(member.email)).toBeNull();
  expect(remove).toHaveBeenCalledOnce();
});
