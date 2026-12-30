import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react'
import { z } from 'zod'
import {
  orderCacheAccess,
  setOrderCacheAccess,
} from '@/features/orders/cacheProjection'
import {
  type SessionShop,
  type ShopMembership,
  type ShopPermission,
  shopPermissionSchema,
} from '@/features/shops/types'
import { cacheUploadPolicy } from '@/features/shops/uploadPolicy'
import {
  dropUnlistedShopPartitions,
  logoutCleanup,
  reconcileOrderCache,
} from '@/features/sync/store'
import { scopeFor } from '@/features/sync/types'
import {
  ApiError,
  apiFetch,
  requestScopeRevision,
  requestScopeSignal,
  resetCsrf,
  setRequestSession,
  setRequestShop,
} from '@/lib/api'
import { apiFetchJson } from '@/lib/apiResponse'
import { runInBackground } from '@/lib/runInBackground'
import { customerActionFailure, recordCustomerAction } from '@/lib/telemetry'
import type { GooglePurpose } from './google-return'

const deviceSessionsSchema = z.looseObject({
  sessions: z.array(
    z.looseObject({
      id: z.string(),
      lastActivityAt: z.string(),
      idleExpiresAt: z.string(),
      absoluteExpiresAt: z.string(),
      nextRenewalAt: z.string(),
      deviceLabel: z.string().nullable(),
      createdAt: z.string(),
      current: z.boolean(),
    }),
  ),
})

const sessionMetadataSchema = z.looseObject({
  id: z.string(),
  lastActivityAt: z.string(),
  idleExpiresAt: z.string(),
  absoluteExpiresAt: z.string(),
  nextRenewalAt: z.string(),
})

type Credentials = { email: string; password: string }
export type SessionMetadata = {
  id: string
  lastActivityAt: string
  idleExpiresAt: string
  absoluteExpiresAt: string
  nextRenewalAt: string
}
export type DeviceSession = SessionMetadata & {
  deviceLabel: string | null
  createdAt: string
  current: boolean
}
type SessionMembership = Pick<ShopMembership, 'role'> & {
  shop: SessionShop
  permissions: readonly ShopPermission[]
}
type Session = {
  user: {
    id: string
    email: string
    fullName: string | null
    avatarUrl: string | null
  }
  memberships: SessionMembership[]
  uploadPolicy?: unknown
  session: SessionMetadata
  hasPassword: boolean
  googleLinked: boolean
}
type AuthSnapshot = {
  status: 'loading' | 'authenticated' | 'anonymous' | 'unavailable'
  session: Session | null
  message?: string
}

const activeShopKey = 'neuton.activeShopId'
let selectedShopId = readStoredActiveShopId()
const listeners = new Set<() => void>()
const emptyMemberships: ShopMembership[] = []
const channel =
  typeof window.BroadcastChannel === 'function'
    ? new BroadcastChannel('neuton-session')
    : null
let snapshot: AuthSnapshot = { status: 'loading', session: null }
let revision = 0
let restoring: { revision: number; result: Promise<void> } | undefined
let renewal: Promise<void> | undefined
let changingPassword = false
let changingSignInMethod = false
let signingOut: Promise<void> | undefined
let expiryTimer: ReturnType<typeof setTimeout> | undefined
let logoutUnconfirmed: string | undefined

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function notify() {
  for (const listener of listeners) listener()
}

function readStoredActiveShopId() {
  try {
    return localStorage.getItem(activeShopKey)
  } catch {
    return null
  }
}

function readActiveShopId() {
  return selectedShopId
}

function storeActiveShopId(id: string | null, permissionsChanged = false) {
  setRequestShop(id, permissionsChanged)
  if (id === selectedShopId) return
  selectedShopId = id
  try {
    if (id) localStorage.setItem(activeShopKey, id)
    else localStorage.removeItem(activeShopKey)
  } catch {
    void 0
  }
  notify()
}

async function sessionFailure(status: number) {
  if (changingPassword) return false
  const current = snapshot.session
  await restoreSession()
  return (
    status === 401 &&
    Boolean(
      current &&
        snapshot.session?.session.id === current.session.id &&
        snapshot.status === 'authenticated',
    )
  )
}

function cacheAccess(session: Session | null) {
  return new Map(
    session?.memberships.map(({ shop, permissions }) => [
      `${session.user.id}:${shop.id}`,
      orderCacheAccess(permissions),
    ]),
  )
}

function update(next: AuthSnapshot) {
  const previous = snapshot.session
  const changed =
    previous?.session.id !== next.session?.session.id ||
    previous?.user.id !== next.session?.user.id
  snapshot = next
  setOrderCacheAccess(cacheAccess(next.session))
  if (changed) {
    revision++
    setRequestSession(
      next.session?.user.id ?? null,
      next.session?.session.id ?? null,
      sessionFailure,
    )
    setRequestShop(null)
    if (previous) window.dispatchEvent(new Event('neuton-account-change'))
  }
  if (next.session) {
    const selected = readActiveShopId()
    const memberships = next.session.memberships
    const membership = memberships.find(({ shop }) => shop.id === selected)
    const prior = previous?.memberships.find(({ shop }) => shop.id === selected)
    const permissionsChanged = Boolean(
      prior &&
        membership &&
        (prior.role !== membership.role ||
          prior.permissions.length !== membership.permissions.length ||
          prior.permissions.some(
            (permission) => !membership.permissions.includes(permission),
          )),
    )
    const fallbackShopId = memberships[0]?.shop.id ?? null
    storeActiveShopId(
      membership ? membership.shop.id : fallbackShopId,
      permissionsChanged,
    )
  }
  clearTimeout(expiryTimer)
  if (next.session) {
    const expires = Math.min(
      Date.parse(next.session.session.idleExpiresAt),
      Date.parse(next.session.session.absoluteExpiresAt),
    )
    expiryTimer = setTimeout(
      () => {
        runInBackground(restoreSession())
      },
      Math.max(0, expires - Date.now()),
    )
  }
  notify()
}

async function acceptSession(session: Session | null) {
  if (!session) {
    update({ status: 'unavailable', session: null })
    return false
  }
  const formerUser = snapshot.session?.user.id
  update({ status: 'authenticated', session })
  await Promise.allSettled([
    cacheUploadPolicy(
      session.memberships.map(({ shop }) => scopeFor(session.user.id, shop.id)),
      session.uploadPolicy,
    ),
    dropUnlistedShopPartitions(
      session.user.id,
      session.memberships.map(({ shop }) => shop.id),
    ),
    reconcileOrderCache(cacheAccess(session)),
    formerUser && formerUser !== session.user.id
      ? logoutCleanup(formerUser)
      : undefined,
  ])
  return true
}

const nonEmpty = z.string().refine((value) => value.trim().length > 0)
const timestamp = z.string().refine((value) => {
  const time = Date.parse(value)
  return Number.isFinite(time) && new Date(time).toISOString() === value
})

const sessionShop = z.looseObject({
  id: nonEmpty,
  name: nonEmpty,
  currency: nonEmpty,
  timezone: nonEmpty,
  deliveryBaseFee: nonEmpty,
  slug: nonEmpty.optional(),
  countryCode: nonEmpty.optional(),
  targetProfitMargin: nonEmpty.optional(),
  hourlyLaborCost: nonEmpty.optional(),
  createdAt: nonEmpty.optional(),
  updatedAt: nonEmpty.optional(),
  storeAddress: z.string().nullable().optional(),
})
const sessionSchema = z.looseObject({
  user: z.looseObject({
    id: nonEmpty,
    email: nonEmpty,
    fullName: z.string().nullable(),
    avatarUrl: z.string().nullable(),
  }),
  session: z.looseObject({
    id: nonEmpty,
    lastActivityAt: timestamp,
    idleExpiresAt: timestamp,
    absoluteExpiresAt: timestamp,
    nextRenewalAt: timestamp,
  }),
  memberships: z
    .array(
      z.looseObject({
        shop: sessionShop,
        role: z.enum(['owner', 'admin', 'member']),
        permissions: z
          .array(shopPermissionSchema)
          .refine(
            (permissions) => new Set(permissions).size === permissions.length,
          ),
      }),
    )
    .refine(
      (memberships) =>
        new Set(memberships.map(({ shop }) => shop.id)).size ===
        memberships.length,
    ),
  hasPassword: z.boolean(),
  googleLinked: z.boolean(),
  uploadPolicy: z.unknown().optional(),
})

async function readSession(): Promise<Session | null> {
  const session = sessionSchema.safeParse(await apiFetch('/session'))
  return session.success ? session.data : null
}

export function restoreSession() {
  if (signingOut) return Promise.resolve()
  const started = revision
  if (restoring?.revision === started) return restoring.result
  const result = (async () => {
    try {
      const session = await readSession()
      if (started !== revision || logoutUnconfirmed) return
      await acceptSession(session)
    } catch (error) {
      if (started !== revision) return
      if (error instanceof ApiError && error.status === 401) {
        const userId = snapshot.session?.user.id
        if (logoutUnconfirmed) {
          update({
            status: 'unavailable',
            session: null,
            message: `This browser is signed out. ${logoutUnconfirmed}`,
          })
        } else {
          update({ status: 'anonymous', session: null })
        }
        if (userId) await logoutCleanup(userId).catch(() => undefined)
      } else {
        if (!snapshot.session)
          update({
            status: 'unavailable',
            session: null,
            message: logoutUnconfirmed,
          })
      }
    }
  })()
  restoring = { revision: started, result }
  runInBackground(
    result.finally(() => {
      if (restoring?.result === result) restoring = undefined
    }),
  )
  return result
}

async function authenticate(
  path: string,
  body:
    | (Credentials & { fullName?: string })
    | { completionId: string; purpose?: 'link' },
  notifyOtherTabs = true,
) {
  if (signingOut) await signingOut.catch(() => undefined)
  const started = ++revision
  await apiFetch(path, { method: 'POST', body })
  if (started !== revision) return false
  await confirmSignedInSession(notifyOtherTabs)
  return true
}

async function confirmSignedInSession(notifyOtherTabs: boolean) {
  logoutUnconfirmed = undefined
  resetCsrf()
  await restoreSession()
  if (!snapshot.session) {
    throw new ApiError(
      'Could not sign you in. Please try signing in again.',
      503,
      'SESSION_CONFIRMATION_FAILED',
    )
  }
  if (notifyOtherTabs) channel?.postMessage('changed')
}

async function authenticateWithPassword(
  path: '/auth/signin' | '/auth/signup',
  credentials: Credentials & { fullName?: string },
) {
  const operation = path === '/auth/signin' ? 'auth.sign_in' : 'auth.sign_up'
  const startedAt = performance.now()
  try {
    const confirmed = await authenticate(path, credentials)
    recordCustomerAction(
      {
        operation,
        stage: confirmed ? 'confirm' : 'submit',
        outcome: confirmed ? 'succeeded' : 'canceled',
      },
      startedAt,
    )
  } catch (error) {
    const unconfirmed =
      error instanceof ApiError && error.code === 'SESSION_CONFIRMATION_FAILED'
    recordCustomerAction(
      unconfirmed
        ? { operation, stage: 'confirm', outcome: 'unconfirmed' }
        : { operation, stage: 'submit', ...customerActionFailure(error) },
      startedAt,
    )
    throw error
  }
}

export const signIn = (credentials: Credentials) =>
  authenticateWithPassword('/auth/signin', credentials)
export const signUp = (credentials: Credentials & { fullName: string }) =>
  authenticateWithPassword('/auth/signup', credentials)

export async function googleSignInAvailable() {
  return (
    await apiFetchJson(
      '/auth/google/status',
      {},
      z
        .looseObject({
          enabled: z.boolean(),
        })
        .optional(),
    )
  )?.enabled
}

function requireCurrentSession() {
  if (!snapshot.session)
    throw new ApiError('Sign in again to manage your sign-in methods.', 401)
  return snapshot.session
}

export async function startGoogleSignIn(
  signal: AbortSignal,
  purpose: GooglePurpose = 'sign_in',
) {
  const startedAt = performance.now()
  const operation = 'auth.google_start'
  const stage = 'redirect'
  try {
    const current = purpose === 'link' ? requireCurrentSession() : null
    resetCsrf()
    const { authorizationUrl } = await apiFetchJson(
      '/auth/google/start',
      {
        method: 'POST',
        body: { purpose },
        sessionId: current?.session.id,
        signal: requestScopeSignal(current?.user.id, undefined, signal),
      },
      z.looseObject({
        authorizationUrl: z.string(),
      }),
    )
    signal.throwIfAborted()
    window.location.assign(authorizationUrl)
    recordCustomerAction({ operation, stage, outcome: 'launched' }, startedAt)
  } catch (error) {
    recordCustomerAction(
      { operation, stage, ...customerActionFailure(error) },
      startedAt,
    )
    throw error
  }
}

export async function completeGoogleSignIn(
  completionId: string,
  purpose: GooglePurpose = 'sign_in',
) {
  resetCsrf()
  const body = purpose === 'link' ? { completionId, purpose } : { completionId }
  await authenticate('/auth/google/complete', body, purpose === 'sign_in')
}

export async function retryGoogleSession(purpose: GooglePurpose = 'sign_in') {
  if (signingOut) await signingOut.catch(() => undefined)
  revision++
  await confirmSignedInSession(purpose === 'sign_in')
}

const signInMethodBusy = () =>
  new ApiError(
    'Wait for the current sign-in method change to finish.',
    409,
    'SIGN_IN_METHOD_BUSY',
  )

async function refreshSignInMethods(current: Session, started: number) {
  await restoring?.result
  if (started !== revision) return
  const refreshed = await readSession()
  if (started !== revision) return
  if (refreshed && refreshed.session.id !== current.session.id) {
    throw new ApiError(
      'Your session changed. Reload Profile to check your sign-in methods.',
      409,
    )
  }
  if (!(await acceptSession(refreshed))) {
    throw new Error('Invalid session response')
  }
}

async function changeSignInMethod(
  path: string,
  method: 'POST' | 'DELETE',
  body?: { newPassword: string },
) {
  if (changingPassword || changingSignInMethod) throw signInMethodBusy()
  const current = requireCurrentSession()
  const started = revision
  changingSignInMethod = true
  resetCsrf()
  try {
    try {
      await apiFetch(path, {
        method,
        body,
        sessionId: current.session.id,
        signal: requestScopeSignal(current.user.id),
      })
    } catch (error) {
      if (
        error instanceof ApiError &&
        (error.code === 'PASSWORD_ALREADY_SET' ||
          error.status === 0 ||
          error.status >= 500)
      ) {
        await refreshSignInMethods(current, started).catch(() => undefined)
      }
      throw error
    }
    await refreshSignInMethods(current, started).catch(() => {
      throw new ApiError(
        'Your change was saved. Reload Profile to check your sign-in methods.',
        503,
      )
    })
  } finally {
    changingSignInMethod = false
  }
}

export const addPassword = (newPassword: string) =>
  changeSignInMethod('/auth/password/add', 'POST', { newPassword })
export const unlinkGoogle = () =>
  changeSignInMethod('/auth/google/link', 'DELETE')

export async function changePassword(body: {
  currentPassword: string
  newPassword: string
}) {
  if (changingSignInMethod) throw signInMethodBusy()
  const current = snapshot.session
  if (!current || changingPassword) return 'unconfirmed'

  changingPassword = true
  const started = ++revision
  try {
    await renewal
    if (started !== revision) return 'unconfirmed'

    let confirmed = false
    try {
      const result = await apiFetchJson(
        '/profile/password',
        {
          method: 'POST',
          body,
          sessionId: current.session.id,
          signal: requestScopeSignal(current.user.id),
        },
        z
          .looseObject({
            ok: z.boolean(),
          })
          .optional(),
      )
      confirmed = result?.ok === true
    } catch (error) {
      if (error instanceof ApiError && [400, 429, 503].includes(error.status))
        throw error
    }

    if (started !== revision) return 'unconfirmed'
    revision++
    resetCsrf()
    await restoreSession()
    const restored = snapshot.session
    const replaced =
      restored?.user.id === current.user.id &&
      restored.session.id !== current.session.id
    if (confirmed || replaced) channel?.postMessage('changed')
    return confirmed && replaced ? 'changed' : 'unconfirmed'
  } finally {
    changingPassword = false
  }
}

export function signOut(everywhere = false) {
  if (signingOut) return signingOut
  const current = snapshot.session
  logoutUnconfirmed = undefined
  update({ status: 'anonymous', session: null })
  const started = ++revision
  const cleanup = current
    ? logoutCleanup(current.user.id).catch(() => undefined)
    : undefined
  const result = (async () => {
    try {
      await apiFetch(everywhere ? '/auth/logout-all' : '/auth/logout', {
        method: 'POST',
        sessionId: current?.session.id,
      })
      if (started !== revision) return
      channel?.postMessage('changed')
    } catch (error) {
      if (started !== revision) return
      logoutUnconfirmed = everywhere
        ? 'Sign-out everywhere could not be confirmed.'
        : 'Sign-out could not be confirmed.'
      update({
        status: 'unavailable',
        session: null,
        message: logoutUnconfirmed,
      })
      throw error
    } finally {
      await cleanup
      signingOut = undefined
    }
  })()
  signingOut = result
  return result
}

export async function listSessions(signal?: AbortSignal) {
  return (
    await apiFetchJson(
      '/auth/sessions',
      {
        userId: snapshot.session?.user.id,
        signal,
      },
      deviceSessionsSchema,
    )
  ).sessions
}

export async function endSession(id: string) {
  const current = snapshot.session
  if (!current) return
  await apiFetch(`/auth/sessions/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    userId: current.user.id,
  })
  if (snapshot.session?.session.id !== current.session.id) return
  if (id === current.session.id) {
    update({ status: 'anonymous', session: null })
    await logoutCleanup(current.user.id).catch(() => undefined)
  }
  channel?.postMessage('changed')
}

export function renewOnInteraction() {
  const current = snapshot.session
  if (
    !current ||
    renewal ||
    changingPassword ||
    document.visibilityState !== 'visible' ||
    Date.now() < Date.parse(current.session.nextRenewalAt)
  ) {
    return
  }
  renewal = apiFetchJson(
    '/auth/session/renew',
    {
      method: 'POST',
      userId: current.user.id,
    },
    sessionMetadataSchema,
  )
    .then((session) => {
      if (
        snapshot.session?.session.id === current.session.id &&
        session.id === current.session.id
      ) {
        update({
          status: 'authenticated',
          session: { ...snapshot.session, session },
        })
      }
    })
    .catch(() => undefined)
    .finally(() => {
      renewal = undefined
    })
}

channel?.addEventListener('message', () => {
  if (signingOut || logoutUnconfirmed) return
  revision++
  resetCsrf()
  update({ status: 'loading', session: null })
  runInBackground(restoreSession())
})
for (const event of ['pointerdown', 'keydown', 'touchstart']) {
  window.addEventListener(
    event,
    (interaction) => {
      if (interaction.isTrusted) renewOnInteraction()
    },
    { passive: true },
  )
}
window.addEventListener('online', () => {
  if (snapshot.status === 'unavailable') runInBackground(restoreSession())
})

export function useAuth() {
  const current = useSyncExternalStore(subscribe, () => snapshot)
  useEffect(() => {
    if (snapshot.status === 'loading') runInBackground(restoreSession())
  }, [])
  return {
    session: current.session,
    loading: current.status === 'loading',
    unavailable: current.status === 'unavailable',
    message: current.message,
    user: current.session?.user ?? null,
    userId: current.session?.user.id ?? null,
    sessionId: current.session?.session.id ?? null,
  }
}

export function useForegroundSessionRefresh() {
  useEffect(() => {
    const refresh = () => {
      if (
        snapshot.status === 'authenticated' &&
        document.visibilityState === 'visible'
      )
        runInBackground(restoreSession())
    }
    window.addEventListener('focus', refresh)
    window.addEventListener('online', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.removeEventListener('focus', refresh)
      window.removeEventListener('online', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])
}

export function useShopMemberships(userId: string | undefined) {
  const { session, user, loading, message } = useAuth()
  const selected = useSyncExternalStore(subscribe, readActiveShopId)
  const memberships = useMemo(() => {
    if (!session || user?.id !== userId) return emptyMemberships
    return session.memberships.map(({ shop, role, permissions }) => ({
      shopId: shop.id,
      shops: shop,
      role,
      permissions,
    }))
  }, [session, user?.id, userId])
  const selectedMembership = memberships.find((row) => row.shopId === selected)
  const fallbackId = memberships.at(0)?.shopId ?? null
  const activeShopId = selectedMembership?.shopId ?? fallbackId
  const permissions = selectedMembership?.permissions
  const hasPermission = useCallback(
    (permission: ShopPermission) =>
      !loading && permissions?.includes(permission) === true,
    [loading, permissions],
  )
  return {
    memberships,
    activeShopId,
    hasPermission,
    loading,
    error: message ?? null,
    scopeRevision: requestScopeRevision(),
    setActiveShopId: storeActiveShopId,
    reload: restoreSession,
  }
}

export function useCurrentShop(
  memberships: ShopMembership[],
  activeShopId: string | null,
) {
  return useMemo(
    () => memberships.find((row) => row.shopId === activeShopId)?.shops ?? null,
    [memberships, activeShopId],
  )
}
