import type { ReactNode } from 'react'
import {
  UnreadInvitations,
  useInvitationNotifications,
} from './InvitationNotifications.module'

export function InvitationNotifications({ children }: { children: ReactNode }) {
  const hasUnread = useInvitationNotifications()
  return (
    <UnreadInvitations.Provider value={hasUnread}>
      {children}
    </UnreadInvitations.Provider>
  )
}
