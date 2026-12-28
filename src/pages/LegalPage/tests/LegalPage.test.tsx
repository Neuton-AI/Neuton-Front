import { screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { LandingPage } from '@/pages/LandingPage/LandingPage'
import {
  PrivacyPage,
  RefundsPage,
  TermsPage,
} from '@/pages/LegalPage/LegalPage'
import { renderWithRouter } from '@/test/render'

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('Legal pages', () => {
  it('renders Terms of Service with Paddle MoR and plan details', () => {
    renderWithRouter(<TermsPage />)

    expect(
      screen.getByRole('heading', { level: 1, name: 'Terms of Service' }),
    ).toBeInTheDocument()
    expect(screen.getByText(/Paddle\.com/)).toBeInTheDocument()
    expect(screen.getByText(/\$26\.99 USD\/month/)).toBeInTheDocument()
    expect(screen.getByText(/7-day grace period/)).toBeInTheDocument()
    expect(
      screen.getAllByRole('link', { name: "Paddle's Buyer Terms" })[0],
    ).toHaveAttribute('href', 'https://www.paddle.com/legal/buyer-terms')
    expect(
      screen.getAllByRole('link', { name: 'support@neuton.food' }).length,
    ).toBeGreaterThan(0)
  })

  it('renders Privacy Policy with actual subprocessors and deletion policy', () => {
    renderWithRouter(<PrivacyPage />)

    expect(
      screen.getByRole('heading', { level: 1, name: 'Privacy Policy' }),
    ).toBeInTheDocument()
    expect(screen.getByText(/Google OAuth & Google Gemini/)).toBeInTheDocument()
    expect(screen.getByText(/Cloudflare R2/)).toBeInTheDocument()
    expect(screen.getByText(/within 30 days/)).toBeInTheDocument()
  })

  it('renders Refund & Cancellation Policy with 14-day window and Paddle link', () => {
    renderWithRouter(<RefundsPage />)

    expect(
      screen.getByRole('heading', {
        level: 1,
        name: 'Refund & Cancellation Policy',
      }),
    ).toBeInTheDocument()
    expect(screen.getByText(/without usage restrictions/i)).toBeInTheDocument()
    expect(screen.queryByText(/material usage/i)).toBeNull()
    expect(screen.queryByText(/billing period has been used/i)).toBeNull()
    expect(
      screen.getAllByRole('link', { name: "Paddle's Refund Policy" })[0],
    ).toHaveAttribute('href', 'https://www.paddle.com/legal/refund-policy')
    expect(
      screen.getByRole('link', { name: "Paddle's Buyer Terms" }),
    ).toHaveAttribute('href', 'https://www.paddle.com/legal/buyer-terms')
    expect(screen.getByText(/original payment method/i)).toBeInTheDocument()
    expect(
      screen.getByText(/fraud, refund abuse, or manipulative behavior/i),
    ).toBeInTheDocument()
    expect(
      screen.getByText(/recipes, receipts, and orders/i),
    ).toBeInTheDocument()
    expect(screen.getByText(/Solo to Team/i)).toBeInTheDocument()
    expect(
      screen.getAllByRole('link', { name: 'support@neuton.food' }).length,
    ).toBeGreaterThan(0)
  })

  it('links footer Privacy, Terms, and Refunds to public routes', () => {
    renderWithRouter(<LandingPage />)

    expect(screen.getByRole('link', { name: 'Privacy' })).toHaveAttribute(
      'href',
      '/privacy',
    )
    expect(screen.getByRole('link', { name: 'Terms' })).toHaveAttribute(
      'href',
      '/terms',
    )
    expect(screen.getByRole('link', { name: 'Refunds' })).toHaveAttribute(
      'href',
      '/refunds',
    )
    expect(screen.getByRole('link', { name: 'Contact' })).toHaveAttribute(
      'href',
      'mailto:support@neuton.food',
    )
  })

  it('annotates inventory mentions with (in development) when VITE_ENABLE_INVENTORY is false', () => {
    vi.stubEnv('VITE_ENABLE_INVENTORY', 'false')
    const { unmount } = renderWithRouter(<TermsPage />)
    expect(
      screen.getByText(/track inventory \(in development\), and manage/i),
    ).toBeInTheDocument()
    unmount()

    renderWithRouter(<PrivacyPage />)
    expect(
      screen.getByText(
        /compute costs, inventory \(in development\), and order margins\./i,
      ),
    ).toBeInTheDocument()
  })

  it('does not annotate inventory mentions when VITE_ENABLE_INVENTORY is enabled', () => {
    const { unmount } = renderWithRouter(<TermsPage />)
    expect(screen.queryByText(/\(in development\)/i)).toBeNull()
    unmount()

    renderWithRouter(<PrivacyPage />)
    expect(screen.queryByText(/\(in development\)/i)).toBeNull()
  })
})
