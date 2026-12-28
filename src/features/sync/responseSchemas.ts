import { z } from 'zod'

export const kindSchema = z.enum(['receipt', 'recipe', 'order'])

export const documentDataSchema = z.looseObject({
  id: z.string(),
})
