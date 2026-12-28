import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { Link, Route, Routes } from 'react-router-dom'
import { expect, it } from 'vitest'
import { z } from 'zod'
import { restoreSession } from '@/features/auth/auth'
import { InvitationNotifications } from '@/features/shops/InvitationNotifications'
import { SettingsHubPage } from '@/pages/SettingsPage/SettingsHubPage'
import { buildShop } from '@/test/factories/shops.factory'
import { apiPath } from '@/test/mocks/handlers/context'
import { server } from '@/test/mocks/server'
import { renderWithRouter } from '@/test/render'
import { requireTestValue } from '../../test/requireTestValue'
import { ShopInvitesPage } from './ShopInvitesPage'

const inbox = '/shop-invitations'
const account = {
  id: 'invitee',
  email: 'invitee@example.test',
  fullName: null,
  avatarUrl: null,
}
const invitedShop = buildShop({ id: 'invited-shop', name: 'North & Grain' })
const existingShop = buildShop({ id: 'existing-shop', name: 'Current Shop' })
const invitation: {
  id: string
  shopId: string
  shopName: string
  offeredRole: string
  createdAt: string
  readAt: string | null
} = {
  id: 'invitation-1',
  shopId: invitedShop.id,
  shopName: invitedShop.name,
  offeredRole: 'admin',
  createdAt: '2026-01-01T00:00:00.000Z',
  readAt: '2026-01-02T00:00:00.000Z',
}
const activeShopKey = 'neuton.activeShopId'

async function openInbox(
  hasShop = false,
  route = '/settings/invites',
  liveNotifications = false,
) {
  const sessionId = crypto.randomUUID()
  const memberships = hasShop
    ? [
        {
          shop: existingShop,
          role: 'owner',
          permissions: ['settings.view', 'settings.edit'],
        },
      ]
    : []
  const lastActivityAt = new Date().toISOString()
  const expires = new Date(Date.now() + 60_000).toISOString()
  server.use(
    http.get(apiPath('/session'), () =>
      HttpResponse.json({
        user: account,
        memberships,
        hasPassword: true,
        googleLinked: false,
        session: {
          id: sessionId,
          lastActivityAt,
          idleExpiresAt: expires,
          absoluteExpiresAt: expires,
          nextRenewalAt: expires,
        },
      }),
    ),
    http.post(apiPath('/auth/csrf'), () =>
      HttpResponse.json({ token: 'invite-proof' }),
    ),
    http.get(apiPath('/auth/google/status'), () =>
      HttpResponse.json({ enabled: false }),
    ),
    http.get(apiPath('/auth/sessions'), () =>
      HttpResponse.json({ sessions: [] }),
    ),
  )
  await restoreSession()
  const routes = (
    <Routes>
      <Route path="/settings" element={<SettingsHubPage />} />
      <Route path="/settings/invites" element={<ShopInvitesPage />} />
      <Route
        path="/settings/security"
        element={
          <>
            <Link to="/settings">Settings</Link>
            <h1>Sign-in &amp; security</h1>
          </>
        }
      />
      <Route path="/dashboard" element={<h1>Shop dashboard</h1>} />
    </Routes>
  )
  renderWithRouter(
    liveNotifications ? (
      <InvitationNotifications>{routes}</InvitationNotifications>
    ) : (
      routes
    ),
    { route },
  )
  return { user: userEvent.setup(), memberships, sessionId }
}

it('updates both unread indicators when an idle account without a shop receives an SSE hint', async () => {
  const pending: (typeof invitation)[] = []
  let inboxRequests = 0
  let streamController: ReadableStreamDefaultController<Uint8Array> | undefined
  server.use(
    http.get(apiPath(inbox), () => {
      inboxRequests++
      return HttpResponse.json({ invitations: pending })
    }),
    http.get(apiPath(`${inbox}/events`), ({ request }) => {
      expect(request.headers.has('x-shop-id')).toBe(false)
      expect(request.headers.get('x-session-id')).toBeTruthy()
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          streamController = controller
        },
        cancel() {
          streamController = undefined
        },
      })
      return new HttpResponse(stream, {
        headers: { 'Content-Type': 'text/event-stream' },
      })
    }),
  )

  await openInbox(false, '/settings', true)
  try {
    await waitFor(() => {
      expect(streamController).toBeDefined()
    })
    await waitFor(() => {
      expect(inboxRequests).toBeGreaterThan(0)
    })
    expect(screen.getByRole('link', { name: 'Settings' })).toBeVisible()
    expect(
      screen.getByRole('link', { name: /Shop invitations/i }),
    ).toBeVisible()

    pending.push({ ...invitation, readAt: null })
    requireTestValue(streamController).enqueue(
      new TextEncoder().encode('event: invitations-changed\ndata: {}\n\n'),
    )

    expect(
      await screen.findByRole('link', {
        name: 'Settings, new shop invitations',
      }),
    ).toBeVisible()
    expect(
      await screen.findByRole('link', {
        name: /Shop invitations.*1 new invitation/i,
      }),
    ).toBeVisible()
  } finally {
    streamController?.close()
  }
})

it('shows unread invites in Settings and marks only the unread invitations shown in the inbox', async () => {
  const first = {
    ...invitation,
    id: 'unread-1',
    shopName: 'New Shop',
    readAt: null,
  }
  const late = {
    ...invitation,
    id: 'unread-2',
    shopName: 'Late Shop',
    readAt: null,
  }
  const pending = [invitation, first]
  const batches: string[][] = []
  server.use(
    http.get(apiPath(inbox), () => HttpResponse.json({ invitations: pending })),
    http.post(apiPath(`${inbox}/read`), async ({ request }) => {
      const payload: unknown = await request.json()
      const { invitationIds } = z
        .object({ invitationIds: z.array(z.string()) })
        .parse(payload)
      batches.push(invitationIds)
      expect(request.headers.get('x-csrf-token')).toBe('invite-proof')
      expect(request.headers.has('x-shop-id')).toBe(false)
      expect(screen.getByRole('heading', { name: 'New Shop' })).toBeVisible()
      for (const row of pending) {
        if (invitationIds.includes(row.id))
          row.readAt = '2026-01-02T00:00:00.000Z'
      }
      return new HttpResponse(null, { status: 204 })
    }),
  )
  const { user } = await openInbox(false, '/settings')
  const invites = await screen.findByRole('link', {
    name: /Shop invitations.*1 new invitation/i,
  })
  expect(batches).toEqual([])
  await user.click(invites)
  await waitFor(() => {
    expect(batches).toEqual([[first.id]])
  })
  const backLink = within(screen.getByRole('main')).getByRole('link', {
    name: 'Settings',
  })
  expect(backLink).toHaveAttribute('href', '/settings')
  expect(
    screen.getByRole('heading', { level: 1, name: 'Shop invitations' }),
  ).toBeVisible()
  expect(screen.queryByRole('button', { name: /sign out/i })).toBeNull()
  await user.click(backLink)
  expect(
    await screen.findByRole('link', { name: /Shop invitations.*2 pending/i }),
  ).toBeVisible()

  pending.push(late)
  await user.click(screen.getByRole('link', { name: /Sign-in & security/i }))
  expect(
    await screen.findByRole('heading', { name: 'Sign-in & security' }),
  ).toBeVisible()
  await user.click(screen.getByRole('link', { name: /Settings/i }))
  await user.click(
    await screen.findByRole('link', {
      name: /Shop invitations.*1 new invitation/i,
    }),
  )
  await waitFor(() => {
    expect(batches).toEqual([[first.id], [late.id]])
  })
})

it.each([false, true])(
  'accepts an invitation and waits for Open shop (existing shop: %s)',
  async (hasShop) => {
    let pending = true
    server.use(
      http.get(apiPath(inbox), ({ request }) => {
        expect(request.headers.has('x-shop-id')).toBe(false)
        return HttpResponse.json({ invitations: pending ? [invitation] : [] })
      }),
    )
    const { user, memberships, sessionId } = await openInbox(hasShop)
    server.use(
      http.post(apiPath(`${inbox}/${invitation.id}/accept`), ({ request }) => {
        expect(request.headers.has('x-shop-id')).toBe(false)
        expect(request.headers.get('x-session-id')).toBe(sessionId)
        expect(request.headers.get('x-csrf-token')).toBe('invite-proof')
        expect(request.body).toBeNull()
        pending = false
        memberships.push({
          shop: invitedShop,
          role: 'admin',
          permissions: ['settings.view'],
        })
        return HttpResponse.json({
          membership: { shopId: invitedShop.id, role: 'admin' },
        })
      }),
    )
    expect(await screen.findByText(invitedShop.name)).toBeVisible()
    expect(screen.getByText('Admin')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Accept' }))
    const openShop = await screen.findByRole('button', { name: 'Open shop' })
    expect(openShop).toBeEnabled()
    expect(
      screen.getByRole('heading', { level: 1, name: 'Shop invitations' }),
    ).toBeVisible()
    expect(
      within(screen.getByRole('main')).getByRole('link', { name: 'Settings' }),
    ).toHaveAttribute('href', '/settings')
    expect(screen.queryByRole('button', { name: /sign out/i })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Accept' })).toBeNull()
    if (hasShop)
      expect(localStorage.getItem(activeShopKey)).toBe(existingShop.id)
    await user.click(openShop)
    expect(
      await screen.findByRole('heading', { name: 'Shop dashboard' }),
    ).toBeVisible()
    expect(localStorage.getItem(activeShopKey)).toBe(invitedShop.id)
  },
)

it.each([204, 404, 409])(
  'refreshes the inbox after a decline response (%s)',
  async (status) => {
    let pending = true
    server.use(
      http.get(apiPath(inbox), () =>
        HttpResponse.json({ invitations: pending ? [invitation] : [] }),
      ),
      http.post(apiPath(`${inbox}/${invitation.id}/decline`), () => {
        pending = false
        return new HttpResponse(null, { status })
      }),
    )
    const { user } = await openInbox()
    await user.click(await screen.findByRole('button', { name: 'Decline' }))
    const notice =
      status === 204
        ? 'Invitation declined.'
        : 'This invitation is no longer pending.'
    expect(await screen.findByText(notice)).toBeVisible()
    expect(screen.getByText('No pending invitations')).toBeVisible()
    expect(localStorage.getItem(activeShopKey)).toBeNull()
  },
)

it('reconciles a lost response without replaying the decision', async () => {
  let finish!: () => void
  const response = new Promise<void>((resolve) => {
    finish = resolve
  })
  let pending = true
  let writes = 0
  server.use(
    http.get(apiPath(inbox), () =>
      HttpResponse.json({ invitations: pending ? [invitation] : [] }),
    ),
    http.post(apiPath(`${inbox}/${invitation.id}/accept`), async () => {
      writes++
      await response
      pending = false
      return HttpResponse.error()
    }),
  )
  const { user } = await openInbox()
  await user.click(await screen.findByRole('button', { name: 'Accept' }))
  expect(screen.getByRole('button', { name: 'Decline' })).toBeDisabled()
  finish()
  expect(
    await screen.findByText(/Couldn’t confirm your response/),
  ).toBeVisible()
  expect(screen.getByText('No pending invitations')).toBeVisible()
  expect(writes).toBe(1)
})

it('shows a loading state, a retryable error, and then the empty inbox', async () => {
  let fail!: () => void
  const firstResponse = new Promise<void>((resolve) => {
    fail = resolve
  })
  let attempts = 0
  server.use(
    http.get(apiPath(inbox), async () => {
      attempts++
      if (attempts === 1) {
        await firstResponse
        return new HttpResponse(null, { status: 503 })
      }
      return HttpResponse.json({ invitations: [] })
    }),
  )
  const { user } = await openInbox()
  expect(screen.getByText('Loading invitations…')).toBeInTheDocument()
  expect(screen.queryByText('No pending invitations')).toBeNull()
  fail()
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Couldn’t load invitations.',
  )
  await user.click(screen.getByRole('button', { name: 'Try again' }))
  expect(await screen.findByText('No pending invitations')).toBeVisible()
})
