import { z } from 'zod'
import { documentSourceSchema } from '@/features/uploads/responseSchemas'

const receiptStatusSchema = z.enum([
  'failed',
  'pending',
  'processing',
  'unverified',
  'verified',
])

const receiptItemSchema = z.looseObject({
  id: z.string(),
  shopId: z.string(),
  receiptId: z.string(),
  inventoryItemId: z.string().nullable(),
  rawName: z.string(),
  rawMaterialName: z.string(),
  rawSku: z.string().nullable(),
  quantity: z.string().nullable(),
  unitPrice: z.string().nullable(),
  totalPrice: z.string().nullable(),
  srcUnit: z.string().nullable(),
  rawSrcUnit: z.string().nullable(),
  srcUnitAmount: z.string().nullable(),
  baseUnit: z.string().nullable(),
  baseUnitAmount: z.string().nullable(),
  confidence: z.string().nullable(),
  createdAt: z.string(),
})

export const receiptSchema = z.looseObject({
  id: z.string(),
  shopId: z.string(),
  uploadedBy: z.string().nullable(),
  merchantName: z.string().nullable(),
  receiptDate: z.string().nullable(),
  totalAmount: z.string().nullable(),
  taxAmount: z.string().nullable(),
  currency: z.string().nullable(),
  status: receiptStatusSchema,
  errorMessage: z.string().nullable(),
  processedAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
})

export const receiptDetailSchema = receiptSchema.extend({
  items: z.array(receiptItemSchema),
  sources: z.array(documentSourceSchema),
})

export const receiptSummarySchema = receiptSchema.extend({
  itemCount: z.number().optional(),
  localUpload: z.boolean().optional(),
})

export const verifyReceiptOutcomeSchema = z.looseObject({
  receiptId: z.string(),
  status: z.literal('verified'),
  accepted: z.number(),
  rejected: z.number(),
})
