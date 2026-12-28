import { z } from 'zod'
import { ApiError } from '@/lib/api'
import type { OrderReviewDetails } from './types'

const recipeId = z
  .string()
  .regex(/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i)
const unitPrice = z.string().regex(/^(0|[1-9]\d{0,7})\.\d{2}$/)
const recipeName = z.string().max(160)
const reviewDetails = z.object({
  reasons: z
    .array(z.enum(['PRICE_CHANGED', 'AVAILABILITY_CHANGED']))
    .min(1)
    .max(2),
  unavailable: z
    .array(
      z.looseObject({
        recipeId,
        reason: z.enum(['NOT_FOUND', 'INACTIVE', 'UNVERIFIED']),
      }),
    )
    .max(100),
  priceChanges: z
    .array(
      z.looseObject({
        recipeId,
        name: recipeName,
        expectedUnitPrice: unitPrice,
        currentUnitPrice: unitPrice,
      }),
    )
    .max(100),
  currentItems: z
    .array(
      z.looseObject({
        recipeId,
        name: recipeName,
        unitPrice,
        costComplete: z.boolean(),
      }),
    )
    .min(1)
    .max(100),
})

export function orderReviewDetails(
  error: unknown,
): OrderReviewDetails | undefined {
  if (
    !(error instanceof ApiError) ||
    error.status !== 409 ||
    error.code !== 'ORDER_REVIEW_REQUIRED'
  ) {
    return undefined
  }
  const parsed = reviewDetails.safeParse(error.details)
  if (!parsed.success) return undefined
  const details = parsed.data
  if (
    details.reasons.includes('PRICE_CHANGED') !==
    details.priceChanges.length > 0
  ) {
    return undefined
  }
  const currentItems = details.currentItems
  const priceChanges = details.priceChanges
  const changesMatchCurrentItems = priceChanges.every((change) =>
    currentItems.some(
      (item) =>
        item.recipeId === change.recipeId &&
        item.unitPrice === change.currentUnitPrice,
    ),
  )
  if (!changesMatchCurrentItems) return undefined
  return details
}
