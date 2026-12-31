import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { restoreSession } from '@/features/auth/auth'
import { authState, resetAuth } from '@/test/auth'
import { buildShop } from '@/test/factories/shops.factory'
import { apiPath } from '@/test/mocks/handlers/context'
import { server } from '@/test/mocks/server'
import { renderWithRouter } from '@/test/render'
import { ShopSettingsPage } from '../components/ShopSettingsPage'

vi.mock('@/features/auth/auth', async () => ({
  ...(await import('@/test/auth')).authMock,
  restoreSession: vi.fn(() => Promise.resolve(undefined)),
}))

beforeEach(resetAuth)

function renderShopSettingsPage() {
  return renderWithRouter(
    <Routes>
      <Route path="/settings/shop" element={<ShopSettingsPage />} />
      <Route path="/settings" element={<div>Settings Hub Landing</div>} />
    </Routes>,
    { route: '/settings/shop' },
  )
}

describe('ShopSettingsPage', () => {
  it('renders Settings back header, separated sections with inline unit hints, and never renders Sign out', async () => {
    const shop = buildShop({
      name: 'Sunrise Bakery',
      currency: 'EUR',
      timezone: 'Europe/Paris',
      storeAddress: '12 Rue de Rivoli',
      targetProfitMargin: '35',
      hourlyLaborCost: '18.50',
      deliveryBaseFee: '4.25',
    })
    authState.shop = shop
    server.use(http.get(apiPath('/shop'), () => HttpResponse.json({ shop })))

    renderShopSettingsPage()

    const backLink = within(screen.getByRole('main')).getByRole('link', {
      name: 'Settings',
    })
    expect(backLink).toHaveAttribute('href', '/settings')

    const heading = screen.getByRole('heading', {
      level: 1,
      name: 'Shop & pricing',
    })
    expect(heading).toHaveFocus()
    expect(
      screen.getByText('Sunrise Bakery · EUR · Europe/Paris'),
    ).toBeInTheDocument()

    const addressInput = await screen.findByRole('textbox', {
      name: 'Store address',
    })
    await waitFor(() => expect(addressInput).toHaveValue('12 Rue de Rivoli'))
    expect(addressInput).toHaveAttribute('maxlength', '300')

    const identitySection = screen.getByRole('region', {
      name: /store identity/i,
    })
    expect(
      within(identitySection).getByText(
        'Origin point for delivery distance calculations.',
      ),
    ).toBeInTheDocument()
    expect(
      within(identitySection).queryByLabelText('Target profit margin'),
    ).not.toBeInTheDocument()

    const pricingSection = screen.getByRole('region', {
      name: /pricing & costing/i,
    })
    expect(within(pricingSection).getByText('EUR')).toBeInTheDocument()
    expect(within(pricingSection).getByText('%')).toBeInTheDocument()
    expect(within(pricingSection).getByText('/hr')).toBeInTheDocument()
    expect(within(pricingSection).getByText('flat')).toBeInTheDocument()
    expect(within(pricingSection).getAllByText('€')).toHaveLength(2)
    expect(
      within(pricingSection).getByText(
        'Default margin used to auto-calculate retail prices.',
      ),
    ).toBeInTheDocument()
    expect(
      within(pricingSection).getByText('Prep time cost.'),
    ).toBeInTheDocument()
    expect(
      within(pricingSection).getByText('Editable per order.'),
    ).toBeInTheDocument()

    expect(
      screen.getByRole('spinbutton', { name: 'Target profit margin' }),
    ).toHaveValue(35)
    expect(
      screen.getByRole('spinbutton', { name: 'Hourly labor cost' }),
    ).toHaveValue(18.5)
    expect(
      screen.getByRole('spinbutton', { name: 'Default delivery fee' }),
    ).toHaveValue(4.25)

    expect(
      screen.queryByRole('button', { name: /sign out/i }),
    ).not.toBeInTheDocument()
    expect(screen.queryByText(/sign out/i)).not.toBeInTheDocument()
  })

  it('validates fields before PATCH and persists normalized settings with success notice', async () => {
    let shop = buildShop({
      storeAddress: 'Old Address',
      targetProfitMargin: '30',
      hourlyLaborCost: '15.00',
      deliveryBaseFee: '5.75',
    })
    const patchSpy = vi.fn(async ({ request }: { request: Request }) => {
      const payload: unknown = await request.json()
      const body = z
        .object({
          storeAddress: z.string().nullable(),
          targetProfitMargin: z.number(),
          hourlyLaborCost: z.number(),
          deliveryBaseFee: z.number(),
        })
        .parse(payload)
      shop = {
        ...shop,
        storeAddress: body.storeAddress,
        targetProfitMargin: String(body.targetProfitMargin),
        hourlyLaborCost: String(body.hourlyLaborCost),
        deliveryBaseFee: String(body.deliveryBaseFee),
      }
      return HttpResponse.json({ shop })
    })

    server.use(
      http.get(apiPath('/shop'), () => HttpResponse.json({ shop })),
      http.patch(apiPath('/shop'), patchSpy),
    )

    const user = userEvent.setup()
    renderShopSettingsPage()

    const marginInput = await screen.findByRole('spinbutton', {
      name: 'Target profit margin',
    })
    await waitFor(() => expect(marginInput).toHaveValue(30))

    await user.clear(marginInput)
    await user.type(marginInput, '-5')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))

    expect(
      await screen.findByText(
        'Target profit margin is outside the allowed range.',
      ),
    ).toBeInTheDocument()
    expect(patchSpy).not.toHaveBeenCalled()

    const addressInput = screen.getByRole('textbox', { name: 'Store address' })
    const laborInput = screen.getByRole('spinbutton', {
      name: 'Hourly labor cost',
    })
    const feeInput = screen.getByRole('spinbutton', {
      name: 'Default delivery fee',
    })

    await user.clear(addressInput)
    await user.type(addressInput, '  18 Market Street  ')
    await user.clear(marginInput)
    await user.type(marginInput, '42.5')
    await user.clear(laborInput)
    await user.type(laborInput, '22.50')
    await user.clear(feeInput)
    await user.type(feeInput, '0')

    await user.click(screen.getByRole('button', { name: 'Save changes' }))

    expect(await screen.findByText('Shop settings saved.')).toBeInTheDocument()
    expect(patchSpy).toHaveBeenCalledTimes(1)
    expect(shop.storeAddress).toBe('18 Market Street')
    expect(shop.targetProfitMargin).toBe('42.5')
    expect(shop.hourlyLaborCost).toBe('22.5')
    expect(shop.deliveryBaseFee).toBe('0')
  })

  it('shows error notice when save fails and supports retry on load failure', async () => {
    server.use(
      http.get(apiPath('/shop'), () =>
        HttpResponse.json(
          {
            error: { code: 'INTERNAL_ERROR', message: 'Settings unavailable' },
          },
          { status: 500 },
        ),
      ),
    )

    const user = userEvent.setup()
    renderShopSettingsPage()

    expect(await screen.findByText('Settings unavailable')).toBeInTheDocument()

    server.use(
      http.get(apiPath('/shop'), () =>
        HttpResponse.json({ shop: buildShop() }),
      ),
      http.patch(apiPath('/shop'), () =>
        HttpResponse.json(
          { error: { code: 'FORBIDDEN', message: 'Save rejected' } },
          { status: 403 },
        ),
      ),
    )

    await user.click(screen.getByRole('button', { name: /try again/i }))
    await screen.findByRole('textbox', { name: 'Store address' })

    await user.click(screen.getByRole('button', { name: 'Save changes' }))
    expect(await screen.findByText('Save rejected')).toBeInTheDocument()
  })

  it('renders read-only state for non-owners without Save changes, Danger Zone, or Sign out', async () => {
    authState.role = 'admin'
    authState.permissions = authState.permissions.filter(
      (permission) => permission !== 'settings.edit',
    )

    renderShopSettingsPage()

    expect(
      await screen.findByText('Only the shop owner can change these settings.'),
    ).toBeInTheDocument()

    expect(
      screen.getByRole('textbox', { name: 'Store address' }),
    ).toBeDisabled()
    expect(
      screen.getByRole('spinbutton', { name: 'Target profit margin' }),
    ).toBeDisabled()
    expect(
      screen.getByRole('spinbutton', { name: 'Hourly labor cost' }),
    ).toBeDisabled()
    expect(
      screen.getByRole('spinbutton', { name: 'Default delivery fee' }),
    ).toBeDisabled()

    expect(
      screen.queryByRole('button', { name: 'Save changes' }),
    ).not.toBeInTheDocument()
    expect(screen.queryByText('Delete shop')).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Delete' }),
    ).not.toBeInTheDocument()
    expect(screen.queryByText(/sign out/i)).not.toBeInTheDocument()
  })

  it('allows owner to delete the shop via DeleteShopDialog and navigates to /settings', async () => {
    const deleteSpy = vi.fn(async ({ request }: { request: Request }) => {
      const payload: unknown = await request.json()
      const body = z.object({ name: z.string().optional() }).parse(payload)
      if (body.name !== 'testShop') {
        return HttpResponse.json(
          {
            error: {
              code: 'CONFLICT',
              message: 'The shop name does not match.',
            },
          },
          { status: 409 },
        )
      }
      return new HttpResponse(null, { status: 204 })
    })

    server.use(http.delete(apiPath('/shops/shop-1'), deleteSpy))

    const user = userEvent.setup()
    renderShopSettingsPage()

    const dangerSection = await screen.findByRole('region', {
      name: 'Delete shop',
    })
    expect(
      within(dangerSection).getByText('Permanently remove this shop and data'),
    ).toBeInTheDocument()
    expect(screen.queryByText('Leave shop')).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Leave' }),
    ).not.toBeInTheDocument()

    await user.click(
      within(dangerSection).getByRole('button', { name: 'Delete' }),
    )

    const dialog = screen.getByRole('dialog', { name: 'Delete this shop?' })
    const confirmInput = within(dialog).getByLabelText(
      'Type the shop name to confirm',
    )
    const confirmButton = within(dialog).getByRole('button', {
      name: 'Delete shop',
    })

    expect(confirmButton).toBeDisabled()

    await user.type(confirmInput, 'testshop')
    expect(confirmButton).toBeDisabled()

    await user.clear(confirmInput)
    await user.type(confirmInput, 'testShop')
    expect(confirmButton).toBeEnabled()

    await user.click(confirmButton)

    await waitFor(() => {
      expect(deleteSpy).toHaveBeenCalledTimes(1)
    })
    expect(await screen.findByText('Settings Hub Landing')).toBeInTheDocument()
  })

  it('allows non-owner member to leave the shop via LeaveShopDialog and navigates to /settings', async () => {
    authState.role = 'member'
    const leaveSpy = vi.fn(() => new HttpResponse(null, { status: 204 }))
    server.use(http.post(apiPath('/shop/team/leave'), leaveSpy))
    vi.mocked(restoreSession).mockClear()

    const user = userEvent.setup()
    renderShopSettingsPage()

    const leaveSection = await screen.findByRole('region', {
      name: 'Leave shop',
    })
    expect(
      within(leaveSection).getByText('Remove yourself from this shop'),
    ).toBeInTheDocument()
    expect(screen.queryByText('Delete shop')).not.toBeInTheDocument()

    await user.click(
      within(leaveSection).getByRole('button', { name: 'Leave' }),
    )

    const dialog = screen.getByRole('dialog', { name: 'Leave this shop?' })
    expect(
      within(dialog).getByText(/lose access to testShop/i),
    ).toBeInTheDocument()

    await user.click(within(dialog).getByRole('button', { name: 'Leave shop' }))

    await waitFor(() => {
      expect(leaveSpy).toHaveBeenCalledTimes(1)
    })
    expect(restoreSession).toHaveBeenCalledTimes(1)
    expect(await screen.findByText('Settings Hub Landing')).toBeInTheDocument()
  })

  it('keeps LeaveShopDialog open with inline error when leave request fails', async () => {
    authState.role = 'admin'
    server.use(
      http.post(apiPath('/shop/team/leave'), () =>
        HttpResponse.json(
          { error: { code: 'FORBIDDEN', message: 'Could not leave shop.' } },
          { status: 403 },
        ),
      ),
    )

    const user = userEvent.setup()
    renderShopSettingsPage()

    const leaveSection = await screen.findByRole('region', {
      name: 'Leave shop',
    })
    await user.click(
      within(leaveSection).getByRole('button', { name: 'Leave' }),
    )

    const dialog = screen.getByRole('dialog', { name: 'Leave this shop?' })
    await user.click(within(dialog).getByRole('button', { name: 'Leave shop' }))

    expect(
      await within(dialog).findByText('Could not leave shop.'),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('dialog', { name: 'Leave this shop?' }),
    ).toBeInTheDocument()
  })

  it('shows empty state when no active shop is selected', () => {
    authState.hasMembership = false
    authState.activeShopId = null

    renderShopSettingsPage()

    expect(
      screen.getByText('Create a shop to configure its settings.'),
    ).toBeInTheDocument()
    expect(screen.queryByText(/sign out/i)).not.toBeInTheDocument()
  })
})
