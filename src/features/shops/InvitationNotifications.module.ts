import { createContext, useContext } from 'react'
import { useAuth } from '@/features/auth/auth'
import {
  useIncomingInvitations,
  useInvitationEvents,
} from './shopInvitationsApi'

export const UnreadInvitations = createContext(false)

export function useHasUnreadInvitations() {
  return useContext(UnreadInvitations)
}

export function useInvitationNotifications() {
  const { userId, sessionId } = useAuth()
  const inbox = useIncomingInvitations(userId)
  useInvitationEvents(userId, sessionId)
  return (
    inbox.data?.invitations.some((invitation) => invitation.readAt === null) ??
    false
  )
}
