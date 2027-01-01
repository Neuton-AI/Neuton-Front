import { useMutation } from '@tanstack/react-query'
import { type FormEvent, useCallback, useEffect, useRef, useState } from 'react'
import type { InviteRole } from '@/features/shops/shopTeamApi'
import { ApiError } from '@/lib/api'

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export type InviteTeammateSheetProps = {
  userId: string
  shopId: string
  shopName: string
  allowedRoles: readonly InviteRole[]
  onClose: () => void
  onInvite: (email: string, role: InviteRole) => Promise<void>
}

function formatInviteError(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 404) {
      return 'No Neuton account was found for that email address.'
    }
    if (error.status === 409) {
      return (
        error.message ||
        'This account is already on the team or has a pending invitation.'
      )
    }
    if (error.status === 429) {
      return 'Too many invitation attempts. Please wait a bit before trying again.'
    }
    if (error.status === 403 && error.code === 'TEAM_PLAN_REQUIRED') {
      return 'Inviting teammates requires the Team plan. Upgrade in Plan & Billing.'
    }
  }
  return 'Couldn’t send the invitation. Check the pending list before trying again.'
}

export function useInviteTeammateSheet({
  allowedRoles,
  onClose,
  onInvite,
}: InviteTeammateSheetProps) {
  const [email, setEmail] = useState('')
  const [preferredRole, setRole] = useState<InviteRole>('member')
  const [validationError, setValidationError] = useState<string>()
  const role = allowedRoles.includes(preferredRole)
    ? preferredRole
    : allowedRoles.at(0)
  const emailRef = useRef<HTMLInputElement>(null)
  const invite = useMutation({
    mutationFn: ({ email, role }: { email: string; role: InviteRole }) =>
      onInvite(email, role),
  })
  const inviting = invite.isPending

  useEffect(() => {
    const trigger = document.activeElement
    emailRef.current?.focus()
    return () => {
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus()
    }
  }, [])

  const close = useCallback(() => {
    if (!inviting) onClose()
  }, [inviting, onClose])

  function changeEmail(value: string) {
    setEmail(value)
    if (validationError) setValidationError(undefined)
    if (invite.isError) invite.reset()
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!role || inviting) return
    const trimmed = email.trim()
    if (!EMAIL_PATTERN.test(trimmed)) {
      setValidationError('Enter a valid email address.')
      emailRef.current?.focus()
      return
    }
    setValidationError(undefined)
    invite.mutate({ email: trimmed, role }, { onSuccess: onClose })
  }

  let inviteError = validationError
  if (!inviteError && invite.isError) {
    inviteError = formatInviteError(invite.error)
  }

  return {
    email,
    changeEmail,
    role,
    setRole,
    emailRef,
    close,
    submit,
    inviting,
    inviteError,
  }
}
