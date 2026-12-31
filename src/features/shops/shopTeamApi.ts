import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'
import { restoreSession } from '@/features/auth/auth'
import { ApiError } from '@/lib/api'
import { apiFetchJson, apiFetchNoContent } from '@/lib/apiResponse'
import type { ShopId, UserId } from '@/lib/queryTypes'
import { runInBackground } from '@/lib/runInBackground'

const teamMembersSchema = z.looseObject({
  members: z.array(
    z.looseObject({
      fullName: z.string().nullable(),
      email: z.string(),
      id: z.string(),
      role: z.enum(['member', 'admin', 'owner']),
    }),
  ),
})

const outgoingInvitationsSchema = z.looseObject({
  invitations: z.array(
    z.looseObject({
      fullName: z.string().nullable(),
      email: z.string(),
      id: z.string(),
      recipientId: z.string(),
      offeredRole: z.enum(['member', 'admin']),
      createdAt: z.string(),
    }),
  ),
})

const outgoingInvitationResponseSchema = z.looseObject({
  invitation: z.looseObject({
    fullName: z.string().nullable(),
    email: z.string(),
    id: z.string(),
    recipientId: z.string(),
    offeredRole: z.enum(['member', 'admin']),
    createdAt: z.string(),
  }),
})

const accountPageSchema = z.looseObject({
  accounts: z.array(
    z.looseObject({
      id: z.string(),
      fullName: z.string().nullable(),
      email: z.string(),
      eligibility: z.enum(['member', 'eligible', 'pending']),
    }),
  ),
  page: z.number(),
  pageCount: z.number(),
}) satisfies z.ZodType<AccountPage>

export type InviteRole = 'member' | 'admin'

export type ShopAccountMatch = {
  id: string
  fullName: string | null
  email: string
  eligibility: 'eligible' | 'member' | 'pending'
}

type AccountIdentity = Pick<ShopAccountMatch, 'fullName' | 'email'>
export type ShopTeamMember = AccountIdentity & {
  id: string
  role: InviteRole | 'owner'
}
export type OutgoingInvitation = AccountIdentity & {
  id: string
  recipientId: string
  offeredRole: InviteRole
  createdAt: string
}

type AccountPage = {
  accounts: ShopAccountMatch[]
  page: number
  pageCount: number
}
const teamPath = '/shop/team'
const teamKey = (userId: string, shopId: string) =>
  ['shop-team', userId, shopId] as const

export function isStaleTeamAction(error: unknown) {
  return (
    error instanceof ApiError && (error.status === 404 || error.status === 409)
  )
}

export function useShopTeamMembers(userId: string, shopId: string) {
  return useQuery({
    queryKey: [...teamKey(userId, shopId), 'members'],
    queryFn: ({ signal }) =>
      apiFetchJson(
        `${teamPath}/members`,
        {
          userId,
          shopId,
          signal,
        },
        teamMembersSchema,
      ),
    gcTime: 0,
  })
}

export function useChangeShopTeamRole(userId: string, shopId: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ id, role }: { id: string; role: InviteRole }) =>
      apiFetchNoContent(`${teamPath}/members/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        userId,
        shopId,
        body: { role },
      }),
    onSettled: () =>
      client.invalidateQueries({ queryKey: teamKey(userId, shopId) }),
  })
}

export function useRemoveShopTeamMember(userId: string, shopId: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (id: string) =>
      apiFetchNoContent(`${teamPath}/members/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        userId,
        shopId,
      }),
    onSettled: () =>
      client.invalidateQueries({ queryKey: teamKey(userId, shopId) }),
  })
}

export function useLeaveShop(userId: UserId, shopId: ShopId) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: () => {
      if (!userId || !shopId) {
        return Promise.reject(new Error('No active shop selected.'))
      }
      return apiFetchNoContent(`${teamPath}/leave`, {
        method: 'POST',
        userId,
        shopId,
      })
    },
    onSuccess: () => {
      if (userId && shopId) {
        client.removeQueries({ queryKey: teamKey(userId, shopId) })
      }
      runInBackground(restoreSession())
    },
  })
}

export function useOutgoingInvitations(
  userId: string,
  shopId: string,
  enabled: boolean,
) {
  return useQuery({
    queryKey: [...teamKey(userId, shopId), 'invitations'],
    queryFn: ({ signal }) =>
      apiFetchJson(
        `${teamPath}/invitations`,
        { userId, shopId, signal },
        outgoingInvitationsSchema,
      ),
    enabled,
    gcTime: 0,
  })
}

export function useSendShopInvitation(userId: string, shopId: string) {
  const client = useQueryClient()
  return async (recipientId: string, offeredRole: InviteRole) => {
    try {
      const { invitation } = await apiFetchJson(
        `${teamPath}/invitations`,
        {
          method: 'POST',
          userId,
          shopId,
          body: { recipientId, offeredRole },
        },
        outgoingInvitationResponseSchema,
      )
      return invitation
    } finally {
      client
        .invalidateQueries({ queryKey: teamKey(userId, shopId) })
        .catch(() => undefined)
    }
  }
}

export function useCancelShopInvitation(userId: string, shopId: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (id: string) =>
      apiFetchNoContent(`${teamPath}/invitations/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        userId,
        shopId,
      }),
    onSettled: () =>
      client.invalidateQueries({ queryKey: teamKey(userId, shopId) }),
  })
}

export function useShopAccountSearch(
  userId: string,
  shopId: string,
  query: string,
  page: number,
  enabled: boolean,
) {
  return useQuery({
    queryKey: [...teamKey(userId, shopId), 'account-search', query, page],
    queryFn: ({ signal }) =>
      apiFetchJson(
        `${teamPath}/accounts/search`,
        {
          method: 'POST',
          body: { query, page },
          userId,
          shopId,
          signal,
        },
        accountPageSchema,
      ),
    enabled,
    gcTime: 0,
    retry: false,
  })
}
