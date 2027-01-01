import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { authState, resetAuth } from '@/test/auth'
import { apiPath } from '@/test/mocks/handlers/context'
import { server } from '@/test/mocks/server'
import { renderWithRouter } from '@/test/render'
import { requireTestValue } from '../../../test/requireTestValue'
import { ShopTeamPage } from '../components/ShopTeamPage'

vi.mock(
  '@/features/auth/auth',
  async () => (await import('@/test/auth')).authMock,
)
beforeEach(resetAuth)

const team = '/shop/team'
const invite = {
  id: 'invite-1',
  recipientId: 'candidate',
  fullName: null,
  email: 'dana@example.test',
  offeredRole: 'admin',
  createdAt: '2026-11-26T00:00:00Z',
}
const shopOwner = {
  id: 'owner-1',
  fullName: 'Ari Owner',
  email: 'ari@example.test',
  role: 'owner',
}
const memberInvite = {
  ...invite,
  id: 'invite-2',
  recipientId: 'second',
  fullName: null,
  email: 'sam@example.test',
  offeredRole: 'member',
}

function usageResponse(plan: 'free' | 'solo' | 'team') {
  return HttpResponse.json({
    plan,
    canManageBilling: true,
    recipes: { used: 1, reserved: 0, limit: 100 },
    receipts: {
      used: 0,
      reserved: 0,
      limit: 100,
      resetsAt: '2026-12-01T00:00:00Z',
    },
  })
}

function renderTeamPage(route = '/settings/team') {
  return renderWithRouter(
    <Routes>
      <Route path="/settings" element={<h1>Settings hub</h1>} />
      <Route path="/settings/plan" element={<h1>Plan & Billing</h1>} />
      <Route path="/settings/team" element={<ShopTeamPage />} />
    </Routes>,
    { route },
  )
}

describe('ShopTeamPage', () => {
  it('redirects to /settings when user lacks team.view permission', async () => {
    authState.role = 'member'
    authState.permissions = []

    renderTeamPage()

    expect(
      await screen.findByRole('heading', { name: 'Settings hub' }),
    ).toBeVisible()
  })

  it('redirects to /settings when there is no active shop', async () => {
    authState.hasMembership = false
    authState.activeShopId = null

    renderTeamPage()

    expect(
      await screen.findByRole('heading', { name: 'Settings hub' }),
    ).toBeVisible()
  })

  it('renders Settings back header, manages roster and direct-email invitations on Team plan, and omits Sign out', async () => {
    let pending = false
    server.use(
      http.get(apiPath('/billing/usage'), () => usageResponse('team')),
      http.get(apiPath(`${team}/members`), ({ request }) => {
        expect(request.headers.get('x-shop-id')).toBe('shop-1')
        return HttpResponse.json({
          members: [
            shopOwner,
            {
              id: 'membership-1',
              fullName: 'Maya Cohen',
              email: 'maya@example.test',
              role: 'member',
            },
          ],
        })
      }),
      http.get(apiPath(`${team}/invitations`), () =>
        HttpResponse.json({ invitations: pending ? [invite] : [] }),
      ),
      http.post(apiPath(`${team}/invitations`), async ({ request }) => {
        expect(request.headers.get('x-shop-id')).toBe('shop-1')
        expect(await request.json()).toEqual({
          email: 'dana@example.test',
          offeredRole: 'admin',
        })
        pending = true
        return HttpResponse.json({ invitation: invite }, { status: 201 })
      }),
      http.delete(apiPath(`${team}/invitations/invite-1`), ({ request }) => {
        expect(request.headers.get('x-shop-id')).toBe('shop-1')
        pending = false
        return new HttpResponse(null, { status: 204 })
      }),
    )

    const user = userEvent.setup()
    renderTeamPage()

    const backLink = within(screen.getByRole('main')).getByRole('link', {
      name: 'Settings',
    })
    expect(backLink).toHaveAttribute('href', '/settings')
    expect(
      screen.getByRole('heading', { level: 1, name: 'Team' }),
    ).toBeVisible()
    expect(screen.getByText('testShop')).toBeVisible()
    expect(screen.queryByRole('button', { name: /sign out/i })).toBeNull()

    expect(await screen.findByText('maya@example.test')).toBeInTheDocument()
    const ownerRow = requireTestValue(
      screen.getByText(shopOwner.email).closest('li'),
    )
    expect(ownerRow).toHaveTextContent('Owner')
    expect(within(ownerRow).queryByRole('button')).toBeNull()
    expect(
      await screen.findByText('No pending invitations'),
    ).toBeInTheDocument()

    await user.click(
      await screen.findByRole('button', { name: 'Invite teammate' }),
    )
    const sheet = screen.getByRole('dialog', { name: 'Invite teammate' })
    await user.type(
      within(sheet).getByLabelText('Email address'),
      'dana@example.test',
    )
    await user.click(within(sheet).getByRole('radio', { name: 'Admin' }))
    await user.click(within(sheet).getByRole('button', { name: 'Send invite' }))
    expect(
      await screen.findByText('Invitation sent to dana@example.test'),
    ).toBeInTheDocument()

    const pendingList = await screen.findByRole('list', {
      name: 'Pending invitations',
    })
    expect(
      within(pendingList).getByText('Invited as Admin'),
    ).toBeInTheDocument()
    await user.click(
      within(pendingList).getByRole('button', { name: /cancel invitation/i }),
    )
    expect(
      await screen.findByText('No pending invitations'),
    ).toBeInTheDocument()
    expect(screen.queryByText('dana@example.test')).toBeNull()

    await user.click(backLink)
    expect(
      await screen.findByRole('heading', { name: 'Settings hub' }),
    ).toBeVisible()
  })

  it('opens the Member roster without requesting invitations', async () => {
    authState.role = 'member'
    authState.permissions = ['team.view']
    const roster = vi.fn(() => HttpResponse.json({ members: [shopOwner] }))
    const outgoing = vi.fn(() => new HttpResponse(null, { status: 403 }))
    server.use(
      http.get(apiPath('/billing/usage'), () => usageResponse('team')),
      http.get(apiPath(`${team}/members`), roster),
      http.get(apiPath(`${team}/invitations`), outgoing),
    )

    renderTeamPage()

    expect(await screen.findByText(shopOwner.email)).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Invite teammate' })).toBeNull()
    expect(
      screen.queryByRole('heading', { name: 'Pending invitations' }),
    ).toBeNull()
    expect(roster).toHaveBeenCalledOnce()
    expect(outgoing).not.toHaveBeenCalled()
  })

  it('lets an Admin send and cancel Member invitations only on Team plan', async () => {
    authState.role = 'admin'
    authState.permissions = [
      'team.view',
      'team.view_invitations',
      'team.invite_member',
      'team.cancel_member_invitation',
    ]
    const sentInvite = {
      ...memberInvite,
      id: 'invite-3',
      recipientId: 'new',
      fullName: null,
      email: 'baker@example.test',
    }
    const send = vi.fn(async ({ request }: { request: Request }) => {
      expect(await request.json()).toEqual({
        email: 'baker@example.test',
        offeredRole: 'member',
      })
      return HttpResponse.json({ invitation: sentInvite }, { status: 201 })
    })
    const cancel = vi.fn(() => new HttpResponse(null, { status: 204 }))
    server.use(
      http.get(apiPath('/billing/usage'), () => usageResponse('team')),
      http.get(apiPath(`${team}/members`), () =>
        HttpResponse.json({ members: [shopOwner] }),
      ),
      http.get(apiPath(`${team}/invitations`), () =>
        HttpResponse.json({ invitations: [invite, memberInvite] }),
      ),
      http.post(apiPath(`${team}/invitations`), send),
      http.delete(apiPath(`${team}/invitations/${memberInvite.id}`), cancel),
    )

    const user = userEvent.setup()
    renderTeamPage()

    expect(await screen.findByText('Invited as Admin')).toBeVisible()
    expect(
      screen.queryByRole('button', {
        name: `Cancel invitation for ${invite.email}`,
      }),
    ).toBeNull()
    await user.click(
      screen.getByRole('button', {
        name: `Cancel invitation for ${memberInvite.email}`,
      }),
    )
    expect(await screen.findByText('Invitation canceled')).toBeVisible()
    expect(cancel).toHaveBeenCalledOnce()

    await user.click(
      await screen.findByRole('button', { name: 'Invite teammate' }),
    )
    const sheet = within(
      screen.getByRole('dialog', { name: 'Invite teammate' }),
    )
    await user.type(sheet.getByLabelText('Email address'), 'baker@example.test')
    expect(sheet.getByRole('radio', { name: 'Member' })).toBeChecked()
    expect(sheet.queryByRole('radio', { name: 'Admin' })).toBeNull()
    await user.click(sheet.getByRole('button', { name: 'Send invite' }))
    expect(
      await screen.findByText('Invitation sent to baker@example.test'),
    ).toBeVisible()
    expect(send).toHaveBeenCalledOnce()
  })

  it('surfaces clear error messages for 404, 409, and 429 in InviteTeammateSheet', async () => {
    let status = 404
    server.use(
      http.get(apiPath('/billing/usage'), () => usageResponse('team')),
      http.get(apiPath(`${team}/members`), () =>
        HttpResponse.json({ members: [shopOwner] }),
      ),
      http.get(apiPath(`${team}/invitations`), () =>
        HttpResponse.json({ invitations: [] }),
      ),
      http.post(apiPath(`${team}/invitations`), () => {
        if (status === 404) {
          return HttpResponse.json(
            {
              error: {
                code: 'NOT_FOUND',
                message: 'Recipient account not found',
              },
            },
            { status: 404 },
          )
        }
        if (status === 409) {
          return HttpResponse.json(
            {
              error: {
                code: 'CONFLICT',
                message: 'This account already has a pending invitation',
              },
            },
            { status: 409 },
          )
        }
        return HttpResponse.json(
          {
            error: {
              code: 'RATE_LIMIT_EXCEEDED',
              message: 'Too many invitation attempts.',
            },
          },
          { status: 429 },
        )
      }),
    )

    const user = userEvent.setup()
    renderTeamPage()

    await user.click(
      await screen.findByRole('button', { name: 'Invite teammate' }),
    )
    const sheet = within(
      screen.getByRole('dialog', { name: 'Invite teammate' }),
    )
    const emailInput = sheet.getByLabelText('Email address')
    await user.type(emailInput, 'unknown@example.test')
    await user.click(sheet.getByRole('button', { name: 'Send invite' }))
    expect(
      await sheet.findByText(
        'No Neuton account was found for that email address.',
      ),
    ).toBeVisible()

    status = 409
    await user.click(sheet.getByRole('button', { name: 'Send invite' }))
    expect(
      await sheet.findByText('This account already has a pending invitation'),
    ).toBeVisible()

    status = 429
    await user.click(sheet.getByRole('button', { name: 'Send invite' }))
    expect(
      await sheet.findByText(
        'Too many invitation attempts. Please wait a bit before trying again.',
      ),
    ).toBeVisible()
  })

  it('gates invitations behind a Team-plan upgrade callout on Free/Solo shops while keeping roster and cancel working', async () => {
    const cancel = vi.fn(() => new HttpResponse(null, { status: 204 }))
    server.use(
      http.get(apiPath('/billing/usage'), () => usageResponse('solo')),
      http.get(apiPath(`${team}/members`), () =>
        HttpResponse.json({ members: [shopOwner] }),
      ),
      http.get(apiPath(`${team}/invitations`), () =>
        HttpResponse.json({ invitations: [memberInvite] }),
      ),
      http.delete(apiPath(`${team}/invitations/${memberInvite.id}`), cancel),
    )

    const user = userEvent.setup()
    renderTeamPage()

    const upgradeLink = await screen.findByRole('link', {
      name: 'Upgrade plan',
    })
    expect(upgradeLink).toHaveAttribute('href', '/settings/plan')
    expect(screen.queryByRole('button', { name: 'Invite teammate' })).toBeNull()

    await user.click(
      await screen.findByRole('button', {
        name: `Cancel invitation for ${memberInvite.email}`,
      }),
    )
    expect(await screen.findByText('Invitation canceled')).toBeVisible()
    expect(cancel).toHaveBeenCalledOnce()

    await user.click(upgradeLink)
    expect(
      await screen.findByRole('heading', { name: 'Plan & Billing' }),
    ).toBeVisible()
  })

  it('lets an owner promote, downgrade, and remove a teammate', async () => {
    const member = {
      id: 'maya-membership',
      fullName: 'Maya Cohen',
      email: 'maya@example.test',
      role: 'member',
    }
    let removed = false
    const remove = vi.fn(({ request }: { request: Request }) => {
      expect(request.headers.get('x-shop-id')).toBe('shop-1')
      removed = true
      return new HttpResponse(null, { status: 204 })
    })
    server.use(
      http.get(apiPath('/billing/usage'), () => usageResponse('team')),
      http.get(apiPath(`${team}/members`), () =>
        HttpResponse.json({ members: removed ? [] : [member] }),
      ),
      http.get(apiPath(`${team}/invitations`), () =>
        HttpResponse.json({ invitations: [] }),
      ),
      http.patch(
        apiPath(`${team}/members/${member.id}`),
        async ({ request }) => {
          expect(request.headers.get('x-shop-id')).toBe('shop-1')
          const payload: unknown = await request.json()
          const { role } = z.object({ role: z.string() }).parse(payload)
          member.role = role
          return new HttpResponse(null, { status: 204 })
        },
      ),
      http.delete(apiPath(`${team}/members/${member.id}`), remove),
    )

    const user = userEvent.setup()
    renderTeamPage()

    const actions = await screen.findByRole('button', {
      name: 'Actions for Maya Cohen',
    })
    await user.click(actions)
    await user.click(screen.getByRole('button', { name: 'Promote to Admin' }))
    expect(await screen.findByText('Maya Cohen is now an Admin.')).toBeVisible()
    expect(actions.closest('li')).toHaveTextContent('Admin')

    await user.click(actions)
    await user.click(
      screen.getByRole('button', { name: 'Downgrade to Member' }),
    )
    expect(await screen.findByText('Maya Cohen is now a Member.')).toBeVisible()
    expect(actions.closest('li')).toHaveTextContent('Member')

    await user.click(actions)
    await user.click(screen.getByRole('button', { name: 'Remove access' }))
    const confirm = await screen.findByRole('dialog', {
      name: 'Remove Maya Cohen?',
    })
    await user.click(
      within(confirm).getByRole('button', { name: 'Remove access' }),
    )
    expect(
      await screen.findByText('Access removed for Maya Cohen.'),
    ).toBeVisible()
    expect(screen.getByText('No team members yet')).toBeVisible()
    expect(remove).toHaveBeenCalledOnce()
  })
})
