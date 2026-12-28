import { describe, expect, it } from 'vitest'
import { buildRecipe } from '@/test/factories/recipes.factory'
import { ingredientLinkSummary } from './selectors'

describe('ingredientLinkSummary', () => {
  it('reads explicit complete counts', () => {
    expect(ingredientLinkSummary(buildRecipe().costing)).toEqual({
      linked: 1,
      total: 1,
      incomplete: false,
    })
  })

  it('reads explicit partial counts even when the ingredient projection carries fewer rows', () => {
    const { costing } = buildRecipe()
    expect(
      ingredientLinkSummary({
        ...costing,
        costComplete: false,
        linkedCount: 2,
        totalCount: 3,
      }),
    ).toEqual({
      linked: 2,
      total: 3,
      incomplete: true,
    })
  })
})
