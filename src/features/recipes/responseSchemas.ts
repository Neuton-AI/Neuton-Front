import { z } from 'zod'
import { documentSourceSchema } from '@/features/uploads/responseSchemas'

const recipeOrderPricingSchema = z.looseObject({
  unitPrice: z.string(),
  unitCost: z.string(),
  costComplete: z.boolean(),
})

const recipeOrderPricingErrorSchema = z.looseObject({
  code: z.enum(['INVALID_RECIPE_YIELD', 'ORDER_PRICING_UNAVAILABLE']),
  message: z.string(),
})

const recipePhotoSchema = z.looseObject({
  id: z.string(),
  contentType: z.string(),
  width: z.number(),
  height: z.number(),
  byteSize: z.number(),
  position: z.number(),
  createdAt: z.string(),
  localOnly: z.boolean().optional(),
  originalFilename: z.string().nullable().optional(),
})

const recipeIngredientSchema = z.looseObject({
  id: z.string().optional(),
  retrievedName: z.string(),
  quantity: z.number(),
  rawSrcUnit: z.string(),
  rawMaterialName: z.string(),
  baseUnit: z.string().nullable().optional(),
  baseUnitAmount: z.string().nullable().optional(),
  averageUnitCost: z.number().nullable(),
  lineCost: z.number().nullable(),
  currentQuantity: z.number(),
  inventoryItemId: z.string().nullable(),
  generalPriceId: z.string().nullable(),
  extractedName: z.string(),
  linked: z.boolean(),
})

const recipeCostingSchema = z.looseObject({
  costComplete: z.boolean(),
  unresolvedCount: z.number(),
  ingredientsCost: z.number(),
  laborCost: z.number(),
  batchCost: z.number().nullable(),
  unitCost: z.number().nullable(),
  yieldQuantity: z.number(),
  retailPrice: z.number().nullable(),
  appliedMarginPercent: z.union([z.number(), z.literal('0.00')]),
  inStock: z.boolean(),
  ingredients: z.array(recipeIngredientSchema),
  linkedCount: z.number(),
  totalCount: z.number(),
})

export const recipeSchema = z.looseObject({
  orderPricing: recipeOrderPricingSchema.nullable(),
  orderPricingError: recipeOrderPricingErrorSchema.nullable(),
  localServerVersion: z.number().optional(),
  localUpload: z.boolean().optional(),
  sources: z.array(documentSourceSchema).optional(),
  id: z.string(),
  shopId: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  imageUrl: z.string().nullable(),
  previewPhotoId: z.string().nullable().optional(),
  photos: z.array(recipePhotoSchema).optional(),
  categoryId: z.string().nullable(),
  prepTimeMinutes: z.number(),
  yieldQuantity: z.union([z.string(), z.number()]).transform(String),
  yieldUnit: z.string(),
  targetMarginPct: z
    .union([z.string(), z.number()])
    .transform(String)
    .nullable(),
  allergens: z.array(z.string()).nullable(),
  steps: z.array(
    z.looseObject({
      stepNumber: z.number(),
      instruction: z.string(),
    }),
  ),
  isActive: z.boolean(),
  status: z.union([
    z.undefined(),
    z.literal('failed'),
    z.literal('pending'),
    z.literal('processing'),
    z.literal('unverified'),
    z.literal('verified'),
  ]),
  createdAt: z.string(),
  updatedAt: z.string(),
  costing: recipeCostingSchema,
})

export const barcodePriceSchema = z.looseObject({
  id: z.string(),
  rawName: z.string(),
  rawMaterialName: z.string(),
  rawSrcUnit: z.string(),
  quantity: z.number(),
  baseUnit: z.string(),
  baseUnitAmount: z.union([z.string(), z.number()]),
  baseUnitCost: z.union([z.string(), z.number()]),
})

export const manualProductSchema = z.looseObject({
  id: z.string(),
  name: z.string(),
  rawMaterialName: z.string(),
})

export const manualProductUsageSchema = z.looseObject({
  baseUnit: z.string(),
  baseUnitAmount: z.number(),
})
