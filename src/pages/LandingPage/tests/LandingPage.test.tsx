import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { LandingPage } from '@/pages/LandingPage/LandingPage'
import { renderWithRouter } from '@/test/render'

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('LandingPage', () => {
  it('renders hero headline, eyebrow and value proposition', () => {
    renderWithRouter(<LandingPage />)

    expect(
      screen.getByRole('heading', {
        level: 1,
        name: 'Just upload. Neuton takes care of the numbers.',
      }),
    ).toBeInTheDocument()
    expect(screen.getByText('For small kitchens')).toBeInTheDocument()
    expect(
      screen.getByText(
        'Snap a receipt, drop in a recipe, log an order. Neuton turns them into unit costs, stock, and profit.',
      ),
    ).toBeInTheDocument()
  })

  it('renders "Start free" and "Create free account" links pointing to /signup', () => {
    renderWithRouter(<LandingPage />)

    const startFreeLinks = screen.getAllByRole('link', { name: 'Start free' })
    expect(startFreeLinks.length).toBeGreaterThanOrEqual(2)
    startFreeLinks.forEach((link) => {
      expect(link).toHaveAttribute('href', '/signup')
    })

    const createAccountLink = screen.getByRole('link', {
      name: 'Create free account',
    })
    expect(createAccountLink).toHaveAttribute('href', '/signup')
  })

  it('renders "Log in" footer link pointing to /signin', () => {
    renderWithRouter(<LandingPage />)

    const loginLink = screen.getByRole('link', { name: 'Log in' })
    expect(loginLink).toHaveAttribute('href', '/signin')
  })

  it('renders product preview cards with extracted receipt and profit metrics', () => {
    renderWithRouter(<LandingPage />)

    expect(screen.getByText('Greenfield Market')).toBeInTheDocument()
    expect(screen.getByText('Sept 29 · Photo upload')).toBeInTheDocument()
    expect(screen.getByText('Butter, salted · 2 kg')).toBeInTheDocument()
    expect(screen.getByText('$52.10')).toBeInTheDocument()
    expect(screen.getByText('NET PROFIT')).toBeInTheDocument()
    expect(screen.getByText('$3,482')).toBeInTheDocument()
    expect(screen.getByText('+12.4%')).toBeInTheDocument()
  })

  it('renders "How it works" section with 3 steps', () => {
    renderWithRouter(<LandingPage />)

    expect(
      screen.getByRole('heading', {
        level: 2,
        name: 'From receipt to real costs.',
      }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { level: 3, name: 'Upload' }),
    ).toBeInTheDocument()
    expect(
      screen.getByText('A photo or PDF of a receipt or recipe.'),
    ).toBeInTheDocument()
    expect(screen.queryByText(/order sheet/i)).toBeNull()
    expect(
      screen.getByRole('heading', { level: 3, name: 'Neuton reads it' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { level: 3, name: 'See the numbers' }),
    ).toBeInTheDocument()
  })

  it('renders "What you get" feature cards', () => {
    renderWithRouter(<LandingPage />)

    expect(
      screen.getByRole('heading', {
        level: 2,
        name: 'Know what every recipe and order makes.',
      }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { level: 3, name: 'True cost per recipe' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('heading', {
        level: 3,
        name: 'Stock that updates itself',
      }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('heading', {
        level: 3,
        name: 'Margin before you say yes',
      }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('heading', {
        level: 3,
        name: 'Revenue, expenses, profit',
      }),
    ).toBeInTheDocument()
    expect(
      screen.getByText(
        "Set your shop's default delivery fee. Neuton adds it to each order, and you can change it per order.",
      ),
    ).toBeInTheDocument()
    expect(
      screen.getByText('$0.00 shop default · editable per order'),
    ).toBeInTheDocument()
    expect(screen.queryByText(/12 km/)).toBeNull()
    expect(screen.queryByText(/\$1\.50/)).toBeNull()
  })

  it('renders the launch plans, localized tax, and Paddle refund policy', () => {
    renderWithRouter(<LandingPage />)

    expect(
      screen.getByRole('heading', {
        level: 2,
        name: 'Start free. Upgrade when you need more.',
      }),
    ).toBeInTheDocument()
    expect(screen.getByText('Free')).toBeInTheDocument()
    expect(screen.getByText('$0')).toBeInTheDocument()
    expect(
      screen.getByText('5 recipes · 10 receipts per month'),
    ).toBeInTheDocument()
    expect(screen.getByText('Solo')).toBeInTheDocument()
    expect(screen.getByText('$26.99')).toBeInTheDocument()
    expect(
      screen.getByText('10 recipes · 25 receipts per month'),
    ).toBeInTheDocument()
    expect(screen.getByText('MOST POPULAR')).toBeInTheDocument()
    expect(screen.getByText('Team')).toBeInTheDocument()
    expect(screen.getByText('$84.99')).toBeInTheDocument()
    expect(
      screen.getByText('200 recipes · 100 receipts per month'),
    ).toBeInTheDocument()
    expect(screen.queryByText('Pro')).not.toBeInTheDocument()
    expect(screen.queryByText('$19')).not.toBeInTheDocument()
    const tax = screen.getByRole('list', { name: 'Tax treatment' })
    expect(tax).toHaveTextContent('tax-exclusive locations')
    expect(tax).toHaveTextContent('United States')
    expect(tax).toHaveTextContent('tax-inclusive locations')
    expect(tax).toHaveTextContent('Europe')
    expect(tax).toHaveTextContent('final total before payment')
    expect(
      screen.getByRole('link', { name: 'Paddle refund policy' }),
    ).toHaveAttribute('href', 'https://www.paddle.com/legal/refund-policy')
    expect(screen.queryByText('Coming soon')).not.toBeInTheDocument()
    expect(screen.queryByText('Business')).not.toBeInTheDocument()
  })

  it('toggles navigation menu when hamburger button is clicked', async () => {
    const user = userEvent.setup()
    renderWithRouter(<LandingPage />)

    const menuButton = screen.getByRole('button', {
      name: 'Toggle navigation menu',
    })
    expect(menuButton).toHaveAttribute('aria-expanded', 'false')

    await user.click(menuButton)
    expect(menuButton).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute(
      'href',
      '/signin',
    )

    await user.click(menuButton)
    expect(menuButton).toHaveAttribute('aria-expanded', 'false')
  })

  it('omits inventory and stock marketing copy when VITE_ENABLE_INVENTORY is false', () => {
    vi.stubEnv('VITE_ENABLE_INVENTORY', 'false')
    renderWithRouter(<LandingPage />)

    expect(
      screen.getByText(
        'Snap a receipt, drop in a recipe, log an order. Neuton turns them into unit costs, margins, and profit.',
      ),
    ).toBeInTheDocument()
    expect(
      screen.getByText('Unit costs, order margins, and profit in one place.'),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('heading', {
        level: 3,
        name: 'Stock that updates itself',
      }),
    ).toBeNull()
    expect(screen.queryByText(/\bstock\b/i)).toBeNull()
    expect(screen.queryByText(/\binventory\b/i)).toBeNull()
    expect(
      screen.getByRole('heading', { level: 3, name: 'True cost per recipe' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('heading', {
        level: 3,
        name: 'Margin before you say yes',
      }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('heading', {
        level: 3,
        name: 'Revenue, expenses, profit',
      }),
    ).toBeInTheDocument()
  })
})
