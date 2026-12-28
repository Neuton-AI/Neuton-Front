import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  DashboardPeriod,
  DashboardSummary,
} from '@/features/analytics/types'
import { DashboardPage } from '@/pages/DashboardPage/DashboardPage'
import { renderWithRouter } from '@/test/render'

const auth = vi.hoisted(() => ({
  role: 'owner',
  shopId: 'shop-1',
  shopLoading: false,
}))

vi.mock('@/features/auth/auth', () => ({
  useAuth: () => ({
    user: { id: 'u1' },
    userId: 'test-userId',
    loading: false,
  }),
  useShopMemberships: () => ({
    memberships: [
      {
        shopId: auth.shopId,
        role: auth.role,
        shops: { id: auth.shopId, name: 'testShop', currency: 'USD' },
      },
    ],
    activeShopId: auth.shopId,
    loading: auth.shopLoading,
    hasPermission: (grant: string) =>
      !auth.shopLoading &&
      (grant === 'orders.view' ||
        grant === 'inventory.view' ||
        (auth.role === 'owner' && grant === 'dashboard.view_financials')),
    error: null,
    setActiveShopId: vi.fn(),
  }),
  useCurrentShop: () => ({
    id: auth.shopId,
    name: 'testShop',
    currency: 'USD',
  }),
}))

const GRAPH = [
  { date: '2026-03-01', revenue: 40, expenses: 10, netProfit: 30 },
  { date: '2026-03-02', revenue: 60, expenses: 20, netProfit: 40 },
  { date: '2026-03-03', revenue: 25, expenses: 5, netProfit: 20 },
]

function summary(
  period: DashboardPeriod,
  graph: DashboardSummary['graph'] = GRAPH,
  trend: DashboardSummary['trend'] = {
    revenuePercent: 12,
    profitPercent: 8,
    expensesPercent: -4,
  },
): DashboardSummary {
  return {
    period,
    range: { from: '2026-03-01', to: '2026-03-03' },
    summary: {
      revenue: 125,
      expenses: 35,
      deliveryFees: 0,
      productionCost: 0,
      netProfit: 90,
      orderCount: 3,
      profitMarginPercent: 72,
    },
    trend,
    graph,
    topItem: {
      recipeId: 'r1',
      name: 'Brownies',
      imageUrl: null,
      unitsSold: 3,
      revenue: 125,
      netProfit: 90,
    },
    orderProfitability: { average: 30, median: 30, sampleSize: 3 },
    lowStock: [],
  }
}

function plottedHeights(chart: Element): number[] {
  const line = chart.querySelector('path[stroke]')
  if (line === null) throw new Error('profit chart line not rendered')
  const numbers = (line.getAttribute('d') ?? '')
    .replaceAll('M', ' ')
    .replaceAll('L', ' ')
    .split(/\s+/)
    .filter(Boolean)
    .map(Number)
  return numbers.filter((_, index) => index % 2 === 1)
}

function dashboardPeriod(url: string): DashboardPeriod {
  const period = new URL(url, window.location.origin).searchParams.get('period')
  if (
    period === '7d' ||
    period === '30d' ||
    period === '90d' ||
    period === '12m'
  ) {
    return period
  }
  throw new Error(`Unexpected dashboard period: ${String(period)}`)
}

function stubDashboard(
  graph: DashboardSummary['graph'] = GRAPH,
  trend?: DashboardSummary['trend'],
) {
  const fetchMock =
    vi.fn<
      (url: string) => Promise<{
        ok: boolean
        status: number
        text: () => Promise<string>
      }>
    >()
  fetchMock.mockImplementation((url) => {
    const period = dashboardPeriod(url)
    return Promise.resolve({
      ok: true,
      status: 200,
      text: () =>
        Promise.resolve(JSON.stringify(summary(period, graph, trend))),
    })
  })
  vi.stubGlobal('fetch', fetchMock)
}

async function renderDashboard() {
  const view = renderWithRouter(<DashboardPage />)
  await screen.findByText('$125.00')
  return view
}

async function showPeriod(tab: '7D' | '30D' | '90D' | '1Y', buckets: number) {
  const user = userEvent.setup()
  await user.click(screen.getByRole('button', { name: tab }))
  const chart = screen.getByRole('img', { name: /net profit/i })
  await waitFor(() => {
    expect(plottedHeights(chart)).toHaveLength(buckets)
  })
  return chart
}

beforeEach(() => {
  Object.assign(auth, { role: 'owner', shopId: 'shop-1', shopLoading: false })
  stubDashboard()
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('DashboardPage profit chart', () => {
  it.each(['7D', '30D', '90D', '1Y'] as const)(
    'labels revenue and expense figures with the selected %s period',
    async (tab) => {
      await renderDashboard()
      await userEvent.setup().click(screen.getByRole('button', { name: tab }))
      expect(
        await screen.findByText(`Gross income · ${tab}`),
      ).toBeInTheDocument()
      expect(screen.getByText(`Operational · ${tab}`)).toBeInTheDocument()
    },
  )

  it.each([
    ['7D', 7],
    ['30D', 30],
    ['90D', 13],
    ['1Y', 12],
  ] as const)('plots one bucket per %s tick', async (tab, buckets) => {
    await renderDashboard()
    await showPeriod(tab, buckets)
  })

  it.each(['7D', '30D', '90D'] as const)(
    'renders real values on %s, not a dead flat line',
    async (tab) => {
      await renderDashboard()
      const chart = await showPeriod(
        tab,
        tab === '7D' ? 7 : tab === '30D' ? 30 : 13,
      )

      expect(new Set(plottedHeights(chart)).size).toBeGreaterThan(1)
    },
  )

  it.each([
    ['7D', '$20.00'],
    ['30D', '$20.00'],
    ['90D', '$60.00'],
    ['1Y', '$90.00'],
  ] as const)(
    'reads %s as ending on its real bucket value',
    async (tab, latest) => {
      await renderDashboard()
      await userEvent.setup().click(screen.getByRole('button', { name: tab }))

      await screen.findByRole('img', {
        name: `Daily net profit, latest ${latest}`,
      })
    },
  )

  it('keeps the four period toggles wired to the chart', async () => {
    await renderDashboard()

    const tabs = within(
      screen.getByRole('region', { name: 'Net profit' }),
    ).getAllByRole('button')
    expect(tabs.map((tab) => tab.textContent)).toEqual([
      '7D',
      '30D',
      '90D',
      '1Y',
    ])
  })

  it('falls back to the empty-state copy when the shop had no orders', async () => {
    stubDashboard([])
    renderWithRouter(<DashboardPage />)

    expect(
      await screen.findByText('No orders in this period yet'),
    ).toBeInTheDocument()
    expect(screen.queryByRole('img', { name: /net profit/i })).toBeNull()
  })
})

describe('DashboardPage net profit trend badge', () => {
  it('renders a single plus sign for a positive trend', async () => {
    stubDashboard(GRAPH, {
      revenuePercent: 12,
      profitPercent: 100,
      expensesPercent: -4,
    })
    renderWithRouter(<DashboardPage />)

    const badge = await within(
      screen.getByRole('region', { name: 'Net profit' }),
    ).findByText('+100.0%')
    expect(badge).toBeInTheDocument()
    expect(badge.textContent).not.toContain('++')
  })

  it('renders a negative trend with a single minus sign', async () => {
    stubDashboard(GRAPH, {
      revenuePercent: 12,
      profitPercent: -15.5,
      expensesPercent: -4,
    })
    renderWithRouter(<DashboardPage />)

    expect(
      await within(
        screen.getByRole('region', { name: 'Net profit' }),
      ).findByText('-15.5%'),
    ).toBeInTheDocument()
  })

  it('renders a neutral trend without any sign', async () => {
    stubDashboard(GRAPH, {
      revenuePercent: 12,
      profitPercent: 0,
      expensesPercent: -4,
    })
    renderWithRouter(<DashboardPage />)

    expect(
      await within(
        screen.getByRole('region', { name: 'Net profit' }),
      ).findByText('0.0%'),
    ).toBeInTheDocument()
  })
})
