import { useEffect, useRef, useState } from 'react'
import { useShopMemberships } from '@/features/auth/auth'
import { useShopUsage } from '@/features/billing/usage'
import {
  type InviteRole,
  isStaleTeamAction,
  type OutgoingInvitation,
  type ShopTeamMember,
  useCancelShopInvitation,
  useChangeShopTeamRole,
  useOutgoingInvitations,
  useRemoveShopTeamMember,
  useSendShopInvitation,
  useShopTeamMembers,
} from '@/features/shops/shopTeamApi'

export function useShopTeam(userId: string, shopId: string) {
  const { hasPermission } = useShopMemberships(userId)
  const canViewInvitations = hasPermission('team.view_invitations')
  const inviteRoles: InviteRole[] = []
  if (hasPermission('team.invite_member')) inviteRoles.push('member')
  if (hasPermission('team.invite_admin')) inviteRoles.push('admin')
  const canCancelInvitation = (role: InviteRole) =>
    hasPermission(
      role === 'admin'
        ? 'team.cancel_admin_invitation'
        : 'team.cancel_member_invitation',
    )
  const canChangeMemberRole = (member: ShopTeamMember) =>
    member.role !== 'owner' &&
    hasPermission(
      member.role === 'admin' ? 'team.demote_admin' : 'team.promote_member',
    )
  const canRemoveMember = (member: ShopTeamMember) =>
    member.role !== 'owner' &&
    hasPermission(
      member.role === 'admin' ? 'team.remove_admin' : 'team.remove_member',
    )
  const roster = useShopTeamMembers(userId, shopId)
  const outgoing = useOutgoingInvitations(userId, shopId, canViewInvitations)
  const usage = useShopUsage(userId, shopId)
  const plan = usage.data?.plan
  const hasInvitePermission = inviteRoles.length > 0
  const canInvite = hasInvitePermission && plan === 'team'
  const needsTeamPlanUpgrade =
    hasInvitePermission && plan !== undefined && plan !== 'team'
  const send = useSendShopInvitation(userId, shopId)
  const cancel = useCancelShopInvitation(userId, shopId)
  const changeRole = useChangeShopTeamRole(userId, shopId)
  const remove = useRemoveShopTeamMember(userId, shopId)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [notice, setNotice] = useState<{
    tone: 'success' | 'error' | 'info'
    message: string
  }>()
  const [removalTarget, setRemovalTarget] = useState<ShopTeamMember>()
  const [removalError, setRemovalError] = useState('')
  const headingRef = useRef<HTMLHeadingElement>(null)
  const membersHeadingRef = useRef<HTMLHeadingElement>(null)
  const invitationsHeadingRef = useRef<HTMLHeadingElement>(null)
  const focusAfterRemoval = useRef(false)

  useEffect(() => {
    headingRef.current?.focus()
  }, [])

  useEffect(() => {
    if (!removalTarget && focusAfterRemoval.current) {
      focusAfterRemoval.current = false
      membersHeadingRef.current?.focus()
    }
  }, [removalTarget])

  async function invite(email: string, role: InviteRole) {
    if (!inviteRoles.includes(role)) {
      throw new Error('Your shop permissions have changed.')
    }
    const invitation = await send(email, role)
    setNotice({
      tone: 'success',
      message: `Invitation sent to ${invitation.fullName?.trim() || invitation.email}`,
    })
  }

  async function cancelInvitation({ id, offeredRole }: OutgoingInvitation) {
    if (cancel.isPending || !canCancelInvitation(offeredRole)) return
    setNotice(undefined)
    try {
      await cancel.mutateAsync(id)
      setNotice({ tone: 'success', message: 'Invitation canceled' })
    } catch (error) {
      if (isStaleTeamAction(error)) {
        setNotice({
          tone: 'info',
          message: 'This invitation is no longer pending.',
        })
      } else {
        setNotice({
          tone: 'error',
          message:
            'Couldn’t cancel the invitation. Check the list and try again.',
        })
      }
    }
    if (document.activeElement === document.body)
      invitationsHeadingRef.current?.focus()
  }

  async function updateMemberRole(member: ShopTeamMember, role: InviteRole) {
    if (
      changeRole.isPending ||
      !canChangeMemberRole(member) ||
      role === member.role
    )
      return
    setNotice(undefined)
    const name = member.fullName?.trim() || member.email
    try {
      await changeRole.mutateAsync({ id: member.id, role })
      setNotice({
        tone: 'success',
        message: `${name} is now ${role === 'admin' ? 'an Admin' : 'a Member'}.`,
      })
    } catch (error) {
      if (isStaleTeamAction(error)) {
        setNotice({
          tone: 'info',
          message: 'This teammate is no longer on the team.',
        })
      } else {
        setNotice({
          tone: 'error',
          message:
            'Couldn’t confirm the role change. Check the team and try again.',
        })
      }
    }
    if (document.activeElement === document.body) headingRef.current?.focus()
  }

  function requestRemoval(member: ShopTeamMember) {
    if (!canRemoveMember(member)) return
    setRemovalError('')
    setRemovalTarget(member)
  }

  function cancelRemoval() {
    if (!remove.isPending) setRemovalTarget(undefined)
  }

  async function confirmRemoval() {
    if (!removalTarget || !canRemoveMember(removalTarget) || remove.isPending)
      return
    setRemovalError('')
    setNotice(undefined)
    try {
      await remove.mutateAsync(removalTarget.id)
      const name = removalTarget.fullName?.trim() || removalTarget.email
      setNotice({ tone: 'success', message: `Access removed for ${name}.` })
    } catch (error) {
      if (!isStaleTeamAction(error)) {
        setRemovalError(
          'Couldn’t confirm removal. Try again or check the team.',
        )
        return
      }
      setNotice({
        tone: 'info',
        message: 'This teammate is no longer on the team.',
      })
    }
    focusAfterRemoval.current = true
    setRemovalTarget(undefined)
  }

  return {
    roster,
    outgoing,
    canViewInvitations,
    inviteRoles,
    canInvite,
    needsTeamPlanUpgrade,
    pickerOpen,
    setPickerOpen,
    invite,
    canCancelInvitation,
    cancelInvitation,
    notice,
    headingRef,
    membersHeadingRef,
    invitationsHeadingRef,
    cancelingId: cancel.isPending ? cancel.variables : undefined,
    canChangeMemberRole,
    canRemoveMember,
    updateMemberRole,
    changingRole: changeRole.isPending,
    removalTarget,
    requestRemoval,
    cancelRemoval,
    confirmRemoval,
    removing: remove.isPending,
    removalError,
  }
}
