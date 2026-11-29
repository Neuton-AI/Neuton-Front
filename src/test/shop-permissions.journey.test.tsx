import 'fake-indexeddb/auto';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { expect, it } from 'vitest';
import { RequireAuth } from '@/AppGate';
import { bindRequestScopeCache } from '@/lib/queryClient';
import { DashboardPage } from '@/pages/DashboardPage/DashboardPage';
import { NewOrderPage } from '@/pages/NewOrderPage/NewOrderPage';
import { buildDashboard } from '@/test/factories/analytics.factory';
import { buildShop } from '@/test/factories/shops.factory';
import { apiPath } from '@/test/mocks/handlers/context';
import { server } from '@/test/mocks/server';
import { createTestQueryClient, renderWithRouter } from '@/test/render';

it('switches from Owner to Member safely and fails closed on a legacy session without grants', async () => {
  const ownerShop = buildShop({ id: 'shop-owner', name: 'Owner shop' });
  const memberShop = buildShop({ id: 'shop-member', name: 'Member shop' });
  const legacyShop = buildShop({ id: 'shop-legacy', name: 'Legacy shop' });
  const expires = new Date(Date.now() + 86_400_000).toISOString();
  const traffic: Array<{ path: string; shopId: string | null }> = [];
  const observe = (request: Request) => {
    const shopId = request.headers.get('x-shop-id');
    traffic.push({ path: new URL(request.url).pathname, shopId });
    return shopId;
  };
  server.use(
    http.get(apiPath('/session'), () => HttpResponse.json({
      user: { id: 'journey-user', email: 'journey@example.test', fullName: 'Test User', avatarUrl: null },
      session: { id: 'journey-session', lastActivityAt: new Date().toISOString(),
        idleExpiresAt: expires, absoluteExpiresAt: expires, nextRenewalAt: expires },
      memberships: [
        { shop: ownerShop, role: 'owner', permissions: ['dashboard.view_financials', 'orders.view', 'inventory.view'] },
        { shop: memberShop, role: 'member', permissions: ['orders.view', 'inventory.view'] },
        { shop: legacyShop, role: 'owner' },
      ],
    })),
    http.get(apiPath('/analytics/dashboard'), ({ request }) => {
      if (observe(request) === ownerShop.id) return HttpResponse.json(buildDashboard());
      return HttpResponse.json({ error: { code: 'FORBIDDEN', message: 'Forbidden' } }, { status: 403 });
    }),
    http.get(apiPath('/analytics/recent-orders'), ({ request }) => {
      const shopId = observe(request);
      const customerName = shopId === ownerShop.id ? 'Owner customer' : 'Member customer';
      return HttpResponse.json({ orders: [
        { id: 'order-1', orderNumber: 8, customerName, totalAmount: '96.00', status: 'processing' },
      ] });
    }),
    http.get(apiPath('/analytics/low-stock'), ({ request }) => {
      observe(request);
      return HttpResponse.json({ lowStock: [] });
    }),
    http.get(apiPath('/recipes'), ({ request }) => {
      observe(request);
      return HttpResponse.json({ recipes: [] });
    }),
  );

  const queryClient = createTestQueryClient();
  const stopListening = bindRequestScopeCache(queryClient);
  const user = userEvent.setup();
  try {
    const dashboard = renderWithRouter(<RequireAuth><DashboardPage /></RequireAuth>, { queryClient, route: '/dashboard' });

    const profit = await screen.findByRole('region', { name: 'Net profit' }, { timeout: 5_000 });
    expect(await within(profit).findByText('$11.00', {}, { timeout: 5_000 })).toBeVisible();
    expect(await screen.findByRole('link', { name: /Owner customer/ }, { timeout: 5_000 })).toBeVisible();

    await user.selectOptions(screen.getByRole('combobox', { name: 'Active shop' }), memberShop.id);
    const recentOrder = await screen.findByRole('link', { name: /Member customer/ }, { timeout: 5_000 });
    expect(within(recentOrder).getByText('$96.00')).toBeVisible();
    expect(screen.queryByRole('link', { name: /Owner customer/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Net profit' })).not.toBeInTheDocument();
    expect(traffic.filter(({ shopId }) => shopId === memberShop.id).map(({ path }) => path).sort())
      .toEqual(['/api/v1/analytics/low-stock', '/api/v1/analytics/recent-orders']);

    await user.selectOptions(screen.getByRole('combobox', { name: 'Active shop' }), legacyShop.id);
    expect(screen.queryByRole('region', { name: 'Net profit' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Member customer/ })).not.toBeInTheDocument();
    dashboard.unmount();
    renderWithRouter(<RequireAuth><NewOrderPage /></RequireAuth>, { queryClient, route: '/orders/new' });
    expect(await screen.findByText(
      'You don’t have permission to create orders in this shop.', {}, { timeout: 5_000 },
    )).toBeVisible();
    expect(traffic.some(({ shopId }) => shopId === legacyShop.id)).toBe(false);
  } finally {
    stopListening();
    localStorage.clear();
  }
}, 20_000);
