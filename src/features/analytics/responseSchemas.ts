import { z } from 'zod'

const dashboardPeriodSchema = z.enum(['7d', '30d', '90d', '12m'])

const lowStockItemSchema = z.looseObject({
  id: z.string(),
  name: z.string(),
  unit: z.string(),
  currentQuantity: z.number(),
  reorderLevel: z.number(),
})

export const dashboardSummarySchema = z.looseObject({
  period: dashboardPeriodSchema,
  range: z.looseObject({
    from: z.string(),
    to: z.string(),
  }),
  summary: z.looseObject({
    revenue: z.number(),
    expenses: z.number(),
    deliveryFees: z.number(),
    productionCost: z.number(),
    netProfit: z.number(),
    orderCount: z.number(),
    profitMarginPercent: z.number(),
  }),
  trend: z.looseObject({
    revenuePercent: z.number(),
    profitPercent: z.number(),
    expensesPercent: z.number(),
  }),
  graph: z.array(
    z.looseObject({
      date: z.string(),
      revenue: z.number(),
      expenses: z.number(),
      netProfit: z.number(),
    }),
  ),
  topItem: z
    .looseObject({
      recipeId: z.string().nullable(),
      name: z.string(),
      imageUrl: z.string().nullable(),
      unitsSold: z.number(),
      revenue: z.number(),
      netProfit: z.number(),
    })
    .nullable(),
  orderProfitability: z.looseObject({
    average: z.number(),
    median: z.number(),
    sampleSize: z.number(),
  }),
  lowStock: z.array(lowStockItemSchema),
})
