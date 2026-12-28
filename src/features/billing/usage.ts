import { useQuery } from '@tanstack/react-query'
import { z } from 'zod'
import { ApiError } from '@/lib/api'
import { apiFetchJson } from '@/lib/apiResponse'

const shopUsageSchema = z.looseObject({
  plan: z.enum(['free', 'solo', 'team']),
  canManageBilling: z.boolean(),
  recipes: z.looseObject({
    used: z.number(),
    reserved: z.number(),
    limit: z.number(),
  }),
  receipts: z.looseObject({
    used: z.number(),
    reserved: z.number(),
    limit: z.number(),
    resetsAt: z.string(),
  }),
  checkout: z
    .looseObject({
      availablePlans: z.array(z.enum(['solo', 'team'])),
      open: z
        .looseObject({
          id: z.string(),
          plan: z.enum(['solo', 'team']),
          confirmationPending: z.boolean(),
        })
        .nullable(),
    })
    .optional(),
  portal: z
    .looseObject({
      cancellationAt: z.string().nullable(),
      paymentReviewAt: z.string().nullable(),
    })
    .optional(),
  upgrade: z
    .looseObject({
      available: z.boolean(),
      status: z.enum(['idle', 'confirming', 'declined']),
    })
    .optional(),
  downgrade: z
    .looseObject({
      status: z.enum([
        'confirming',
        'available',
        'scheduled',
        'renewing',
        'failed',
        'conflict',
        'locked',
      ]),
      effectiveAt: z.string(),
    })
    .optional(),
}) satisfies z.ZodType<ShopUsage>

export const planUsagePath = '/settings/plan'

export type Capacity = { used: number; reserved: number; limit: number }
export type PaidPlan = 'solo' | 'team'
export type CheckoutOptions = {
  availablePlans: PaidPlan[]
  open: { id: string; plan: PaidPlan; confirmationPending: boolean } | null
}
export type PortalOptions = {
  cancellationAt: string | null
  paymentReviewAt: string | null
}
export type UpgradeOptions = {
  available: boolean
  status: 'idle' | 'confirming' | 'declined'
}
export type DowngradeOptions = {
  status:
    | 'available'
    | 'confirming'
    | 'scheduled'
    | 'renewing'
    | 'failed'
    | 'conflict'
    | 'locked'
  effectiveAt: string
}
type ShopUsage = {
  plan: 'free' | 'solo' | 'team'
  canManageBilling: boolean
  recipes: Capacity
  receipts: Capacity & { resetsAt: string }
  checkout?: CheckoutOptions
  portal?: PortalOptions
  upgrade?: UpgradeOptions
  downgrade?: DowngradeOptions
}

export function useShopUsage(userId: string, shopId: string) {
  return useQuery({
    queryKey: ['billing-usage', userId, shopId],
    queryFn: ({ signal }) =>
      apiFetchJson(
        '/billing/usage',
        { userId, shopId, signal },
        shopUsageSchema,
      ),
    staleTime: 0,
    refetchInterval: ({ state: { data } }) => {
      if (
        data?.checkout?.open?.confirmationPending ||
        data?.upgrade?.status === 'confirming'
      )
        return 3000
      if (
        data?.downgrade?.status === 'confirming' ||
        data?.downgrade?.status === 'renewing'
      )
        return 3000
      if (data?.portal?.paymentReviewAt) return 15_000
      return false
    },
  })
}

export function formatUsageReset(value: string, timeZone?: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return null
  const options: Intl.DateTimeFormatOptions = {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
  }
  try {
    return new Intl.DateTimeFormat(undefined, { ...options, timeZone }).format(
      date,
    )
  } catch {
    return new Intl.DateTimeFormat(undefined, {
      ...options,
      timeZone: 'UTC',
    }).format(date)
  }
}

export function quotaRejection(error: unknown): ApiError | undefined {
  if (
    error instanceof ApiError &&
    error.status === 409 &&
    error.code === 'QUOTA_EXCEEDED'
  )
    return error
  return undefined
}

export function quotaRejectionMessage(error: ApiError) {
  const value = error.details
  const details =
    typeof value === 'object' && value !== null
      ? {
          resource: 'resource' in value ? value.resource : undefined,
          limit: 'limit' in value ? value.limit : undefined,
          resetsAt: 'resetsAt' in value ? value.resetsAt : undefined,
        }
      : undefined
  const label =
    details?.resource === 'receipts'
      ? 'Monthly receipt limit'
      : details?.resource === 'recipes'
        ? 'Recipe limit'
        : 'Shop limit'
  const limit =
    typeof details?.limit === 'number' &&
    Number.isInteger(details.limit) &&
    details.limit > 0
      ? ` (${details.limit})`
      : ''
  const reset =
    details?.resource === 'receipts' && typeof details.resetsAt === 'string'
      ? formatUsageReset(details.resetsAt)
      : null
  return `${label} reached${limit}.${reset ? ` Resets ${reset}.` : ''}`
}
