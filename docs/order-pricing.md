# Local recipe order pricing

Synced `Recipe` records carry explicit `orderPricing: RecipeOrderPricing | null` and
`orderPricingError: RecipeOrderPricingError | null` fields from `GET /api/v1/recipes`,
`GET /api/v1/recipes/:id`, and `x-sync-snapshot: true` downloads. When present,
`unitPrice` is a decimal string with two places, `unitCost` has four places, and
`costComplete` is a boolean indicating whether full costing is known.

The client reads `recipe.orderPricing` and `recipe.orderPricingError` directly and
never reconstructs order pricing from `recipe.costing` or divides local ingredient
and labor subtotals. Active verified recipes with a non-null `orderPricing`
projection are selectable in New Order, including partial-cost (`costComplete: false`),
zero-price, and out-of-stock recipes. An explicit `null` projection (such as
`INVALID_RECIPE_YIELD` or `ORDER_PRICING_UNAVAILABLE`) is never replaced with a
zero price and blocks selection or saving until a valid projection arrives.

The cursor sync engine (`neuton-documents-v2`) downloads updated recipe snapshots
whenever server dependency triggers advance a recipe's revision. Equal versions
need no extra download, and no picker pricing request or screen-specific polling is
used.

Pending recipe scans and optimistic ingredient, yield, prep-time, or recipe-margin
edits set `orderPricing` to `null` and `orderPricingError` to
`ORDER_PRICING_UNAVAILABLE` until a costed server snapshot arrives. Renaming a
recipe preserves its current `orderPricing`.
