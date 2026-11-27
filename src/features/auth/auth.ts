import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';
import { isShopPermission, type ShopMembership, type ShopPermission } from '@/features/shops/types';
import { dropUnlistedShopPartitions, logoutCleanup } from '@/features/sync/store';
import { ApiError, apiFetch, requestScopeSignal, resetCsrf, setRequestSession, setRequestShop } from '@/lib/api';
import type { GooglePurpose } from './google-return';

type Credentials = { email: string; password: string };
export type SessionMetadata = {
  id: string;
  lastActivityAt: string;
  idleExpiresAt: string;
  absoluteExpiresAt: string;
  nextRenewalAt: string;
};
export type DeviceSession = SessionMetadata & { deviceLabel: string | null; createdAt: string; current: boolean };
type Session = {
  user: { id: string; email: string; fullName: string | null; avatarUrl: string | null };
  memberships: (Pick<ShopMembership, 'role' | 'permissions'> & { shop: ShopMembership['shops'] })[];
  session: SessionMetadata;
  hasPassword?: boolean;
  googleLinked?: boolean;
};
type AuthSnapshot = {
  status: 'loading' | 'authenticated' | 'anonymous' | 'unavailable';
  session: Session | null;
  message?: string;
};

const activeShopKey = 'neuton.activeShopId';
let selectedShopId = readStoredActiveShopId();
const listeners = new Set<() => void>();
const emptyMemberships: ShopMembership[] = [];
const channel = typeof window.BroadcastChannel === 'function' ? new BroadcastChannel('neuton-session') : null;
let snapshot: AuthSnapshot = { status: 'loading', session: null };
let revision = 0;
let restoring: { revision: number; result: Promise<void> } | undefined;
let renewal: Promise<void> | undefined;
let changingPassword = false;
let changingSignInMethod = false;
let expiryTimer: ReturnType<typeof setTimeout> | undefined;
let logoutUnconfirmed: string | undefined;

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function notify() {
  for (const listener of listeners) listener();
}

function readStoredActiveShopId() {
  try { return localStorage.getItem(activeShopKey); } catch { return null; }
}

function readActiveShopId() {
  return selectedShopId;
}

function storeActiveShopId(id: string | null) {
  setRequestShop(id);
  if (id === selectedShopId) return;
  selectedShopId = id;
  try {
    if (id) localStorage.setItem(activeShopKey, id);
    else localStorage.removeItem(activeShopKey);
  } catch { /* The current tab still tracks its shop when storage is unavailable. */ }
  notify();
}

async function sessionFailure(status: number) {
  // In-flight requests can still refer to the old session while its replacement is being confirmed.
  if (changingPassword || status !== 401) return false;
  const current = snapshot.session;
  await restoreSession();
  return Boolean(current && snapshot.session?.session.id === current.session.id && snapshot.status === 'authenticated');
}

function update(next: AuthSnapshot) {
  const previous = snapshot.session;
  const changed = previous?.session.id !== next.session?.session.id;
  snapshot = next;
  if (changed) {
    revision++;
    setRequestSession(next.session?.user.id ?? null, next.session?.session.id ?? null, sessionFailure);
    setRequestShop(null);
    if (previous) window.dispatchEvent(new Event('neuton-account-change'));
  }
  if (next.session) {
    const selected = readActiveShopId();
    const memberships = next.session.memberships;
    storeActiveShopId(memberships.some(({ shop }) => shop.id === selected) ? selected : (memberships[0]?.shop.id ?? null));
  }
  clearTimeout(expiryTimer);
  if (next.session) {
    const expires = Math.min(Date.parse(next.session.session.idleExpiresAt), Date.parse(next.session.session.absoluteExpiresAt));
    expiryTimer = setTimeout(() => {
      // Another tab may have extended the server session since this metadata was read.
      void restoreSession();
    }, Math.max(0, expires - Date.now()));
  }
  notify();
}

async function readSession() {
  const session = await apiFetch<Session>('/session');
  if (!session?.user?.id || !session.session?.id || !Array.isArray(session.memberships) ||
    !Number.isFinite(Date.parse(session.session.idleExpiresAt)) || !Number.isFinite(Date.parse(session.session.absoluteExpiresAt))) {
    throw new Error('Invalid session response');
  }
  return session;
}

export function restoreSession() {
  const started = revision;
  if (restoring?.revision === started) return restoring.result;
  const result = (async () => {
    try {
      const session = await readSession();
      if (started !== revision) return;
      const shopIds = session.memberships.map(({ shop }) => shop.id);
      const selected = readActiveShopId();
      if (snapshot.session?.user.id === session.user.id && selected && !shopIds.includes(selected)) {
        // Stop in-flight work before deleting data from the revoked partition.
        setRequestShop(null);
      }
      try {
        await dropUnlistedShopPartitions(session.user.id, shopIds);
      } catch {
        // IndexedDB can fail closed. The next session load retries the drop.
      }
      if (started === revision) update({ status: 'authenticated', session, message: logoutUnconfirmed });
    } catch (error) {
      if (started !== revision) return;
      if (error instanceof ApiError && error.status === 401) {
        if (logoutUnconfirmed) {
          update({ status: 'unavailable', session: null, message: `This browser is signed out. ${logoutUnconfirmed}` });
        } else {
          update({ status: 'anonymous', session: null });
        }
      } else {
        // A store outage or lost connection does not prove an established session has ended.
        if (!snapshot.session) update({ status: 'unavailable', session: null, message: logoutUnconfirmed });
      }
    }
  })();
  restoring = { revision: started, result };
  void result.finally(() => { if (restoring?.result === result) restoring = undefined; });
  return result;
}

async function authenticate(
  path: string,
  body: (Credentials & { fullName?: string }) | { completionId: string; purpose?: 'link' },
  notifyOtherTabs = true,
) {
  const started = ++revision;
  await apiFetch(path, { method: 'POST', body });
  if (started !== revision) return;
  await confirmSignedInSession(notifyOtherTabs);
}

async function confirmSignedInSession(notifyOtherTabs: boolean) {
  logoutUnconfirmed = undefined;
  resetCsrf();
  await restoreSession();
  if (!snapshot.session) {
    throw new ApiError('Could not sign you in. Please try signing in again.', 503, 'SESSION_CONFIRMATION_FAILED');
  }
  if (notifyOtherTabs) channel?.postMessage('changed');
}

export const signIn = (credentials: Credentials) => authenticate('/auth/signin', credentials);
export const signUp = (credentials: Credentials & { fullName: string }) => authenticate('/auth/signup', credentials);

export async function googleSignInAvailable() {
  return (await apiFetch<{ enabled: boolean }>('/auth/google/status'))?.enabled === true;
}

function requireCurrentSession() {
  if (!snapshot.session) throw new ApiError('Sign in again to manage your sign-in methods.', 401);
  return snapshot.session;
}

export async function startGoogleSignIn(signal: AbortSignal, purpose: GooglePurpose = 'sign_in') {
  const current = purpose === 'link' ? requireCurrentSession() : null;
  resetCsrf();
  const { authorizationUrl } = await apiFetch<{ authorizationUrl: string }>('/auth/google/start', {
    method: 'POST', body: { purpose }, sessionId: current?.session.id,
    signal: requestScopeSignal(current?.user.id, undefined, signal),
  });
  signal.throwIfAborted();
  window.location.assign(authorizationUrl);
}

export async function completeGoogleSignIn(completionId: string, purpose: GooglePurpose = 'sign_in') {
  resetCsrf();
  const body = purpose === 'link' ? { completionId, purpose } : { completionId };
  await authenticate('/auth/google/complete', body, purpose === 'sign_in');
}

export async function retryGoogleSession(purpose: GooglePurpose = 'sign_in') {
  revision++;
  await confirmSignedInSession(purpose === 'sign_in');
}

const signInMethodBusy = () => new ApiError('Wait for the current sign-in method change to finish.', 409, 'SIGN_IN_METHOD_BUSY');

async function refreshSignInMethods(current: Session, started: number) {
  await restoring?.result;
  if (started !== revision) return;
  const refreshed = await readSession();
  if (started !== revision) return;
  if (refreshed.session.id !== current.session.id) {
    throw new ApiError('Your session changed. Reload Profile to check your sign-in methods.', 409);
  }
  update({ status: 'authenticated', session: refreshed });
}

async function changeSignInMethod(path: string, method: 'POST' | 'DELETE', body?: { newPassword: string }) {
  if (changingPassword || changingSignInMethod) throw signInMethodBusy();
  const current = requireCurrentSession();
  const started = revision;
  changingSignInMethod = true;
  resetCsrf();
  try {
    try {
      await apiFetch(path, { method, body, sessionId: current.session.id, signal: requestScopeSignal(current.user.id) });
    } catch (error) {
      if (error instanceof ApiError && (error.code === 'PASSWORD_ALREADY_SET' || error.status === 0 || error.status >= 500)) {
        await refreshSignInMethods(current, started).catch(() => undefined);
      }
      throw error;
    }
    await refreshSignInMethods(current, started).catch(() => {
      throw new ApiError('Your change was saved. Reload Profile to check your sign-in methods.', 503);
    });
  } finally {
    changingSignInMethod = false;
  }
}

export const addPassword = (newPassword: string) => changeSignInMethod('/auth/password/add', 'POST', { newPassword });
export const unlinkGoogle = () => changeSignInMethod('/auth/google/link', 'DELETE');

export async function changePassword(body: { currentPassword: string; newPassword: string }) {
  if (changingSignInMethod) throw signInMethodBusy();
  const current = snapshot.session;
  if (!current || changingPassword) return 'unconfirmed';

  changingPassword = true;
  const started = ++revision;
  try {
    // A renewal response can set the old cookie. Let it finish before asking for a new one.
    await renewal;
    if (started !== revision) return 'unconfirmed';

    let confirmed = false;
    try {
      const result = await apiFetch<{ ok: boolean }>('/profile/password', {
        method: 'POST', body, sessionId: current.session.id, signal: requestScopeSignal(current.user.id),
      });
      confirmed = result?.ok === true;
    } catch (error) {
      if (error instanceof ApiError && [400, 429, 503].includes(error.status)) throw error;
    }

    if (started !== revision) return 'unconfirmed';
    // Discard any session reads or proofs that started before the password response.
    revision++;
    resetCsrf();
    await restoreSession();
    const restored = snapshot.session;
    const replaced = restored?.user.id === current.user.id && restored.session.id !== current.session.id;
    if (confirmed || replaced) channel?.postMessage('changed');
    return confirmed && replaced ? 'changed' : 'unconfirmed';
  } finally {
    changingPassword = false;
  }
}

export async function signOut(everywhere = false) {
  const started = ++revision;
  const current = snapshot.session;
  try {
    await apiFetch(everywhere ? '/auth/logout-all' : '/auth/logout', { method: 'POST', sessionId: current?.session.id });
    if (started !== revision) return;
    logoutUnconfirmed = undefined;
    update({ status: 'anonymous', session: null });
    if (current) void logoutCleanup(current.user.id).catch(() => undefined);
    channel?.postMessage('changed');
  } catch (error) {
    if (started !== revision) return;
    logoutUnconfirmed = everywhere ? 'Sign-out everywhere could not be confirmed.' : 'Sign-out could not be confirmed.';
    update({ status: 'unavailable', session: null, message: logoutUnconfirmed });
    throw error;
  }
}

export async function listSessions(signal?: AbortSignal) {
  return (await apiFetch<{ sessions: DeviceSession[] }>('/auth/sessions', { userId: snapshot.session?.user.id, signal })).sessions;
}

export async function endSession(id: string) {
  const current = snapshot.session;
  if (!current) return;
  await apiFetch('/auth/sessions/' + encodeURIComponent(id), { method: 'DELETE', userId: current.user.id });
  if (snapshot.session?.session.id !== current.session.id) return;
  if (id === current.session.id) {
    update({ status: 'anonymous', session: null });
    void logoutCleanup(current.user.id).catch(() => undefined);
  }
  channel?.postMessage('changed');
}

export function renewOnInteraction() {
  const current = snapshot.session;
  if (!current || renewal || changingPassword || document.visibilityState !== 'visible' ||
    Date.now() < Date.parse(current.session.nextRenewalAt)) {
    return;
  }
  renewal = apiFetch<SessionMetadata>('/auth/session/renew', { method: 'POST', userId: current.user.id })
    .then((session) => {
      if (snapshot.session?.session.id === current.session.id && session.id === current.session.id) {
        update({ status: 'authenticated', session: { ...snapshot.session, session } });
      }
    })
    .catch(() => undefined)
    .finally(() => { renewal = undefined; });
}

channel?.addEventListener('message', () => {
  revision++;
  resetCsrf();
  update({ status: 'loading', session: null });
  void restoreSession();
});
for (const event of ['pointerdown', 'keydown', 'touchstart']) {
  window.addEventListener(event, (interaction) => {
    if (interaction.isTrusted) renewOnInteraction();
  }, { passive: true });
}
window.addEventListener('online', () => {
  if (snapshot.status === 'unavailable') void restoreSession();
});

export function useAuth() {
  const current = useSyncExternalStore(subscribe, () => snapshot);
  useEffect(() => {
    if (snapshot.status === 'loading') void restoreSession();
  }, []);
  return {
    session: current.session,
    loading: current.status === 'loading',
    unavailable: current.status === 'unavailable',
    message: current.message,
    user: current.session?.user ?? null,
    userId: current.session?.user.id ?? null,
    sessionId: current.session?.session.id ?? null,
  };
}

export function useForegroundSessionRefresh() {
  useEffect(() => {
    const refresh = () => {
      if (snapshot.status === 'authenticated' && document.visibilityState === 'visible') void restoreSession();
    };
    window.addEventListener('focus', refresh);
    window.addEventListener('online', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.removeEventListener('focus', refresh);
      window.removeEventListener('online', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);
}

export function useShopMemberships(userId: string | undefined) {
  const { session, user, loading, message } = useAuth();
  const selected = useSyncExternalStore(subscribe, readActiveShopId);
  const memberships = useMemo(() => {
    if (!session || user?.id !== userId) return emptyMemberships;
    return session.memberships.map(({ shop, role, permissions }) => ({ shopId: shop.id, shops: shop, role, permissions }));
  }, [session, user?.id, userId]);
  const selectedMembership = memberships.find((row) => row.shopId === selected);
  const fallbackId = memberships.at(0)?.shopId ?? null;
  const activeShopId = selectedMembership?.shopId ?? fallbackId;
  const permissions = selectedMembership?.permissions;
  const hasPermission = useCallback((permission: ShopPermission) => (
    !loading && isShopPermission(permission) && Array.isArray(permissions) && permissions.includes(permission)
  ), [loading, permissions]);
  return {
    memberships, activeShopId, hasPermission, loading, error: message ?? null,
    setActiveShopId: storeActiveShopId, reload: restoreSession,
  };
}

export function useCurrentShop(memberships: ShopMembership[], activeShopId: string | null) {
  return useMemo(
    () => memberships.find((row) => row.shopId === activeShopId)?.shops ?? null,
    [memberships, activeShopId],
  );
}
