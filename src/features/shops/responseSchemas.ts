import { z } from 'zod'

export const shopSchema = z.looseObject({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
  currency: z.string(),
  timezone: z.string(),
  countryCode: z.string(),
  storeAddress: z.string().nullable(),
  targetProfitMargin: z.string(),
  hourlyLaborCost: z.string(),
  deliveryBaseFee: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
})
