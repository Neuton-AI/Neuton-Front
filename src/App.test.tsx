import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Route, Routes, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type * as authModule from '@/features/auth/auth'
import { renderWithRouter } from '@/test/render'

const authState: {
  session: { user: { id: string } } | null
  loading: boolean
  unavailable: boolean
  activeShopId: string | null
  memberships: { shopId: string }[]
} = vi.hoisted(() => ({
  session: null,
  loading: false,
  unavailable: false,
  activeShopId: null,
  memberships: [],
}))

const authActions = vi.hoisted(() => ({
  signIn: vi.fn(() => Promise.resolve(undefined)),
  signUp: vi.fn(() => Promise.resolve(undefined)),
  googleSignInAvailable: vi.fn(() => Promise.resolve(false)),
}))

vi.mock('@/features/auth/auth', async (importOriginal) => ({
  ...(await importOriginal<typeof authModule>()),
  ...authActions,
  useShopMemberships: () => ({
    activeShopId: authState.activeShopId,
    memberships: authState.memberships,
  }),
  useAuth: () => ({
    session: authState.session,
    loading: authState.loading,
    unavailable: authState.unavailable,
    user: authState.session?.user ?? null,
    userId: null,
  }),
}))

vi.mock('@/pages/DashboardPage/DashboardPage', () => ({
  DashboardPage: () => <h1>Dashboard</h1>,
}))
vi.mock('@/pages/CatalogPage/CatalogPage', () => ({
  CatalogPage: () => <h1>Catalog</h1>,
}))
vi.mock('@/pages/OrdersPage/OrdersPage', () => ({
  OrdersPage: () => <h1>Orders</h1>,
}))
vi.mock('@/pages/NewOrderPage/NewOrderPage', () => ({
  NewOrderPage: () => <h1>New order</h1>,
}))
vi.mock('@/pages/NotFoundPage/NotFoundPage', () => ({
  NotFoundPage: () => <h1>Page not found</h1>,
}))
vi.mock('@/pages/OrderDetailPage/OrderDetailPage', () => ({
  OrderDetailPage: () => <h1>Order detail</h1>,
}))
vi.mock('@/pages/SettingsPage/SettingsHubPage', () => ({
  SettingsHubPage: () => <h1>Settings</h1>,
}))
vi.mock('@/pages/SettingsPage/components/ShopSettingsPage', () => ({
  ShopSettingsPage: () => <h1>Shop &amp; pricing</h1>,
}))
vi.mock('@/pages/SettingsPage/components/ShopTeamPage', () => ({
  ShopTeamPage: () => <h1>Team</h1>,
}))
vi.mock('@/pages/SettingsPage/components/PlanBillingPage', () => ({
  PlanBillingPage: () => <h1>Plan &amp; billing</h1>,
}))
vi.mock('@/pages/SettingsPage/components/SecuritySettingsPage', () => ({
  SecuritySettingsPage: () => <h1>Sign-in &amp; security</h1>,
}))
vi.mock('@/pages/ShopInvitesPage/ShopInvitesPage', () => ({
  ShopInvitesPage: () => <h1>Shop invitations</h1>,
}))
vi.mock('@/pages/CapturePage/CapturePage', () => ({
  CapturePage: () => <h1>Capture</h1>,
}))
vi.mock('@/pages/RecipeDetailPage/RecipeDetailPage', () => ({
  RecipeDetailPage: () => <h1>Recipe detail</h1>,
}))
vi.mock('@/pages/ReceiptDetailPage/ReceiptDetailPage', () => ({
  ReceiptDetailPage: () => <h1>Receipt detail</h1>,
}))

const { App } = await import('@/App')

const WhereAmI = () => {
  const { pathname, search, hash } = useLocation()
  return <output data-testid="where">{`${pathname}${search}${hash}`}</output>
}

function renderApp(route: string) {
  return renderWithRouter(
    <>
      <Routes>
        <Route path="*" element={<App />} />
      </Routes>
      <WhereAmI />
    </>,
    { route },
  )
}

beforeEach(() => {
  authState.session = null
  authState.loading = false
  authState.unavailable = false
  authState.activeShopId = null
  authState.memberships = []
})

describe('RequireAuth', () => {
  it('exits a shop detail route when the signed-in account loses the selected shop', async () => {
    authState.session = { user: { id: 'u1' } }
    authState.activeShopId = 'old-shop'
    authState.memberships = [{ shopId: 'old-shop' }, { shopId: 'other-shop' }]
    const app = () => (
      <>
        <App />
        <WhereAmI />
      </>
    )
    const view = renderWithRouter(app(), { route: '/orders/o-123' })
    expect(
      await screen.findByRole('heading', { name: 'Order detail' }),
    ).toBeVisible()
    authState.activeShopId = 'other-shop'
    authState.memberships.shift()
    view.rerender(app())
    expect(
      await screen.findByRole('heading', { name: 'Dashboard' }),
    ).toBeVisible()
    expect(screen.getByTestId('where')).toHaveTextContent('/dashboard')
  })

  it('waits on the loader instead of redirecting while the session resolves', () => {
    authState.loading = true
    authState.session = { user: { id: 'u1' } }

    renderApp('/dashboard')

    expect(screen.getByRole('status')).toBeInTheDocument()
    expect(screen.getByTestId('where')).toHaveTextContent('/dashboard')
    expect(screen.queryByRole('heading', { name: 'Dashboard' })).toBeNull()
  })

  it.each([false, true])(
    'shows sign-in from a protected route with no session (unavailable: %s)',
    async (unavailable) => {
      authState.unavailable = unavailable

      renderApp('/orders/o-123?tab=items#details')

      await screen.findByRole('heading', { name: 'Welcome back' })
      expect(screen.getByTestId('where')).toHaveTextContent('/signin')
      expect(screen.queryByRole('heading', { name: 'Order detail' })).toBeNull()
    },
  )

  it('shows the landing page when the root session check is unavailable', async () => {
    authState.unavailable = true

    renderApp('/')

    await screen.findByRole('heading', {
      name: 'Just upload. Neuton takes care of the numbers.',
    })
    expect(screen.getByTestId('where')).toHaveTextContent(/^\/$/)
  })

  it('leaves the sign-in route reachable without a session', async () => {
    authState.session = null

    renderApp('/signin')

    await screen.findByRole('heading', { name: 'Welcome back' })
    expect(screen.getByTestId('where')).toHaveTextContent('/signin')
  })
})

describe('the /error route', () => {
  it.each([false, true])(
    'shows the error screen (signed in: %s)',
    async (signedIn) => {
      authState.session = signedIn ? { user: { id: 'u1' } } : null
      authState.loading = !signedIn

      renderApp('/error')

      expect(
        await screen.findByRole('heading', { name: 'Something went wrong' }),
      ).toBeInTheDocument()
      expect(screen.getByTestId('where')).toHaveTextContent('/error')
    },
  )
})

describe('routing', () => {
  beforeEach(() => {
    authState.session = { user: { id: 'u1' } }
  })

  it('renders the dashboard for a signed-in visitor', async () => {
    renderApp('/dashboard')

    expect(
      await screen.findByRole('heading', { name: 'Dashboard' }),
    ).toBeInTheDocument()
  })

  it.each([
    ['/catalog', 'Catalog'],
    ['/orders', 'Orders'],
    ['/settings', 'Settings'],
    ['/settings/shop', 'Shop & pricing'],
    ['/settings/team', 'Team'],
    ['/settings/plan', 'Plan & billing'],
    ['/settings/invites', 'Shop invitations'],
    ['/settings/security', 'Sign-in & security'],
    ['/capture', 'Capture'],
    ['/orders/new', 'New order'],
  ])('routes %s to its page', async (route, heading) => {
    renderApp(route)

    expect(
      await screen.findByRole('heading', { name: heading }),
    ).toBeInTheDocument()
    expect(screen.getByTestId('where')).toHaveTextContent(route)
  })

  it('renders not-found for removed /profile route', async () => {
    renderApp('/profile')

    expect(
      await screen.findByRole('heading', { name: 'Page not found' }),
    ).toBeInTheDocument()
    expect(screen.getByTestId('where')).toHaveTextContent('/profile')
  })

  it.each([
    ['/settings', 'Settings'],
    ['/settings/invites', 'Shop invitations'],
    ['/settings/security', 'Sign-in & security'],
  ])(
    'keeps the account on %s when the active shop is removed',
    async (route, heading) => {
      authState.activeShopId = 'old-shop'
      authState.memberships = [{ shopId: 'old-shop' }]
      const app = () => (
        <>
          <App />
          <WhereAmI />
        </>
      )
      const view = renderWithRouter(app(), { route })
      expect(
        await screen.findByRole('heading', { name: heading }),
      ).toBeVisible()
      authState.activeShopId = null
      authState.memberships = []
      view.rerender(app())
      expect(
        await screen.findByRole('heading', { name: heading }),
      ).toBeVisible()
      expect(screen.getByTestId('where')).toHaveTextContent(route)
    },
  )

  it.each([
    ['/orders/o-1', 'Order detail'],
    ['/catalog/recipes/r-1', 'Recipe detail'],
    ['/catalog/receipts/rc-1', 'Receipt detail'],
  ])('routes the deep link %s to its detail sheet', async (route, heading) => {
    renderApp(route)

    expect(
      await screen.findByRole('heading', { name: heading }),
    ).toBeInTheDocument()
  })

  it('shows the not-found page for an unknown private route without redirecting', async () => {
    renderApp('/nope/does-not-exist')

    expect(
      await screen.findByRole('heading', { name: 'Page not found' }),
    ).toBeInTheDocument()
    expect(screen.getByTestId('where')).toHaveTextContent(
      '/nope/does-not-exist',
    )
    expect(screen.queryByRole('heading', { name: 'Dashboard' })).toBeNull()
  })

  it('sends the root path to the dashboard when signed in', async () => {
    renderApp('/')

    await waitFor(() =>
      expect(screen.getByTestId('where')).toHaveTextContent('/dashboard'),
    )
  })

  it('renders the landing page on the root path when signed out', async () => {
    authState.session = null

    renderApp('/')

    expect(screen.getByTestId('where')).toHaveTextContent('/')
    expect(
      await screen.findByRole('heading', {
        name: 'Just upload. Neuton takes care of the numbers.',
      }),
    ).toBeInTheDocument()
  })

  it('renders the public landing page on / while the session is still loading', () => {
    authState.loading = true
    authState.session = null

    renderApp('/')

    expect(screen.getByTestId('where')).toHaveTextContent('/')
    expect(
      screen.getByRole('heading', {
        name: 'Just upload. Neuton takes care of the numbers.',
      }),
    ).toBeInTheDocument()
    expect(screen.queryByText('Loading')).toBeNull()
  })

  it('renders pricing on /#pricing while the session is still loading', () => {
    authState.loading = true
    authState.session = null

    renderApp('/#pricing')

    expect(screen.getByTestId('where')).toHaveTextContent('/#pricing')
    expect(
      screen.getByRole('heading', {
        name: 'Start free. Upgrade when you need more.',
      }),
    ).toBeInTheDocument()
    expect(screen.queryByText('Loading')).toBeNull()
  })

  it('renders the landing page on /landing', async () => {
    renderApp('/landing')

    expect(screen.getByTestId('where')).toHaveTextContent('/landing')
    expect(
      await screen.findByRole('heading', {
        name: 'Just upload. Neuton takes care of the numbers.',
      }),
    ).toBeInTheDocument()
  })
})

describe('deep-link round trip', () => {
  beforeEach(() => {
    authState.session = null
    authActions.signIn.mockClear()
  })

  it('returns to a protected deep link after signing in', async () => {
    const user = userEvent.setup()

    authActions.signIn.mockImplementationOnce(() => {
      authState.session = { user: { id: 'u1' } }
      return Promise.resolve(undefined)
    })

    renderApp('/orders/o-123?tab=items#details')

    await screen.findByRole('heading', { name: 'Welcome back' })
    expect(screen.getByTestId('where')).toHaveTextContent('/signin')
    await user.type(screen.getByLabelText('Email'), 'testtest@gmail.com')
    await user.type(screen.getByLabelText('Password'), 'testTest')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))

    await waitFor(() =>
      expect(screen.getByTestId('where')).toHaveTextContent(
        '/orders/o-123?tab=items#details',
      ),
    )
  })
})

vi.mock('@/features/sync/SyncStatus', () => ({ SyncStatus: () => null }))
