import { z } from 'zod'
import 'fake-indexeddb/auto'
import { BroadcastChannel as WorkerBroadcastChannel } from 'node:worker_threads'
import { act, waitFor } from '@testing-library/react'
import { HttpResponse, http } from 'msw'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { PendingWrite } from '@/features/sync/types'
import { buildShop } from '@/test/factories/shops.factory'
import { apiPath } from '@/test/mocks/handlers/context'
import { server } from '@/test/mocks/server'
import { renderHookWithProviders } from '@/test/render'

const user = {
  id: 'u1',
  email: 'neuton@example.test',
  fullName: 'Test User',
  avatarUrl: null,
}
const credentials = { email: user.email, password: 'a long test password' }
const shop = buildShop({ id: 'confirmed-shop' })
const expires = new Date(Date.now() + 86_400_000).toISOString()
const session = {
  id: 'session-reference',
  lastActivityAt: new Date().toISOString(),
  idleExpiresAt: expires,
  absoluteExpiresAt: expires,
  nextRenewalAt: expires,
}
const signInMethods = { hasPassword: true, googleLinked: false }
const ownerMembership = {
  role: 'owner',
  shop,
  permissions: ['orders.view', 'orders.view_profit', 'settings.view'],
}
const authorized = () =>
  HttpResponse.json({
    user,
    session,
    ...signInMethods,
    memberships: [ownerMembership],
  })

beforeEach(() => {
  vi.stubGlobal('BroadcastChannel', undefined)
})

afterEach(() => {
  localStorage.clear()
  vi.resetModules()
})

it('keeps the current session and request scope when sync encounters a session-store outage', async () => {
  server.use(
    http.get(apiPath('/session'), authorized),
    http.get(apiPath('/receipts'), () =>
      HttpResponse.json(
        {
          error: {
            code: 'SERVICE_UNAVAILABLE',
            message: 'Session store unavailable',
          },
        },
        { status: 503 },
      ),
    ),
  )
  const auth = await import('./auth')
  await auth.restoreSession()
  const { apiFetch, requestScopeSignal } = await import('@/lib/api')
  const signal = requestScopeSignal(user.id, shop.id)
  const { result } = renderHookWithProviders(auth.useAuth)
  await act(async () => {
    await expect(
      apiFetch('/receipts', { userId: user.id, shopId: shop.id }),
    ).rejects.toMatchObject({ status: 503 })
  })
  expect(result.current.sessionId).toBe(session.id)
  expect(signal?.aborted).toBe(false)
})

it('silently rechecks the session and retries a request rejected with 401', async () => {
  let checks = 0
  server.use(
    http.get(apiPath('/session'), authorized),
    http.get(apiPath('/receipts'), () => {
      checks++
      if (checks === 1) return new HttpResponse(null, { status: 401 })
      return HttpResponse.json({ ok: true })
    }),
  )
  const auth = await import('./auth')
  await auth.restoreSession()
  const { apiFetch } = await import('@/lib/api')
  await expect(
    apiFetch('/receipts', { userId: user.id, shopId: shop.id }),
  ).resolves.toEqual({ ok: true })
  const { result } = renderHookWithProviders(auth.useAuth)
  expect(result.current.sessionId).toBe(session.id)
  expect(checks).toBe(2)
})

it('preserves an established session when a background session refresh is unavailable', async () => {
  server.use(http.get(apiPath('/session'), authorized))
  const auth = await import('./auth')
  await auth.restoreSession()
  const { result } = renderHookWithProviders(auth.useAuth)
  server.use(
    http.get(
      apiPath('/session'),
      () => new HttpResponse(null, { status: 503 }),
    ),
  )
  await act(() => auth.restoreSession())
  expect(result.current.sessionId).toBe(session.id)
  expect(result.current.unavailable).toBe(false)
})

it('reads grants from the selected membership and denies unavailable permissions', async () => {
  const memberShop = {
    id: 'member-shop',
    name: 'Member shop',
    currency: 'USD',
    timezone: 'UTC',
    deliveryBaseFee: '0.00',
  }
  server.use(
    http.get(apiPath('/session'), () =>
      HttpResponse.json({
        user,
        session,
        ...signInMethods,
        memberships: [
          ownerMembership,
          {
            shop: memberShop,
            role: 'member',
            permissions: ['payments.record'],
          },
        ],
      }),
    ),
  )
  const auth = await import('./auth')
  const { requestScopeSignal } = await import('@/lib/api')
  const { result } = renderHookWithProviders(() =>
    auth.useShopMemberships(user.id),
  )
  expect(result.current.loading).toBe(true)
  expect(result.current.hasPermission('orders.view_profit')).toBe(false)

  await waitFor(() => {
    expect(result.current.activeShopId).toBe(shop.id)
  })
  expect(result.current.hasPermission('orders.view_profit')).toBe(true)
  expect(result.current.hasPermission('orders.edit')).toBe(false)
  const previousScope = requestScopeSignal(user.id, shop.id)

  const persist = vi
    .spyOn(Storage.prototype, 'setItem')
    .mockImplementationOnce(() => {
      throw new DOMException('Storage unavailable', 'SecurityError')
    })
  try {
    act(() => {
      result.current.setActiveShopId(memberShop.id)
    })
  } finally {
    persist.mockRestore()
  }
  expect(previousScope?.aborted).toBe(true)
  expect(result.current.activeShopId).toBe(memberShop.id)
  expect(result.current.hasPermission('orders.view_profit')).toBe(false)
  expect(result.current.hasPermission('payments.record')).toBe(true)
})

it.each([
  [
    'missing grants',
    { memberships: [{ ...ownerMembership, permissions: undefined }] },
  ],
  [
    'non-array grants',
    {
      memberships: [{ ...ownerMembership, permissions: 'orders.view_profit' }],
    },
  ],
  [
    'unknown grants',
    {
      memberships: [
        {
          ...ownerMembership,
          permissions: ['orders.view_profit', 'orders.unapproved'],
        },
      ],
    },
  ],
  [
    'duplicate grants',
    {
      memberships: [
        {
          ...ownerMembership,
          permissions: ['orders.view_profit', 'orders.view_profit'],
        },
      ],
    },
  ],
  [
    'invalid membership role',
    { memberships: [{ ...ownerMembership, role: 'legacy-admin' }] },
  ],
  [
    'duplicate shop memberships',
    { memberships: [ownerMembership, ownerMembership] },
  ],
  [
    'incomplete shop',
    { memberships: [{ ...ownerMembership, shop: { id: shop.id } }] },
  ],
  ['missing sign-in method flag', { googleLinked: undefined }],
  ['missing user profile field', { user: { ...user, avatarUrl: undefined } }],
  [
    'invalid renewal timestamp',
    { session: { ...session, nextRenewalAt: 'invalid' } },
  ],
])('does not establish a session with %s', async (_name, overrides) => {
  server.use(
    http.get(apiPath('/session'), () =>
      HttpResponse.json({
        user,
        session,
        ...signInMethods,
        memberships: [ownerMembership],
        ...overrides,
      }),
    ),
  )
  const auth = await import('./auth')
  await auth.restoreSession()
  const { result } = renderHookWithProviders(() => ({
    auth: auth.useAuth(),
    shops: auth.useShopMemberships(user.id),
  }))

  expect(result.current.auth.unavailable).toBe(true)
  expect(result.current.auth.session).toBeNull()
  expect(result.current.shops.memberships).toEqual([])
  expect(result.current.shops.hasPermission('orders.view_profit')).toBe(false)
})

it('revokes an established request scope when a refresh returns malformed grants', async () => {
  server.use(http.get(apiPath('/session'), authorized))
  const auth = await import('./auth')
  const { requestScopeSignal } = await import('@/lib/api')
  const { currentOrderCacheAccess } = await import(
    '@/features/orders/cacheProjection'
  )
  await auth.restoreSession()
  const { result } = renderHookWithProviders(() =>
    auth.useShopMemberships(user.id),
  )
  const oldRequest = requestScopeSignal(user.id, shop.id)
  expect(result.current.hasPermission('orders.view_profit')).toBe(true)
  server.use(
    http.get(apiPath('/session'), () =>
      HttpResponse.json({
        user,
        session,
        ...signInMethods,
        memberships: [
          { ...ownerMembership, permissions: ['orders.view_profit', null] },
        ],
      }),
    ),
  )

  await act(() => auth.restoreSession())

  expect(oldRequest?.aborted).toBe(true)
  expect(result.current.activeShopId).toBeNull()
  expect(result.current.hasPermission('orders.view_profit')).toBe(false)
  expect(currentOrderCacheAccess(`${user.id}:${shop.id}`)).toEqual({
    profit: false,
    payments: false,
  })

  server.use(http.get(apiPath('/session'), authorized))
  await act(() => auth.restoreSession())
  expect(result.current.hasPermission('orders.view_profit')).toBe(true)
})

it('cancels a late Owner response and clears queries when switching to a Member shop', async () => {
  const memberShop = buildShop({ id: 'member-switch' })
  server.use(
    http.get(apiPath('/session'), () =>
      HttpResponse.json({
        user,
        session,
        ...signInMethods,
        memberships: [
          { shop, role: 'owner', permissions: ['orders.view_profit'] },
          { shop: memberShop, role: 'member', permissions: ['payments.view'] },
        ],
      }),
    ),
  )
  let requested!: () => void
  let release!: () => void
  const started = new Promise<void>((resolve) => {
    requested = resolve
  })
  const delayed = new Promise<void>((resolve) => {
    release = resolve
  })
  server.use(
    http.get(apiPath('/orders/late'), async () => {
      requested()
      await delayed
      return HttpResponse.json({ order: { netProfit: 42 } })
    }),
  )
  const auth = await import('./auth')
  const { apiFetch } = await import('@/lib/api')
  const { bindRequestScopeCache } = await import('@/lib/queryClient')
  await auth.restoreSession()
  const { result, queryClient } = renderHookWithProviders(() =>
    auth.useShopMemberships(user.id),
  )
  const unbind = bindRequestScopeCache(queryClient)
  const key = ['order', shop.id, 'late']
  queryClient.setQueryData(key, { order: { netProfit: 25 } })
  const pending = apiFetch('/orders/late', { userId: user.id, shopId: shop.id })
  const rejected = expect(pending).rejects.toMatchObject({ name: 'AbortError' })
  try {
    await started
    act(() => {
      result.current.setActiveShopId(memberShop.id)
    })
    expect(queryClient.getQueryData(key)).toBeUndefined()
    expect(result.current.hasPermission('orders.view_profit')).toBe(false)
  } finally {
    release()
    unbind()
  }
  await rejected
})

it('refreshes a denied request once, cancels the downgraded scope, and redacts stored order projections', async () => {
  let role = 'owner'
  let checks = 0
  let denials = 0
  const permissions = () =>
    role === 'owner'
      ? ['orders.view', 'orders.view_profit', 'payments.view']
      : ['orders.view', 'payments.view']
  server.use(
    http.get(apiPath('/session'), () => {
      checks++
      return HttpResponse.json({
        user,
        session,
        ...signInMethods,
        memberships: [{ shop, role, permissions: permissions() }],
      })
    }),
    http.get(apiPath('/shop-settings'), () => {
      denials++
      return HttpResponse.json(
        { error: { code: 'FORBIDDEN', message: 'Forbidden' } },
        { status: 403 },
      )
    }),
  )
  const auth = await import('./auth')
  const store = await import('@/features/sync/store')
  const { apiFetch, requestScopeSignal } = await import('@/lib/api')
  const { bindRequestScopeCache } = await import('@/lib/queryClient')
  await auth.restoreSession()
  const scope = `${user.id}:${shop.id}`
  const key = `${scope}:order:pending`
  const ownerData = {
    id: 'pending',
    totalAmount: '44.00',
    netProfit: 20,
    items: [{ unitCost: '24.00', unitPrice: '44.00' }],
  }
  const write: PendingWrite = {
    key: 'permission-work',
    scope,
    documentKey: key,
    id: 'permission-work',
    operation: 'edit',
    method: 'PATCH',
    path: '/orders/pending',
    updatedAt: 5,
    baseVersion: 4,
    body: { customerName: 'Draft' },
  }
  await store.transaction(['documents', 'writes'], (tx) => {
    tx.objectStore('documents').put({
      key,
      scope,
      kind: 'order',
      id: 'pending',
      data: ownerData,
      serverData: ownerData,
      syncStatus: 'pending-push',
      updatedAt: 5,
      serverVersion: 4,
      deleted: false,
    })
    tx.objectStore('writes').put(write)
  })
  const { result, queryClient } = renderHookWithProviders(() =>
    auth.useShopMemberships(user.id),
  )
  const unbind = bindRequestScopeCache(queryClient)
  queryClient.setQueryData(['order', shop.id, 'pending'], { order: ownerData })
  const oldRequest = requestScopeSignal(user.id, shop.id)
  role = 'member'
  try {
    await act(async () => {
      await expect(
        apiFetch('/shop-settings', { userId: user.id, shopId: shop.id }),
      ).rejects.toMatchObject({ status: 403 })
      await expect(
        apiFetch('/shop-settings', { userId: user.id, shopId: shop.id }),
      ).rejects.toMatchObject({ status: 403 })
    })
    expect(checks).toBe(2)
    expect(denials).toBe(2)
    expect(oldRequest?.aborted).toBe(true)
    expect(result.current.hasPermission('orders.view_profit')).toBe(false)
    expect(
      queryClient.getQueryData(['order', shop.id, 'pending']),
    ).toBeUndefined()
    const data = {
      id: 'pending',
      totalAmount: '44.00',
      items: [{ unitPrice: '44.00' }],
    }
    expect(await store.get('documents', key)).toMatchObject({
      data,
      serverData: data,
      syncStatus: 'pending-push',
      serverVersion: 4,
    })
    expect(JSON.stringify(await store.get('documents', key))).not.toMatch(
      /netProfit|unitCost/,
    )
    expect(await store.writes(scope)).toEqual([write])
  } finally {
    unbind()
    await store.dropShopPartition(user.id, shop.id)
  }
})

it('redacts cached order data at startup and clears synced records when signing out', async () => {
  server.use(
    http.get(apiPath('/session'), () =>
      HttpResponse.json({
        user,
        session,
        ...signInMethods,
        memberships: [
          {
            shop,
            role: 'member',
            permissions: ['orders.view', 'payments.view'],
          },
        ],
      }),
    ),
    http.post(apiPath('/auth/logout'), () => HttpResponse.json({ ok: true })),
  )
  const auth = await import('./auth')
  const store = await import('@/features/sync/store')
  const { requestScopeSignal } = await import('@/lib/api')
  const scope = `${user.id}:${shop.id}`
  const data = {
    id: 'synced',
    netProfit: 12,
    paymentSummary: { balanceDue: '40.00' },
  }
  const synced = {
    key: `${scope}:order:synced`,
    id: 'synced',
    scope,
    kind: 'order',
    data,
    serverData: data,
    syncStatus: 'synced',
    updatedAt: 8,
    deleted: false,
  }
  const draft = {
    ...synced,
    key: `${scope}:order:draft`,
    id: 'draft',
    syncStatus: 'pending-push',
  }
  const write: PendingWrite = {
    key: 'logout-work',
    id: 'logout-work',
    scope,
    documentKey: draft.key,
    operation: 'edit',
    method: 'PATCH',
    path: '/orders/draft',
    updatedAt: draft.updatedAt + 1,
    baseVersion: draft.updatedAt,
  }
  await store.transaction(['documents', 'writes'], (tx) => {
    tx.objectStore('documents').put(synced)
    tx.objectStore('documents').put(draft)
    tx.objectStore('writes').put(write)
  })
  try {
    await auth.restoreSession()
    expect(await store.get('documents', synced.key)).toMatchObject({
      data: { paymentSummary: { balanceDue: '40.00' } },
    })
    expect(
      JSON.stringify(await store.get('documents', synced.key)),
    ).not.toContain('netProfit')
    const signal = requestScopeSignal(user.id, shop.id)
    const logout = auth.signOut()
    expect(signal?.aborted).toBe(true)
    await logout
    expect(await store.get('documents', synced.key)).toBeUndefined()
    expect(await store.get('documents', draft.key)).toMatchObject({
      syncStatus: 'pending-push',
    })
    expect(JSON.stringify(await store.get('documents', draft.key))).not.toMatch(
      /netProfit|paymentSummary/,
    )
    expect(await store.writes(scope)).toEqual([write])
  } finally {
    await store.dropShopPartition(user.id, shop.id)
  }
})

it('switches away from a removed shop and clears its local data on foreground refresh', async () => {
  const otherShop = buildShop({ id: 'retained-shop' })
  const memberships = [
    { shop, role: 'member', permissions: ['orders.view'] },
    { ...ownerMembership, shop: otherShop },
  ]
  server.use(
    http.get(apiPath('/session'), () =>
      HttpResponse.json({ user, session, ...signInMethods, memberships }),
    ),
  )
  const auth = await import('./auth')
  await auth.restoreSession()
  const store = await import('@/features/sync/store')
  const { requestScopeSignal } = await import('@/lib/api')
  const oldScope = `${user.id}:${shop.id}`
  const keptScope = `${user.id}:${otherShop.id}`
  const retained = { key: `${keptScope}:fixture`, scope: keptScope }
  await store.transaction(['settings'], (tx) => {
    tx.objectStore('settings').put({
      key: `${oldScope}:fixture`,
      scope: oldScope,
    })
    tx.objectStore('settings').put(retained)
  })
  const oldRequest = requestScopeSignal(user.id, shop.id)
  const { result } = renderHookWithProviders(() => {
    auth.useForegroundSessionRefresh()
    return auth.useShopMemberships(user.id)
  })
  expect(result.current.activeShopId).toBe(shop.id)

  memberships.shift()
  act(() => {
    window.dispatchEvent(new Event('focus'))
  })
  await waitFor(() => {
    expect(result.current.activeShopId).toBe(otherShop.id)
  })
  expect(result.current.memberships.map((item) => item.shopId)).toEqual([
    otherShop.id,
  ])
  expect(oldRequest?.aborted).toBe(true)
  await waitFor(async () => {
    expect(await store.rows('settings', oldScope, z.unknown())).toEqual([])
  })
  expect(await store.rows('settings', keptScope, z.unknown())).toEqual([
    retained,
  ])
  await store.dropShopPartition(user.id, otherShop.id)
})

it('clears the session only after the server confirms it can no longer be restored', async () => {
  server.use(http.get(apiPath('/session'), authorized))
  const auth = await import('./auth')
  await auth.restoreSession()
  const { result } = renderHookWithProviders(auth.useAuth)
  server.use(
    http.get(
      apiPath('/session'),
      () => new HttpResponse(null, { status: 401 }),
    ),
    http.get(
      apiPath('/receipts'),
      () => new HttpResponse(null, { status: 401 }),
    ),
  )
  const { apiFetch } = await import('@/lib/api')
  await act(async () => {
    await expect(
      apiFetch('/receipts', { userId: user.id, shopId: shop.id }),
    ).rejects.toMatchObject({ status: 401 })
  })
  expect(result.current.user).toBeNull()
})

it('shares concurrent silent recovery and limits each failed request to one retry', async () => {
  let sessionReads = 0
  let checks = 0
  let release!: () => void
  const pending = new Promise<void>((resolve) => {
    release = resolve
  })
  server.use(
    http.get(apiPath('/session'), async () => {
      sessionReads++
      if (sessionReads > 1) await pending
      return authorized()
    }),
    http.get(apiPath('/receipts'), () => {
      checks++
      return new HttpResponse(null, { status: 401 })
    }),
  )
  const auth = await import('./auth')
  await auth.restoreSession()
  const { apiFetch } = await import('@/lib/api')
  const first = expect(
    apiFetch('/receipts', { userId: user.id, shopId: shop.id }),
  ).rejects.toMatchObject({ status: 401 })
  const second = expect(
    apiFetch('/receipts', { userId: user.id, shopId: shop.id }),
  ).rejects.toMatchObject({ status: 401 })
  await waitFor(() => {
    expect(checks).toBe(2)
  })
  await waitFor(() => {
    expect(sessionReads).toBe(2)
  })
  release()
  await Promise.all([first, second])
  expect(sessionReads).toBe(2)
  expect(checks).toBe(4)
})

it('retries foreground renewal after an outage without losing the current session', async () => {
  let renewals = 0
  server.use(
    http.get(apiPath('/session'), () =>
      HttpResponse.json({
        user,
        ...signInMethods,
        session: { ...session, nextRenewalAt: new Date(0).toISOString() },
        memberships: [],
      }),
    ),
    http.post(apiPath('/auth/session/renew'), () => {
      renewals++
      if (renewals === 1) return new HttpResponse(null, { status: 503 })
      return HttpResponse.json(session)
    }),
  )
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
  const auth = await import('./auth')
  await auth.restoreSession()
  const { result } = renderHookWithProviders(auth.useAuth)
  auth.renewOnInteraction()
  await waitFor(() => {
    expect(renewals).toBe(1)
  })
  expect(result.current.sessionId).toBe(session.id)
  auth.renewOnInteraction()
  await waitFor(() => {
    expect(result.current.session?.session.nextRenewalAt).toBe(
      session.nextRenewalAt,
    )
  })
  expect(renewals).toBe(2)
})

it.each(['sign_in', 'link'] as const)(
  'finishes Google %s with fresh CSRF proof and refreshes the server session',
  async (purpose) => {
    const calls: string[] = []
    server.use(
      http.get(apiPath('/auth/google/status'), () =>
        HttpResponse.json({ enabled: true }),
      ),
      http.post(apiPath('/auth/session/renew'), () =>
        HttpResponse.json(session),
      ),
      http.post(apiPath('/auth/csrf'), () => {
        calls.push('csrf')
        return HttpResponse.json({ token: `proof-${calls.length}` })
      }),
      http.post(apiPath('/auth/google/complete'), async ({ request }) => {
        calls.push('complete')
        expect(request.headers.get('x-csrf-token')).toBe('proof-2')
        const completion = { completionId: 'completion-fixture' }
        expect(await request.json()).toEqual(
          purpose === 'link' ? { ...completion, purpose } : completion,
        )
        return HttpResponse.json({ outcome: 'completed' })
      }),
      http.get(apiPath('/session'), () => {
        calls.push('session')
        return authorized()
      }),
    )
    const auth = await import('./auth')
    expect(await auth.googleSignInAvailable()).toBe(true)
    expect(calls).toEqual([])
    const { apiFetch } = await import('@/lib/api')
    await apiFetch('/auth/session/renew', { method: 'POST' })
    await auth.completeGoogleSignIn('completion-fixture', purpose)
    expect(calls).toEqual(['csrf', 'csrf', 'complete', 'session'])
    const { result } = renderHookWithProviders(auth.useAuth)
    expect(result.current.user).toEqual(user)
  },
)

it('keeps a pending unlink from racing a password change and refreshes the existing session', async () => {
  let linked = true
  const change = vi.fn()
  let beginUnlink!: () => void
  const unlinkStarted = new Promise<void>((resolve) => {
    beginUnlink = resolve
  })
  let releaseUnlink!: () => void
  const unlinkPending = new Promise<void>((resolve) => {
    releaseUnlink = resolve
  })
  server.use(
    http.get(apiPath('/session'), () =>
      HttpResponse.json({
        user,
        session,
        memberships: [],
        googleLinked: linked,
        hasPassword: true,
      }),
    ),
    http.delete(apiPath('/auth/google/link'), async () => {
      beginUnlink()
      await unlinkPending
      linked = false
      return new HttpResponse(null, { status: 204 })
    }),
    http.post(apiPath('/profile/password'), () => {
      change()
      return HttpResponse.json({ ok: true })
    }),
  )
  const auth = await import('./auth')
  await auth.restoreSession()
  const pending = auth.unlinkGoogle()
  await unlinkStarted
  try {
    await expect(
      auth.changePassword({
        currentPassword: 'current password',
        newPassword: 'new password',
      }),
    ).rejects.toMatchObject({ code: 'SIGN_IN_METHOD_BUSY' })
  } finally {
    releaseUnlink()
  }
  await pending
  expect(change).not.toHaveBeenCalled()
  const { result } = renderHookWithProviders(auth.useAuth)
  expect(result.current.sessionId).toBe(session.id)
  expect(result.current.session?.googleLinked).toBe(false)
})

it('refreshes the password flag when another session already set the first password', async () => {
  let hasPassword = false
  server.use(
    http.get(apiPath('/session'), () =>
      HttpResponse.json({
        user,
        session,
        memberships: [],
        googleLinked: true,
        hasPassword,
      }),
    ),
    http.post(apiPath('/auth/password/add'), () => {
      hasPassword = true
      return HttpResponse.json(
        {
          error: {
            code: 'PASSWORD_ALREADY_SET',
            message: 'Use Change password to update your existing password.',
          },
        },
        { status: 409 },
      )
    }),
  )
  const auth = await import('./auth')
  await auth.restoreSession()
  await expect(auth.addPassword('another new password')).rejects.toMatchObject({
    code: 'PASSWORD_ALREADY_SET',
  })
  const { result } = renderHookWithProviders(auth.useAuth)
  expect(result.current.sessionId).toBe(session.id)
  expect(result.current.session?.hasPassword).toBe(true)
})

it('signs up with a CSRF proof and restores only server-confirmed shops after reload', async () => {
  let signedIn = false
  server.use(
    http.post(apiPath('/auth/signup'), async ({ request }) => {
      expect(request.credentials).toBe('same-origin')
      expect(request.headers.get('x-csrf-token')).toBe('test-csrf')
      expect(request.headers.has('authorization')).toBe(false)
      expect(await request.json()).toEqual({
        ...credentials,
        fullName: user.fullName,
      })
      signedIn = true
      return HttpResponse.json({ user }, { status: 201 })
    }),
    http.get(apiPath('/session'), () =>
      signedIn ? authorized() : new HttpResponse(null, { status: 401 }),
    ),
  )
  localStorage.setItem('neuton.activeShopId', 'stale-shop')
  const auth = await import('./auth')
  await auth.signUp({ ...credentials, fullName: user.fullName })
  expect(localStorage.getItem('neuton.activeShopId')).toBe(shop.id)
  expect(JSON.stringify(localStorage)).not.toContain(session.id)
  vi.resetModules()
  const fresh = await import('./auth')
  const { result } = renderHookWithProviders(() => {
    const current = fresh.useAuth()
    return { current, shops: fresh.useShopMemberships(current.user?.id) }
  })
  expect(result.current.current.loading).toBe(true)
  await waitFor(() => {
    expect(result.current.current.user).toEqual(user)
  })
  expect(result.current.shops.activeShopId).toBe(shop.id)
})

it('surfaces bad credentials and distinguishes restore outage from anonymous', async () => {
  server.use(
    http.post(apiPath('/auth/signin'), async ({ request }) => {
      const input = await request.json()
      if (JSON.stringify(input) === JSON.stringify(credentials))
        return HttpResponse.json({ user })
      return HttpResponse.json(
        {
          error: { code: 'UNAUTHORIZED', message: 'Invalid email or password' },
        },
        { status: 401 },
      )
    }),
    http.get(
      apiPath('/session'),
      () => new HttpResponse(null, { status: 503 }),
    ),
  )
  const auth = await import('./auth')
  const actions = vi.spyOn(
    await import('@/lib/telemetry'),
    'recordCustomerAction',
  )
  await expect(
    auth.signIn({ ...credentials, password: 'wrong' }),
  ).rejects.toThrow('Invalid email or password')
  expect(actions).toHaveBeenCalledExactlyOnceWith(
    {
      operation: 'auth.sign_in',
      stage: 'submit',
      outcome: 'rejected',
      httpStatus: 401,
      diagnosticId: undefined,
    },
    expect.any(Number),
  )
  const { result } = renderHookWithProviders(auth.useAuth)
  await waitFor(() => {
    expect(result.current.unavailable).toBe(true)
  })
  expect(result.current.user).toBeNull()
  expect(result.current.message).toBeUndefined()
  await act(async () => {
    await expect(auth.signIn(credentials)).rejects.toMatchObject({
      code: 'SESSION_CONFIRMATION_FAILED',
    })
  })
  expect(actions).toHaveBeenNthCalledWith(
    2,
    { operation: 'auth.sign_in', stage: 'confirm', outcome: 'unconfirmed' },
    expect.any(Number),
  )
  server.use(http.get(apiPath('/session'), authorized))
  await act(() => auth.signIn(credentials))
  expect(actions).toHaveBeenNthCalledWith(
    3,
    { operation: 'auth.sign_in', stage: 'confirm', outcome: 'succeeded' },
    expect.any(Number),
  )
  expect(result.current.user).toEqual(user)
})

it('requires recent foreground interaction and shares concurrent renewal calls', async () => {
  let renewals = 0
  server.use(
    http.get(apiPath('/session'), () =>
      HttpResponse.json({
        user,
        ...signInMethods,
        session: { ...session, nextRenewalAt: new Date(0).toISOString() },
        memberships: [],
      }),
    ),
    http.post(apiPath('/auth/session/renew'), () => {
      renewals++
      return HttpResponse.json(session)
    }),
  )
  const auth = await import('./auth')
  const visibility = vi.spyOn(document, 'visibilityState', 'get')
  visibility.mockReturnValue('hidden')
  await auth.restoreSession()
  auth.renewOnInteraction()
  expect(renewals).toBe(0)
  visibility.mockReturnValue('visible')
  auth.renewOnInteraction()
  auth.renewOnInteraction()
  await waitFor(() => {
    expect(renewals).toBe(1)
  })
})

it('reports an unconfirmed logout-all separately when the current session is lost', async () => {
  server.use(
    http.get(apiPath('/session'), authorized),
    http.post(apiPath('/auth/logout-all'), () => HttpResponse.error()),
  )
  const auth = await import('./auth')
  const { result } = renderHookWithProviders(auth.useAuth)
  await waitFor(() => {
    expect(result.current.user).toEqual(user)
  })
  await act(async () => {
    await expect(auth.signOut(true)).rejects.toThrow()
  })
  expect(result.current.message).toBe(
    'Sign-out everywhere could not be confirmed.',
  )
  await act(() => auth.restoreSession())
  expect(result.current.user).toBeNull()
  expect(result.current.message).toBe(
    'Sign-out everywhere could not be confirmed.',
  )
  server.use(
    http.get(
      apiPath('/session'),
      () => new HttpResponse(null, { status: 401 }),
    ),
  )
  await act(() => auth.restoreSession())
  expect(result.current.message).toBe(
    'This browser is signed out. Sign-out everywhere could not be confirmed.',
  )
})

it('synchronizes sign-in and sign-out state across two open tabs', async () => {
  vi.stubGlobal('BroadcastChannel', WorkerBroadcastChannel)
  let active = true
  server.use(
    http.get(apiPath('/session'), () =>
      active ? authorized() : new HttpResponse(null, { status: 401 }),
    ),
    http.post(apiPath('/auth/logout'), () => {
      active = false
      return HttpResponse.json({ ok: true })
    }),
  )
  const secondTab = new WorkerBroadcastChannel('neuton-session')
  try {
    const auth = await import('./auth')
    const store = await import('@/features/sync/store')
    await auth.restoreSession()
    const { result } = renderHookWithProviders(auth.useAuth)
    await waitFor(() => {
      expect(result.current.user).toEqual(user)
    })

    const scope = `${user.id}:${shop.id}`
    await store.transaction(['documents'], (tx) => {
      tx.objectStore('documents').put({
        key: `${scope}:recipe:tab-test`,
        scope,
        kind: 'recipe',
        id: 'tab-test',
        updatedAt: 10,
        serverVersion: 10,
        data: { id: 'tab-test', name: 'Synced' },
        serverData: { id: 'tab-test', name: 'Synced' },
        deleted: false,
        syncStatus: 'synced',
      })
    })

    active = false
    secondTab.postMessage('changed')
    await waitFor(() => {
      expect(result.current.loading).toBe(false)
      expect(result.current.user).toBeNull()
    })

    active = true
    secondTab.postMessage('changed')
    await waitFor(() => {
      expect(result.current.user).toEqual(user)
    })

    const broadcastFromSignOut = new Promise<unknown>((resolve) => {
      secondTab.addEventListener(
        'message',
        (event) => {
          const parsed = z.looseObject({ data: z.unknown() }).safeParse(event)
          if (parsed.success) resolve(parsed.data.data)
        },
        { once: true },
      )
    })
    await act(() => auth.signOut())
    await expect(broadcastFromSignOut).resolves.toBe('changed')
    expect(await store.documents(scope)).toEqual([])
  } finally {
    secondTab.close()
  }
})
