import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { ShopMembership } from '@/features/shops/types'
import { requireTestValue } from '../../../test/requireTestValue'
import { SwitchShopSheet } from '../components/SwitchShopSheet'

const memberships: ShopMembership[] = [
  {
    shopId: 'shop-1',
    role: 'owner',
    shops: {
      id: 'shop-1',
      name: 'Sunrise Bakery',
      currency: 'USD',
      timezone: 'America/New_York',
      deliveryBaseFee: '3.00',
    },
  },
  {
    shopId: 'shop-2',
    role: 'admin',
    shops: {
      id: 'shop-2',
      name: 'Flour & Co',
      currency: 'EUR',
      timezone: 'Europe/Paris',
      deliveryBaseFee: '4.50',
    },
  },
  {
    shopId: 'shop-3',
    role: 'member',
    shops: {
      id: 'shop-3',
      name: 'Night Oven',
      currency: 'GBP',
      timezone: 'Europe/London',
      deliveryBaseFee: '2.00',
    },
  },
]

describe('SwitchShopSheet', () => {
  it('renders nothing when closed', () => {
    const { container } = render(
      <SwitchShopSheet
        open={false}
        memberships={memberships}
        activeShopId="shop-1"
        onSelectShop={vi.fn()}
        onCreateShop={vi.fn()}
        onClose={vi.fn()}
      />,
    )

    expect(container).toBeEmptyDOMElement()
  })

  it('lists all memberships with active dark-surface styling, check indicator, and optional plan label', () => {
    render(
      <SwitchShopSheet
        open
        memberships={memberships}
        activeShopId="shop-1"
        activePlanLabel="Solo plan"
        onSelectShop={vi.fn()}
        onCreateShop={vi.fn()}
        onClose={vi.fn()}
      />,
    )

    const dialog = screen.getByRole('dialog', { name: 'Switch shop' })
    expect(dialog).toBeInTheDocument()
    expect(dialog.parentElement).toHaveClass('z-50')

    const activeButton = screen.getByRole('button', { name: /Sunrise Bakery/ })
    expect(activeButton).toHaveAttribute('aria-pressed', 'true')
    expect(activeButton).toHaveClass('bg-surface-dark', 'text-ink-on-dark')
    expect(activeButton).toHaveTextContent('Owner · USD · Solo plan')
    expect(activeButton.querySelectorAll('svg')).toHaveLength(2)

    const secondButton = screen.getByRole('button', { name: /Flour & Co/ })
    expect(secondButton).toHaveAttribute('aria-pressed', 'false')
    expect(secondButton).toHaveClass('bg-ink-on-primary', 'text-surface-dark')
    expect(secondButton).toHaveTextContent('Admin · EUR')
    expect(secondButton).not.toHaveTextContent('Solo plan')
    expect(secondButton.querySelectorAll('svg')).toHaveLength(1)

    const thirdButton = screen.getByRole('button', { name: /Night Oven/ })
    expect(thirdButton).toHaveAttribute('aria-pressed', 'false')
    expect(thirdButton).toHaveTextContent('Member · GBP')
  })

  it('switches to another shop and closes the sheet after its exit', async () => {
    const user = userEvent.setup()
    const onSelectShop = vi.fn()
    const onClose = vi.fn()

    render(
      <SwitchShopSheet
        open
        memberships={memberships}
        activeShopId="shop-1"
        onSelectShop={onSelectShop}
        onCreateShop={vi.fn()}
        onClose={onClose}
      />,
    )

    await user.click(screen.getByRole('button', { name: /Flour & Co/ }))

    expect(onSelectShop).toHaveBeenCalledTimes(1)
    expect(onSelectShop).toHaveBeenCalledWith('shop-2', 'Flour & Co')
    expect(screen.queryByRole('dialog', { name: 'Switch shop' })).toBeNull()
    expect(onClose).not.toHaveBeenCalled()
    await waitFor(() => {
      expect(onClose).toHaveBeenCalledTimes(1)
    })
  })

  it('closes without calling onSelectShop when tapping the already active shop', async () => {
    const user = userEvent.setup()
    const onSelectShop = vi.fn()
    const onClose = vi.fn()

    render(
      <SwitchShopSheet
        open
        memberships={memberships}
        activeShopId="shop-1"
        onSelectShop={onSelectShop}
        onCreateShop={vi.fn()}
        onClose={onClose}
      />,
    )

    await user.click(screen.getByRole('button', { name: /Sunrise Bakery/ }))

    expect(onSelectShop).not.toHaveBeenCalled()
    await waitFor(() => {
      expect(onClose).toHaveBeenCalledTimes(1)
    })
  })

  it('dismisses on Escape key, close button click, and scrim click', async () => {
    const triggers: Array<
      [string, (user: ReturnType<typeof userEvent.setup>) => Promise<void>]
    > = [
      ['Escape', async (user) => user.keyboard('{Escape}')],
      [
        'close button',
        async (user) =>
          user.click(screen.getByRole('button', { name: 'Close' })),
      ],
      [
        'scrim',
        async (user) => user.click(screen.getByTestId('switch-shop-scrim')),
      ],
    ]

    for (const [name, dismiss] of triggers) {
      const user = userEvent.setup()
      const onClose = vi.fn()
      const view = render(
        <SwitchShopSheet
          open
          memberships={memberships}
          activeShopId="shop-1"
          onSelectShop={vi.fn()}
          onCreateShop={vi.fn()}
          onClose={onClose}
        />,
      )

      await dismiss(user)

      expect(onClose, name).not.toHaveBeenCalled()
      expect(
        screen.queryByRole('dialog', { name: 'Switch shop' }),
        name,
      ).toBeNull()
      await waitFor(() => {
        expect(onClose, name).toHaveBeenCalledTimes(1)
      })
      view.unmount()
    }
  })

  it('ignores duplicate close requests while the exit is running', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()

    const { container } = render(
      <SwitchShopSheet
        open
        memberships={memberships}
        activeShopId="shop-1"
        onSelectShop={vi.fn()}
        onCreateShop={vi.fn()}
        onClose={onClose}
      />,
    )

    await user.keyboard('{Escape}')
    await user.click(
      requireTestValue(
        container.querySelector<HTMLButtonElement>(
          'button[aria-label="Close"]',
        ),
      ),
    )
    await user.click(screen.getByTestId('switch-shop-scrim'))

    await waitFor(() => {
      expect(onClose).toHaveBeenCalledTimes(1)
    })
  })

  it('toggles CreateShopForm inside the sheet and submits via onCreateShop', async () => {
    const user = userEvent.setup()
    const onCreateShop = vi.fn()

    render(
      <SwitchShopSheet
        open
        memberships={memberships}
        activeShopId="shop-1"
        onSelectShop={vi.fn()}
        onCreateShop={onCreateShop}
        onClose={vi.fn()}
      />,
    )

    expect(screen.queryByLabelText(/Shop name/i)).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Create a new shop/i }))

    const shopNameInput = screen.getByLabelText(/Shop name/i)
    expect(shopNameInput).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByLabelText(/Shop name/i)).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Create a new shop/i }))
    await user.type(screen.getByLabelText(/Shop name/i), 'Sunday Bakes')
    await user.click(screen.getByRole('button', { name: 'Create shop' }))

    expect(onCreateShop).toHaveBeenCalledTimes(1)
    expect(onCreateShop).toHaveBeenCalledWith({
      name: 'Sunday Bakes',
      countryCode: 'US',
    })
  })

  it('resets the create form toggle when the sheet closes and reopens', async () => {
    const user = userEvent.setup()
    const props = {
      memberships,
      activeShopId: 'shop-1',
      onSelectShop: vi.fn(),
      onCreateShop: vi.fn(),
      onClose: vi.fn(),
    }

    const { rerender } = render(<SwitchShopSheet open {...props} />)

    await user.click(screen.getByRole('button', { name: /Create a new shop/i }))
    expect(screen.getByLabelText(/Shop name/i)).toBeInTheDocument()

    rerender(<SwitchShopSheet open={false} {...props} />)
    rerender(<SwitchShopSheet open {...props} />)

    expect(screen.queryByLabelText(/Shop name/i)).not.toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: /Create a new shop/i }),
    ).toBeInTheDocument()
  })
})
