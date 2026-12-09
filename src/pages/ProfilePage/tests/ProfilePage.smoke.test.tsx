import { authState, resetAuth } from "@/test/auth";
import { apiPath } from "@/test/mocks/handlers/context";
import { server } from "@/test/mocks/server";
import { renderWithRouter } from "@/test/render";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { beforeEach, expect, it, vi } from "vitest";
import { ProfilePage } from "../ProfilePage";
import * as checkout from '@/features/billing/checkout';
vi.mock(
  "@/features/auth/auth",
  async () => (await import("@/test/auth")).authMock,
);
beforeEach(resetAuth);

it("sends the default and changed country to the shop API and keeps the selection after failure", async () => {
  authState.hasMembership = false;
  authState.activeShopId = null;
  const payloads: unknown[] = [];
  server.use(http.post(apiPath("/shops"), async ({ request }) => {
    payloads.push(await request.json());
    return HttpResponse.json({ error: { code: "REQUEST_ERROR", message: "Please try again" } }, { status: 422 });
  }));
  const user = userEvent.setup();
  renderWithRouter(<ProfilePage />);
  await user.type(screen.getByRole("textbox", { name: "Shop name" }), "Bakery");
  const submit = screen.getByRole("button", { name: "Create shop" });
  await user.click(submit);
  await screen.findByText("Please try again");

  const country = screen.getByRole("button", { name: "Country" });
  await user.click(country);
  await user.type(screen.getByRole("combobox"), "Spain");
  await user.click(screen.getByRole("option", { name: "Spain" }));
  await user.click(submit);
  await waitFor(() => expect(payloads).toEqual([
    { name: "Bakery", countryCode: "US" },
    { name: "Bakery", countryCode: "ES" },
  ]));
  await screen.findByText("Please try again");
  expect(country).toHaveTextContent("Spain");
  expect(country).toBeEnabled();
});

it('requires confirmation of the Paddle quote and preserves usage until Team is activated', async () => {
  let state = 'idle';
  const preview = vi.fn(() => HttpResponse.json({
    id: 'quote-a', dueNow: 6315, nextTotal: 9253, recurringTotal: 9253, currency: 'USD',
    renewsAt: '2027-01-01T00:00:00Z', expiresAt: '2027-01-01T00:00:00Z',
  }));
  const confirm = vi.fn(async ({ request }: { request: Request }) => {
    expect(await request.json()).toEqual({ id: 'quote-a' });
    expect(request.headers.get('x-shop-id')).toBe('shop-1');
    state = 'confirming';
    return HttpResponse.json({ status: state });
  });
  server.use(
    http.get(apiPath('/billing/usage'), () => HttpResponse.json({
      plan: state === 'done' ? 'team' : 'solo', canManageBilling: true,
      recipes: { used: 3, reserved: 0, limit: state === 'done' ? 200 : 10 },
      receipts: { used: 4, reserved: 0, limit: state === 'done' ? 100 : 25, resetsAt: '2027-01-01T00:00:00Z' },
      upgrade: state === 'done' ? undefined : { available: state === 'idle', status: state },
      portal: { cancellationAt: null, paymentReviewAt: null },
    })),
    http.post(apiPath('/billing/upgrade/preview'), preview),
    http.post(apiPath('/billing/upgrade'), confirm),
  );
  const user = userEvent.setup();
  renderWithRouter(<ProfilePage />, { route: '/profile?tab=shop&view=plan' });
  await user.click(await screen.findByRole('button', { name: 'Preview Team upgrade' }));
  const dialog = await screen.findByRole('dialog', { name: 'Upgrade to Team?' });
  expect(within(dialog).getByText('$63.15')).toBeVisible();
  expect(within(dialog).getByText('$92.53')).toBeVisible();
  expect(confirm).not.toHaveBeenCalled();
  await user.click(within(dialog).getByRole('button', { name: 'Confirm upgrade' }));
  expect(await screen.findByText(/verifying your upgrade payment/i)).toBeVisible();
  const receipts = screen.getByRole('meter', { name: 'Receipts this month' });
  expect(receipts).toHaveAttribute('max', '25');
  expect(receipts).toHaveAttribute('value', '4');
  expect(screen.getAllByRole('region', { name: 'Upgrade to Team' })).toHaveLength(1);
  state = 'done';
  await user.click(screen.getByRole('button', { name: 'Refresh usage' }));
  expect(await screen.findByText('Team')).toBeVisible();
  expect(receipts).toHaveAttribute('max', '100');
  expect(receipts).toHaveAttribute('value', '4');
  expect(screen.queryByRole('region', { name: 'Upgrade to Team' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Open Paddle billing portal' })).toBeVisible();
});

it('requires confirmation to schedule Solo and keeps existing Team capacity while the change is pending', async () => {
  const effectiveAt = '2027-01-01T00:00:00Z';
  let status = 'available';
  const schedule = vi.fn(async ({ request }: { request: Request }) => {
    expect(request.headers.get('x-shop-id')).toBe('shop-1');
    expect(await request.json()).toEqual({ effectiveAt });
    status = 'scheduled';
    return HttpResponse.json({ status, effectiveAt });
  });
  server.use(
    http.get(apiPath('/billing/usage'), () => HttpResponse.json({
      plan: 'team', canManageBilling: true, recipes: { used: 35, reserved: 0, limit: 200 },
      receipts: { used: 4, reserved: 0, limit: 100, resetsAt: effectiveAt },
      downgrade: { status, effectiveAt },
      portal: { cancellationAt: null, paymentReviewAt: null },
    })),
    http.post(apiPath('/billing/downgrade'), schedule),
  );
  const user = userEvent.setup();
  renderWithRouter(<ProfilePage />, { route: '/profile?tab=shop&view=plan' });
  await user.click(await screen.findByRole('button', { name: 'Switch to Solo' }));
  const dialog = await screen.findByRole('dialog', { name: 'Switch to Solo?' });
  expect(within(dialog).getByText(/existing recipes stay accessible/i)).toBeVisible();
  expect(schedule).not.toHaveBeenCalled();
  await user.click(within(dialog).getByRole('button', { name: 'Schedule switch' }));
  expect(await screen.findByText(/your shop switches to solo on/i)).toBeVisible();
  expect(screen.getByRole('meter', { name: 'Recipes' })).toHaveAttribute('value', '35');
  expect(screen.getByRole('meter', { name: 'Recipes' })).toHaveAttribute('max', '200');
  expect(schedule).toHaveBeenCalledTimes(1);
  status = 'conflict';
  await user.click(screen.getByRole('button', { name: 'Refresh usage' }));
  expect(await screen.findByText(/your cancellation takes precedence/i)).toBeVisible();
  expect(screen.getByRole('button', { name: 'Open Paddle billing portal' })).toBeVisible();
});

it('opens the shop-scoped portal on demand and shows the scheduled end of paid access', async () => {
  const session = vi.fn(({ request }: { request: Request }) => {
    expect(request.headers.get('x-shop-id')).toBe('shop-1');
    return new HttpResponse(null, { status: 503 });
  });
  server.use(
    http.get(apiPath('/billing/usage'), () => HttpResponse.json({
      plan: 'solo', canManageBilling: true, recipes: { used: 0, reserved: 0, limit: 10 },
      receipts: { used: 0, reserved: 0, limit: 25, resetsAt: '2027-01-01T00:00:00Z' },
      portal: { cancellationAt: '2027-01-01T00:00:00Z', paymentReviewAt: null },
    })),
    http.post(apiPath('/billing/portal'), session),
  );
  const user = userEvent.setup();
  renderWithRouter(<ProfilePage />, { route: '/profile?tab=shop&view=plan' });
  const openPortal = await screen.findByRole('button', { name: 'Open Paddle billing portal' });
  expect(screen.getByText(/your paid plan ends/i)).toBeVisible();
  expect(screen.getByRole('meter', { name: 'Receipts this month' })).toHaveAttribute('max', '25');
  expect(session).not.toHaveBeenCalled();
  await user.click(openPortal);
  expect(await screen.findByText('Could not open the Paddle billing portal. Try again.')).toBeVisible();
  expect(session).toHaveBeenCalledTimes(1);
});

it('shows the renewal deadline, keeps usage on Free after expiry, and clears recovery after payment', async () => {
  const deadline = '2027-01-08T00:00:00Z';
  let state: 'grace' | 'expired' | 'recovered' = 'grace';
  const payment = vi.fn(async ({ request }: { request: Request }) => {
    expect(request.headers.get('x-shop-id')).toBe('shop-1');
    expect(await request.json()).toEqual({ destination: 'payment' });
    return new HttpResponse(null, { status: 503 });
  });
  server.use(
    http.get(apiPath('/billing/usage'), () => HttpResponse.json({
      plan: state === 'expired' ? 'free' : 'solo', canManageBilling: true,
      recipes: { used: 2, reserved: 0, limit: state === 'expired' ? 5 : 10 },
      receipts: { used: 4, reserved: 0, limit: state === 'expired' ? 10 : 25, resetsAt: '2027-02-01T00:00:00Z' },
      portal: { cancellationAt: null, paymentReviewAt: state === 'recovered' ? null : deadline },
    })),
    http.post(apiPath('/billing/portal'), payment),
  );
  const user = userEvent.setup();
  renderWithRouter(<ProfilePage />, { route: '/profile?tab=shop&view=plan' });
  expect(await screen.findByText(/renewal payment failed.*update your payment method by/i)).toBeVisible();
  const receipts = screen.getByRole('meter', { name: 'Receipts this month' });
  expect(receipts).toHaveAttribute('max', '25');

  state = 'expired';
  await user.click(screen.getByRole('button', { name: 'Refresh usage' }));
  expect(await screen.findByText(/grace period ended.*shop is on free/i)).toBeVisible();
  expect(receipts).toHaveAttribute('max', '10');
  expect(receipts).toHaveAttribute('value', '4');
  await user.click(screen.getByRole('button', { name: 'Update payment method' }));
  expect(await screen.findByText('Could not open the Paddle billing portal. Try again.')).toBeVisible();
  expect(payment).toHaveBeenCalledTimes(1);

  state = 'recovered';
  await user.click(screen.getByRole('button', { name: 'Refresh usage' }));
  expect(await screen.findByText('Solo')).toBeVisible();
  expect(receipts).toHaveAttribute('max', '25');
  expect(screen.queryByRole('button', { name: 'Update payment method' })).toBeNull();
});

it('opens the server transaction and keeps Free until the usage API confirms a paid plan', async () => {
  let plan = 'free';
  const getUsage = () => HttpResponse.json({
    plan, canManageBilling: true, recipes: { used: 0, reserved: 0, limit: 5 },
    receipts: { used: 0, reserved: 0, limit: 10, resetsAt: '2027-01-01T00:00:00Z' },
    checkout: { availablePlans: plan === 'free' ? ['solo', 'team'] : [], open: null },
  });
  server.use(http.get(apiPath('/billing/usage'), getUsage));
  const start = vi.spyOn(checkout, 'requestCheckout').mockResolvedValueOnce({
    status: 'ready', transactionId: 'txn_fixture', environment: 'sandbox', clientToken: 'test_fixture',
  }).mockResolvedValue({ status: 'pending' });
  const open = vi.fn();
  const load = vi.spyOn(checkout, 'loadCheckout').mockImplementation(async (_result, handle) => {
    open.mockImplementation(() => handle({ name: 'checkout.completed' } as Parameters<typeof handle>[0]));
    return { Checkout: { open, close: vi.fn() } } as unknown as Awaited<ReturnType<typeof checkout.loadCheckout>>;
  });
  try {
    const user = userEvent.setup();
    renderWithRouter(<ProfilePage />, { route: '/profile?tab=shop&view=plan' });
    await user.click(await screen.findByRole('button', { name: 'Choose Solo' }));
    expect(open).toHaveBeenCalledWith({ transactionId: 'txn_fixture', settings: { displayMode: 'overlay', allowLogout: false } });
    expect(start.mock.calls[0]?.[2]).toBe('testtest@gmail.com');
    await waitFor(() => expect(start.mock.calls[1]?.[3]).toBe(true));
    expect(await screen.findByText(/waiting for paddle to confirm/i)).toBeVisible();
    expect(screen.getByText('Free')).toBeVisible();
    plan = 'solo';
    await user.click(screen.getByRole('button', { name: 'Refresh usage' }));
    expect(await screen.findByText('Solo')).toBeVisible();
    expect(screen.queryByText(/waiting for paddle/i)).toBeNull();
  } finally {
    start.mockRestore();
    load.mockRestore();
  }
});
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
    { error: { code: "INTERNAL_ERROR", message: "Settings unavailable" } }, { status: 500 },
  )));
  renderWithRouter(<ProfilePage />, { route: "/profile?tab=shop" });
  expect(await screen.findByText("Settings unavailable")).toBeVisible();
  expect(screen.getByRole("link", { name: "Team" })).toBeVisible();
});

it.each([
  { plan: 'free', label: 'Free', owner: false, recipes: { used: 5, limit: 5 }, receipts: { used: 2, limit: 10 } },
  { plan: 'solo', label: 'Solo', owner: true, recipes: { used: 4, limit: 10 }, receipts: { used: 25, limit: 25 } },
])('shows separate quota states for the $label plan', async ({ plan, label, owner, recipes, receipts }) => {
  authState.role = owner ? 'owner' : 'member';
  let receiptCount = receipts.used;
  const usage = vi.fn(({ request }: { request: Request }) => {
    expect(request.headers.get('x-shop-id')).toBe('shop-1');
    return HttpResponse.json({ plan, canManageBilling: owner, recipes: { ...recipes, reserved: 0 },
      receipts: { ...receipts, used: receiptCount, reserved: 0, resetsAt: '2027-01-01T05:00:00.000Z' } });
  });
  server.use(http.get(apiPath('/billing/usage'), usage));
  const user = userEvent.setup();
  renderWithRouter(<ProfilePage />, { route: '/profile?tab=shop' });
  await user.click(screen.getByRole('link', { name: 'Plan & usage' }));
  expect(await screen.findByText(label)).toBeVisible();
  const recipeMeter = screen.getByRole('meter', { name: 'Recipes' });
  expect(recipeMeter).toHaveAttribute('value', String(recipes.used));
  const receiptMeter = screen.getByRole('meter', { name: 'Receipts this month' });
  expect(receiptMeter).toHaveAttribute('value', String(receipts.used));
  expect(within(screen.getByRole('list', { name: 'Capacity limits' })).getAllByText('At limit')).toHaveLength(1);
  expect(screen.getByText(/resets/i)).toBeVisible();
  if (owner) {
    expect(screen.queryByText(/ask the shop owner/i)).toBeNull();
    expect(screen.getByRole('link', { name: 'Paddle refund policy' })).toHaveAttribute(
      'href', 'https://www.paddle.com/legal/refund-policy');
    expect(screen.getByRole('list', { name: 'Tax treatment' })).toHaveTextContent('final total before payment');
  } else {
    expect(screen.getByText(/ask the shop owner/i)).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Open Paddle billing portal' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Paddle refund policy' })).toBeNull();
  }
  receiptCount = receipts.used - 1;
  await user.click(screen.getByRole('button', { name: 'Refresh usage' }));
  await waitFor(() => expect(receiptMeter).toHaveAttribute('value', String(receiptCount)));
  expect(usage).toHaveBeenCalledTimes(2);
});
