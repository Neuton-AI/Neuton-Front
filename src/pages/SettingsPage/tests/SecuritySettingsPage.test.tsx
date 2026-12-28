import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { Route, Routes } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { type DeviceSession, restoreSession } from '@/features/auth/auth'
import { apiPath } from '@/test/mocks/handlers/context'
import { server } from '@/test/mocks/server'
import { renderWithRouter } from '@/test/render'
import { requireTestValue } from '@/test/requireTestValue'
import { SecuritySettingsPage } from '../components/SecuritySettingsPage'

const email = 'baker@example.test'
const sessionId = 'security-settings-session'

function makeDevice(overrides: Partial<DeviceSession> = {}): DeviceSession {
  const now = new Date().toISOString()
  const expires = new Date(Date.now() + 60_000).toISOString()
  return {
    id: 'device-1',
    deviceLabel: 'iPhone · Safari',
    createdAt: now,
    lastActivityAt: now,
    idleExpiresAt: expires,
    absoluteExpiresAt: expires,
    nextRenewalAt: expires,
    current: true,
    ...overrides,
  }
}

function serveSecuritySession(
  methods: { hasPassword: boolean; googleLinked: boolean },
  options: {
    googleEnabled?: boolean
    sessions?: DeviceSession[]
    sessionIdOverride?: string
  } = {},
) {
  const googleEnabled = options.googleEnabled ?? true
  const sessions = options.sessions ?? [
    makeDevice({
      id: sessionId,
      deviceLabel: 'iPhone · Safari',
      current: true,
    }),
    makeDevice({
      id: 'device-desktop',
      deviceLabel: 'MacBook · Chrome',
      current: false,
    }),
  ]
  let activeSessionId = options.sessionIdOverride ?? sessionId
  const lastActivityAt = new Date().toISOString()
  const expires = new Date(Date.now() + 60_000).toISOString()

  server.use(
    http.get(apiPath('/session'), () =>
      HttpResponse.json({
        user: { id: 'security-user', email, avatarUrl: null, fullName: null },
        memberships: [],
        session: {
          id: activeSessionId,
          lastActivityAt,
          idleExpiresAt: expires,
          absoluteExpiresAt: expires,
          nextRenewalAt: expires,
        },
        ...methods,
      }),
    ),
    http.get(apiPath('/auth/google/status'), () =>
      HttpResponse.json({ enabled: googleEnabled }),
    ),
    http.post(apiPath('/auth/csrf'), () =>
      HttpResponse.json({ token: 'security-csrf-proof' }),
    ),
    http.get(apiPath('/auth/sessions'), () => HttpResponse.json({ sessions })),
    http.get(apiPath('/invitations'), () =>
      HttpResponse.json({ invitations: [] }),
    ),
  )

  return {
    setSessionId(nextId: string) {
      activeSessionId = nextId
    },
  }
}

function renderSecurityPage(route = '/settings/security') {
  return renderWithRouter(
    <Routes>
      <Route path="/settings/security" element={<SecuritySettingsPage />} />
      <Route path="/signin" element={<div>Sign in screen</div>} />
    </Routes>,
    { route },
  )
}

describe('SecuritySettingsPage', () => {
  it('renders unified header, Google SVG asset, collapsed password form, and omits Sign out / Delete shop', async () => {
    serveSecuritySession({ hasPassword: true, googleLinked: true })
    await restoreSession()

    const { container } = renderSecurityPage()

    const backLink = within(screen.getByRole('main')).getByRole('link', {
      name: 'Settings',
    })
    expect(backLink).toHaveAttribute('href', '/settings')
    expect(
      screen.getByRole('heading', { level: 1, name: 'Sign-in & security' }),
    ).toBeInTheDocument()
    expect(screen.getByText(email)).toBeInTheDocument()

    expect(screen.getByText('Password set')).toBeInTheDocument()
    expect(screen.queryByLabelText('Current password')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('New password')).not.toBeInTheDocument()

    const googleImg = container.querySelector('img[src="/icons/google.svg"]')
    expect(googleImg).not.toBeNull()
    expect(screen.getByText('Connected')).toHaveClass(
      'text-semantic-success-strong',
    )

    expect(screen.queryByText('Manage sessions')).not.toBeInTheDocument()
    expect(await screen.findByText('iPhone · Safari')).toBeInTheDocument()
    expect(screen.getByText('This device · Active now')).toBeInTheDocument()
    expect(screen.getByText('MacBook · Chrome')).toBeInTheDocument()
    expect(screen.getByText('2 sessions')).toBeInTheDocument()

    expect(
      screen.getByRole('button', { name: 'Sign out of all devices' }),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Sign out' }),
    ).not.toBeInTheDocument()
    expect(screen.queryByText(/Delete shop/i)).not.toBeInTheDocument()
  })

  it('expands PasswordChangeForm inline on Change, collapses on Cancel, and collapses on successful password change', async () => {
    const methods = { hasPassword: true, googleLinked: false }
    const securitySession = serveSecuritySession(methods)
    const setSessionId = (nextId: string) => {
      securitySession.setSessionId(nextId)
    }
    server.use(
      http.post(apiPath('/profile/password'), () => {
        setSessionId('security-settings-session-rotated')
        return HttpResponse.json({ ok: true })
      }),
    )

    await restoreSession()
    renderSecurityPage()
    const user = userEvent.setup()

    const changeButton = screen.getByRole('button', { name: 'Change' })
    expect(changeButton).toHaveAttribute('aria-expanded', 'false')
    await user.click(changeButton)

    expect(screen.getByLabelText('Current password')).toBeInTheDocument()
    expect(screen.getByLabelText('New password')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveAttribute(
      'aria-expanded',
      'true',
    )

    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByLabelText('Current password')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Change' }))
    await user.type(
      screen.getByLabelText('Current password'),
      'old-password-123',
    )
    await user.type(screen.getByLabelText('New password'), 'new-password-456')
    await user.click(screen.getByRole('button', { name: 'Change password' }))

    expect(await screen.findByText('Password changed.')).toBeInTheDocument()
    expect(screen.queryByLabelText('Current password')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Change' })).toBeInTheDocument()
  })

  it('guards Google unlink until a password is added, then confirms unlink via ConfirmDialog', async () => {
    const methods = { hasPassword: false, googleLinked: true }
    serveSecuritySession(methods)
    const unlinkSpy = vi.fn()
    const newPassword = 'first-security-password'

    server.use(
      http.post(apiPath('/auth/password/add'), async ({ request }) => {
        expect(request.headers.get('x-session-id')).toBe(sessionId)
        expect(request.headers.get('x-csrf-token')).toBe('security-csrf-proof')
        expect(await request.json()).toEqual({ newPassword })
        methods.hasPassword = true
        return new HttpResponse(null, { status: 204 })
      }),
      http.delete(apiPath('/auth/google/link'), ({ request }) => {
        unlinkSpy()
        expect(request.headers.get('x-session-id')).toBe(sessionId)
        expect(request.headers.get('x-csrf-token')).toBe('security-csrf-proof')
        methods.googleLinked = false
        return new HttpResponse(null, { status: 204 })
      }),
    )

    await restoreSession()
    renderSecurityPage()
    const user = userEvent.setup()

    expect(screen.getByText('No password set')).toBeInTheDocument()
    expect(
      screen.getByText(/Add a password before unlinking Google/),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Unlink' }),
    ).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Add' }))
    expect(screen.queryByLabelText('Current password')).not.toBeInTheDocument()
    await user.type(screen.getByLabelText('New password'), newPassword)
    await user.click(screen.getByRole('button', { name: 'Add a password' }))

    expect(await screen.findByText(/Password added\./)).toBeInTheDocument()
    expect(screen.queryByLabelText('New password')).not.toBeInTheDocument()
    expect(screen.getByText('Password set')).toBeInTheDocument()

    const unlinkButton = await screen.findByRole('button', { name: 'Unlink' })
    await user.click(unlinkButton)

    const dialog = within(screen.getByRole('dialog'))
    expect(
      dialog.getByText(
        /Other sessions signed in with Google will be signed out/,
      ),
    ).toBeInTheDocument()
    await user.click(dialog.getByRole('button', { name: 'Cancel' }))
    expect(unlinkSpy).not.toHaveBeenCalled()
    await waitFor(() => {
      expect(document.querySelector('[role="dialog"]')).toBeNull()
    })

    await user.click(unlinkButton)
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', {
        name: 'Unlink Google',
      }),
    )

    expect(await screen.findByText('Google unlinked.')).toBeInTheDocument()
    expect(screen.getByText('Not connected')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Link' })).toBeInTheDocument()
    expect(unlinkSpy).toHaveBeenCalledTimes(1)
  })

  it('renders ?google= callback notices and surfaces link start errors', async () => {
    serveSecuritySession({ hasPassword: true, googleLinked: false })
    server.use(
      http.post(apiPath('/auth/google/start'), async ({ request }) => {
        expect(request.headers.get('x-session-id')).toBe(sessionId)
        expect(await request.json()).toEqual({ purpose: 'link' })
        return HttpResponse.json(
          {
            error: {
              code: 'SERVICE_UNAVAILABLE',
              message: 'Google is temporarily unavailable.',
            },
          },
          { status: 503 },
        )
      }),
    )

    await restoreSession()
    renderSecurityPage('/settings/security?google=canceled')
    const user = userEvent.setup()

    expect(
      screen.getByText('Google linking was canceled. You can try again.'),
    ).toBeInTheDocument()

    const linkButton = await screen.findByRole('button', { name: 'Link' })
    await user.click(linkButton)

    expect(
      await screen.findByText('Google is temporarily unavailable.'),
    ).toBeInTheDocument()
    expect(linkButton).toBeEnabled()
  })

  it('retries Google availability check on error and hides actions when Google is disabled', async () => {
    serveSecuritySession(
      { hasPassword: true, googleLinked: true },
      { googleEnabled: false },
    )
    let attempts = 0
    server.use(
      http.get(apiPath('/auth/google/status'), () => {
        attempts += 1
        if (attempts === 1) {
          return new HttpResponse(null, { status: 503 })
        }
        return HttpResponse.json({ enabled: false })
      }),
    )

    await restoreSession()
    renderSecurityPage()
    const user = userEvent.setup()

    const retryButton = await screen.findByRole('button', {
      name: 'Check again',
    })
    expect(
      screen.getByText('Google sign-in status could not be checked.'),
    ).toBeInTheDocument()

    await user.click(retryButton)
    expect(screen.getByText('Connected')).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Unlink' }),
    ).not.toBeInTheDocument()
  })

  it('auto-loads active devices, ends individual sessions, and recovers from session list errors', async () => {
    serveSecuritySession({ hasPassword: true, googleLinked: false })
    let listAttempts = 0
    const endedIds: string[] = []

    server.use(
      http.get(apiPath('/auth/sessions'), () => {
        listAttempts += 1
        if (listAttempts === 1) {
          return new HttpResponse(null, { status: 503 })
        }
        return HttpResponse.json({
          sessions: [
            makeDevice({
              id: sessionId,
              deviceLabel: 'iPhone · Safari',
              current: true,
            }),
            makeDevice({
              id: 'device-other',
              deviceLabel: null,
              current: false,
            }),
          ],
        })
      }),
      http.delete(apiPath('/auth/sessions/:id'), ({ params }) => {
        endedIds.push(String(params.id))
        return new HttpResponse(null, { status: 204 })
      }),
    )

    await restoreSession()
    renderSecurityPage()
    const user = userEvent.setup()

    expect(
      await screen.findByText('Sessions could not be loaded.'),
    ).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Try again' }))

    expect(await screen.findByText('iPhone · Safari')).toBeInTheDocument()
    expect(screen.getByText('Unknown')).toBeInTheDocument()
    expect(screen.getByText('2 sessions')).toBeInTheDocument()

    const list = screen.getByRole('list', { name: 'Active devices' })
    const rows = within(list).getAllByRole('listitem')
    expect(rows).toHaveLength(2)

    await user.click(
      within(requireTestValue(rows[1])).getByRole('button', { name: 'End' }),
    )

    expect(endedIds).toEqual(['device-other'])
    expect(screen.queryByText('Unknown')).not.toBeInTheDocument()
    expect(screen.getByText('1 session')).toBeInTheDocument()
  })

  it('signs out of all devices and navigates to /signin', async () => {
    serveSecuritySession({ hasPassword: true, googleLinked: false })
    const logoutAllSpy = vi.fn()

    server.use(
      http.post(apiPath('/auth/logout-all'), () => {
        logoutAllSpy()
        return new HttpResponse(null, { status: 204 })
      }),
    )

    await restoreSession()
    renderSecurityPage()
    const user = userEvent.setup()

    await screen.findByText('iPhone · Safari')
    await user.click(
      screen.getByRole('button', { name: 'Sign out of all devices' }),
    )

    expect(logoutAllSpy).toHaveBeenCalledTimes(1)
    expect(await screen.findByText('Sign in screen')).toBeInTheDocument()
  })
})
