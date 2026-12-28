import type { RecipeCosting } from './types'

export function ingredientLinkSummary({
  totalCount: total,
  linkedCount: linked,
  costComplete,
}: RecipeCosting) {
  return { total, linked, incomplete: !costComplete }
}
