import { useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import {
  signOut as clearSession,
  type DeviceSession,
  endSession,
  googleSignInAvailable,
  listSessions,
  startGoogleSignIn,
  unlinkGoogle,
  useAuth,
} from '@/features/auth/auth'

type AvailabilityState = 'checking' | 'enabled' | 'disabled' | 'unavailable'
type NoticeState = { tone: 'success' | 'error'; text: string } | null

function callbackMessage(outcome: string | null): string | null {
  switch (outcome) {
    case 'canceled':
      return 'Google linking was canceled. You can try again.'
    case 'retry':
      return 'Google linking could not be verified. Start again.'
    case 'unavailable':
      return 'Google linking is temporarily unavailable. Try again later.'
    case null:
    default:
      return null
  }
}

export function isMobileDeviceLabel(label: string | null): boolean {
  if (!label) return false
  return /iphone|ipad|android|mobile|ios/i.test(label)
}

export function useSecuritySettingsPage() {
  const { user, session, message: sessionNotice } = useAuth()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const headingRef = useRef<HTMLHeadingElement>(null)

  const email = user?.email ?? '—'
  const hasPassword = session?.hasPassword !== false
  const googleLinked = session?.googleLinked === true
  const hasGoogleStatus = typeof session?.googleLinked === 'boolean'

  const [passwordFormOpen, setPasswordFormOpen] = useState(false)
  const [availability, setAvailability] =
    useState<AvailabilityState>('checking')
  const [statusAttempt, setStatusAttempt] = useState(0)
  const [googlePending, setGooglePending] = useState<'link' | 'unlink' | null>(
    null,
  )
  const [confirmingUnlink, setConfirmingUnlink] = useState(false)
  const [notice, setNotice] = useState<NoticeState>(() => {
    const text = callbackMessage(params.get('google'))
    return text ? { tone: 'error', text } : null
  })

  const [devices, setDevices] = useState<DeviceSession[]>([])
  const [devicesLoading, setDevicesLoading] = useState(true)
  const [endingSessionId, setEndingSessionId] = useState<string | null>(null)
  const [devicesError, setDevicesError] = useState<string>()
  const [devicesRefreshAttempt, setDevicesRefreshAttempt] = useState(0)
  const [signingOutAll, setSigningOutAll] = useState(false)

  const linkRequest = useRef<AbortController>()

  useEffect(() => {
    headingRef.current?.focus()
  }, [])

  useEffect(() => {
    if (!hasGoogleStatus) return
    let active = true

    const check = () => {
      void googleSignInAvailable()
        .then((available) => {
          if (active) {
            setAvailability(available ? 'enabled' : 'disabled')
          }
        })
        .catch(() => {
          if (active) {
            setAvailability('unavailable')
          }
        })
    }

    const returned = (event: PageTransitionEvent) => {
      if (event.persisted && linkRequest.current) {
        linkRequest.current.abort()
        linkRequest.current = undefined
        setGooglePending(null)
      }
    }

    check()
    window.addEventListener('pageshow', returned)
    window.addEventListener('online', check)

    return () => {
      active = false
      linkRequest.current?.abort()
      window.removeEventListener('pageshow', returned)
      window.removeEventListener('online', check)
    }
  }, [hasGoogleStatus, statusAttempt])

  useEffect(() => {
    const controller = new AbortController()
    setDevicesLoading(true)
    setDevicesError(undefined)

    void listSessions(controller.signal)
      .then((sessions) => {
        if (!controller.signal.aborted) {
          setDevices(sessions)
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setDevicesError('Sessions could not be loaded.')
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setDevicesLoading(false)
        }
      })

    return () => {
      controller.abort()
    }
  }, [devicesRefreshAttempt])

  function togglePasswordForm() {
    setPasswordFormOpen((open) => !open)
  }

  function handlePasswordSuccess(text: string) {
    setPasswordFormOpen(false)
    setNotice({ tone: 'success', text })
  }

  function retryAvailability() {
    setAvailability('checking')
    setStatusAttempt((attempt) => attempt + 1)
  }

  async function startGoogleLink() {
    if (googlePending) return
    const controller = new AbortController()
    linkRequest.current = controller
    setGooglePending('link')
    setNotice(null)

    try {
      await startGoogleSignIn(controller.signal, 'link')
    } catch (error) {
      if (controller.signal.aborted) return
      linkRequest.current = undefined
      setGooglePending(null)
      setNotice({
        tone: 'error',
        text:
          error instanceof Error
            ? error.message
            : 'Could not start Google linking. Try again.',
      })
    }
  }

  async function confirmUnlinkGoogle() {
    if (googlePending) return
    setConfirmingUnlink(false)
    setGooglePending('unlink')
    setNotice(null)

    try {
      await unlinkGoogle()
      setNotice({ tone: 'success', text: 'Google unlinked.' })
    } catch (error) {
      setNotice({
        tone: 'error',
        text:
          error instanceof Error
            ? error.message
            : 'Could not unlink Google. Try again.',
      })
    } finally {
      setGooglePending(null)
    }
  }

  function refreshDevices() {
    setDevicesRefreshAttempt((attempt) => attempt + 1)
  }

  async function endDeviceSession(id: string) {
    if (endingSessionId !== null || signingOutAll) return
    setEndingSessionId(id)
    setDevicesError(undefined)

    try {
      await endSession(id)
      setDevices((previous) => previous.filter((device) => device.id !== id))
    } catch {
      setDevicesError('Ending this session could not be confirmed.')
    } finally {
      setEndingSessionId(null)
    }
  }

  async function signOutAllDevices() {
    if (signingOutAll) return
    setSigningOutAll(true)
    setNotice(null)

    try {
      await clearSession(true)
      navigate('/signin', { replace: true })
    } catch (error) {
      setNotice({
        tone: 'error',
        text:
          error instanceof Error
            ? error.message
            : 'Sign-out could not be confirmed.',
      })
      setSigningOutAll(false)
    }
  }

  return {
    email,
    headingRef,
    sessionNotice,
    notice,
    hasPassword,
    passwordFormOpen,
    togglePasswordForm,
    handlePasswordSuccess,
    googleLinked,
    showGoogleActions: availability === 'enabled' && hasGoogleStatus,
    googleUnavailable: availability === 'unavailable',
    googlePending,
    confirmingUnlink,
    setConfirmingUnlink,
    retryAvailability,
    startGoogleLink,
    confirmUnlinkGoogle,
    devices,
    devicesLoading,
    endingSessionId,
    devicesError,
    refreshDevices,
    endDeviceSession,
    signingOutAll,
    signOutAllDevices,
  }
}
