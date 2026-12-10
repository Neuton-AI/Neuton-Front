import type { Recipe, RecipeUpdate } from '@/features/recipes/types';
import type { DocumentData } from './types';

/** Reflect parsed ingredient edits immediately; let the server recalculate prices. */
export function optimisticRecipe(
  data: DocumentData,
  body: Record<string, unknown>,
): DocumentData {
  const recipe = data as unknown as Recipe;
  const update = body as Partial<RecipeUpdate>;
  const next = { ...data, ...body };
  if (!recipe.costing) return next;
  const previous = recipe.costing.ingredients;
  const ingredientsChanged =
    update.ingredients &&
    (update.ingredients.length !== previous.length ||
      update.ingredients.some((item, index) => {
        const old = previous[index];
        return (
          !old ||
          item.extractedName !== old.extractedName ||
          item.rawMaterialName !== old.rawMaterialName ||
          item.quantity !== Number(old.quantity) ||
          item.rawSrcUnit !== old.rawSrcUnit ||
          item.inventoryItemId !== old.inventoryItemId ||
          item.generalPriceId !== old.generalPriceId
        );
      }));
  const costChanged =
    ingredientsChanged ||
    (update.prepTimeMinutes !== undefined &&
      update.prepTimeMinutes !== recipe.prepTimeMinutes) ||
    (update.yieldQuantity !== undefined &&
      update.yieldQuantity !== Number(recipe.yieldQuantity)) ||
    (body.targetMarginPct !== undefined &&
      String(body.targetMarginPct) !== String(recipe.targetMarginPct));
  if (!costChanged) return next;

  const ingredients = update.ingredients?.map((item) => ({
    ...item,
    retrievedName: item.extractedName,
    averageUnitCost: null,
    lineCost: null,
    currentQuantity: 0,
    linked: Boolean(item.inventoryItemId || item.generalPriceId),
  })) ?? previous;
  const linkedCount = ingredients.filter((ingredient) => ingredient.linked).length;
  const totalCount = ingredients.length;

  return {
    ...next,
    orderPricing: null,
    orderPricingError: {
      code: 'ORDER_PRICING_UNAVAILABLE',
      message: 'Recipe pricing requires a synced costing snapshot',
    },
    costing: {
      ...recipe.costing,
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
  };
}
