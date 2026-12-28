import { z } from 'zod'

const orderStatusSchema = z.enum(['processing', 'delivered', 'cancelled'])

const orderPaymentSummarySchema = z.looseObject({
  status: z.enum(['unpaid', 'deposited', 'paid', 'pending_refund', 'refunded']),
  totalReceived: z.string(),
  balanceDue: z.string(),
  refundDue: z.string(),
  depositAmount: z.string(),
  depositDate: z.string().nullable(),
})

export const orderSchema = z.looseObject({
  id: z.string(),
  orderNumber: z.number(),
  shopId: z.string(),
  userId: z.string().nullable(),
  customerName: z.string().nullable(),
  orderDate: z.string(),
  deliveryDate: z.string().nullable().optional(),
  destinationAddress: z.string().nullable(),
  deliveryFee: z.string(),
  appliedProfitMargin: z.string().nullable().optional(),
  totalCost: z.string().optional(),
  totalAmount: z.string(),
  status: orderStatusSchema,
  paymentSummary: orderPaymentSummarySchema.optional(),
  netProfit: z.number().optional(),
  createdAt: z.string(),
})

const orderDetailItemSchema = z.looseObject({
  id: z.string(),
  recipeId: z.string(),
  name: z.string(),
  quantity: z.string(),
  costComplete: z.boolean(),
  unitCost: z.string().optional(),
  unitPrice: z.string(),
})

const orderPaymentSchema = z.looseObject({
  amount: z.string(),
  occurredAt: z.string(),
  id: z.string(),
  kind: z.enum(['deposit', 'payment', 'refund']),
  recordedAt: z.string(),
  recordedByUserId: z.string().nullable(),
})

const finishedStockSchema = z.looseObject({
  id: z.string(),
  recipeId: z.string(),
  sourceOrderItemId: z.string(),
  quantityAdded: z.number(),
  quantityRemaining: z.number(),
  unitCost: z.string().optional(),
  costComplete: z.boolean(),
  createdAt: z.string(),
})

export const orderDetailSchema = orderSchema.extend({
  items: z.array(orderDetailItemSchema),
  paymentHistory: z.array(orderPaymentSchema).optional(),
  cancellationMadeItems: z.boolean().nullable().default(null),
  cancelledAt: z.string().nullable().default(null),
  cancelledByUserId: z.string().nullable().default(null),
  stockAdded: z.array(finishedStockSchema).default([]),
})

export const createOrderResultSchema = z.looseObject({
  order: orderSchema,
  totals: z.looseObject({
    totalAmount: z.number(),
    deliveryFee: z.number(),
    totalCost: z.number().optional(),
    netProfit: z.number().optional(),
    profitMarginPercent: z.number().optional(),
  }),
})

export const orderEditSnapshotSchema = z.looseObject({
  order: orderDetailSchema,
  syncVersion: z.number(),
})

export const cancelOrderResultSchema = z.discriminatedUnion('outcome', [
  z.looseObject({ outcome: z.literal('deleted'), orderId: z.string() }),
  orderEditSnapshotSchema.extend({
    outcome: z.literal('cancelled'),
    stockAdded: z.array(finishedStockSchema),
  }),
])
