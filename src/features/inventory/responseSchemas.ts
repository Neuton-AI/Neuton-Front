import { z } from 'zod'

export const inventoryItemSchema = z.looseObject({
  id: z.string(),
  shopId: z.string(),
  categoryId: z.string().nullable(),
  name: z.string(),
  rawMaterialName: z.string(),
  sku: z.string().nullable(),
  imageUrl: z.string().nullable(),
  unit: z.string(),
  baseUnit: z.string(),
  baseUnitAmount: z.string(),
  baseUnitCost: z.string(),
  currentQuantity: z.string(),
  reorderLevel: z.string().nullable(),
  lastUnitCost: z.string().nullable(),
  averageUnitCost: z.string().nullable(),
  isActive: z.boolean(),
  isLowStock: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
})
