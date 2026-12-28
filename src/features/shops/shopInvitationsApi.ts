import {
  skipToken,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { useEffect } from 'react'
import { z } from 'zod'
import { connectLiveEvents } from '@/features/sync/liveSync'
import { ApiError } from '@/lib/api'
import { apiFetchJson } from '@/lib/apiResponse'
import { runInBackground } from '@/lib/runInBackground'
import type { InviteRole } from './shopTeamApi'

const inboxSchema = z.looseObject({
  invitations: z.array(
    z.looseObject({
      id: z.string(),
      shopId: z.string(),
      shopName: z.string(),
      offeredRole: z.enum(['member', 'admin']),
      createdAt: z.string(),
      readAt: z.string().nullable(),
    }),
  ),
})

const acceptanceResponseSchema = z
  .looseObject({
    membership: z
      .looseObject({
        shopId: z.string(),
        role: z.enum(['member', 'admin']),
      })
      .optional(),
  })
  .optional()

export type IncomingInvitation = {
  id: string
  shopId: string
  shopName: string
  offeredRole: InviteRole
  createdAt: string
  readAt: string | null
}

export type InvitationDecision = 'accept' | 'decline'
type Inbox = { invitations: IncomingInvitation[] }
const inboxPath = '/shop-invitations'
const inboxKey = (userId: string | null) =>
  ['shop-invitations', userId] as const
const readBatchSize = 100

export function invitationResponseMessage(
  error: unknown,
  stillPending: boolean,
) {
  if (error instanceof ApiError) {
    if (error.status === 404 || (error.status === 409 && !stillPending)) {
      return 'This invitation is no longer pending.'
    }
    if (error.status === 409)
      return 'Couldn’t respond to this invitation. Check whether you already have access to the shop.'
  }
  return 'Couldn’t confirm your response. Check the updated invitation list before trying again.'
}

export function useIncomingInvitations(userId: string | null) {
  return useQuery({
    queryKey: inboxKey(userId),
    queryFn: userId
      ? ({ signal }) => apiFetchJson(inboxPath, { userId, signal }, inboxSchema)
      : skipToken,
    staleTime: 0,
    gcTime: 0,
  })
}

export function useInvitationEvents(
  userId: string | null,
  sessionId: string | null,
) {
  const client = useQueryClient()
  useEffect(() => {
    if (!userId) return
    const queryKey = inboxKey(userId)
    const abort = new AbortController()
    const refresh = async () => {
      await client.cancelQueries({ queryKey })
      if (!abort.signal.aborted) await client.invalidateQueries({ queryKey })
    }
    connectLiveEvents(
      `/api/v1${inboxPath}/events`,
      { sessionId, signal: abort.signal },
      () => {
        runInBackground(refresh())
      },
      ['invitations-changed'],
    )
    return () => {
      abort.abort()
    }
  }, [client, sessionId, userId])
}

export function useMarkShopInvitationsRead(userId: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async (ids: string[]) => {
      for (let offset = 0; offset < ids.length; offset += readBatchSize) {
        const invitationIds = ids.slice(offset, offset + readBatchSize)
        await apiFetchJson(
          `${inboxPath}/read`,
          {
            method: 'POST',
            userId,
            body: { invitationIds },
          },
          z.undefined(),
        )
      }
    },
    onSuccess: () => client.invalidateQueries({ queryKey: inboxKey(userId) }),
  })
}

export function useRespondToShopInvitation(userId: string) {
  const client = useQueryClient()
  const queryKey = inboxKey(userId)
  const response = useMutation({
    mutationFn: async ({
      id,
      decision,
    }: {
      id: string
      decision: InvitationDecision
    }) => {
      const path = `${inboxPath}/${encodeURIComponent(id)}/${decision}`
      if (decision === 'decline') {
        await apiFetchJson(path, { method: 'POST', userId }, z.undefined())
        return
      }
      const result = await apiFetchJson(
        path,
        {
          method: 'POST',
          userId,
        },
        acceptanceResponseSchema,
      )
      if (!result?.membership?.shopId) throw new Error('Missing accepted shop')
      return result.membership
    },
    retry: false,
    onSuccess: async (_response, { id }) => {
      await client.cancelQueries({ queryKey })
      client.setQueryData<Inbox>(queryKey, (current) => {
        if (!current) return current
        return {
          invitations: current.invitations.filter(
            (invitation) => invitation.id !== id,
          ),
        }
      })
    },
    onSettled: () => client.invalidateQueries({ queryKey }),
  })
  return {
    respond: response.mutateAsync,
    isStillPending: (id: string) =>
      Boolean(
        client
          .getQueryData<Inbox>(queryKey)
          ?.invitations.some((invitation) => invitation.id === id),
      ),
  }
}
