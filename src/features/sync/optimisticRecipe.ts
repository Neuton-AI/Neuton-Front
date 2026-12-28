import { z } from 'zod'

const ingredientFields = {
  extractedName: z.string(),
  rawMaterialName: z.string().nullish(),
  quantity: z.number(),
  rawSrcUnit: z.string().nullish(),
  inventoryItemId: z.string().nullish(),
  generalPriceId: z.string().nullish(),
}
const costingSchema = z.looseObject({
  ingredients: z.array(
    z.looseObject({ ...ingredientFields, linked: z.boolean().optional() }),
  ),
})
const updateSchema = z.looseObject({
  ingredients: z.array(z.looseObject(ingredientFields)).optional(),
  prepTimeMinutes: z.number().optional(),
  yieldQuantity: z.number().optional(),
})

import type { DocumentData } from './types'

export function optimisticRecipe(
  data: DocumentData,
  body: Record<string, unknown>,
): DocumentData {
  const costing = costingSchema.safeParse(data.costing).data
  const update = updateSchema.safeParse(body).data
  const next = { ...data, ...body }
  if (!costing || !update) return next
  const previous = costing.ingredients
  const ingredientsChanged =
    update.ingredients &&
    (update.ingredients.length !== previous.length ||
      update.ingredients.some((item, index) => {
        const old = previous.at(index)
        return (
          !old ||
          item.extractedName !== old.extractedName ||
          item.rawMaterialName !== old.rawMaterialName ||
          item.quantity !== old.quantity ||
          item.rawSrcUnit !== old.rawSrcUnit ||
          item.inventoryItemId !== old.inventoryItemId ||
          item.generalPriceId !== old.generalPriceId
        )
      }))
  const costChanged =
    ingredientsChanged ||
    (update.prepTimeMinutes !== undefined &&
      update.prepTimeMinutes !== data.prepTimeMinutes) ||
    (update.yieldQuantity !== undefined &&
      update.yieldQuantity !== Number(data.yieldQuantity)) ||
    (body.targetMarginPct !== undefined &&
      String(
        z
          .union([z.string(), z.number(), z.null()])
          .safeParse(body.targetMarginPct).data,
      ) !==
        String(
          z
            .union([z.string(), z.number(), z.null()])
            .safeParse(data.targetMarginPct).data,
        ))
  if (!costChanged) return next

  const ingredients =
    update.ingredients?.map((item) => ({
      ...item,
      retrievedName: item.extractedName,
      averageUnitCost: null,
      lineCost: null,
      currentQuantity: 0,
      linked: Boolean(item.inventoryItemId || item.generalPriceId),
    })) ?? previous
  const linkedCount = ingredients.filter(
    (ingredient) => ingredient.linked,
  ).length
  const totalCount = ingredients.length

  return {
    ...next,
    orderPricing: null,
    orderPricingError: {
      code: 'ORDER_PRICING_UNAVAILABLE',
      message: 'Recipe pricing requires a synced costing snapshot',
    },
    costing: {
      ...costing,
      costComplete: false,
      unitCost: null,
      batchCost: null,
      retailPrice: null,
      inStock: false,
      linkedCount,
      totalCount,
      unresolvedCount: totalCount - linkedCount,
      ingredients,
    },
  }
}
