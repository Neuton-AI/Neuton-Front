import type { ZodType } from 'zod'
import type { RequestOptions } from '@/lib/api'
import { parseApiResponse } from '@/lib/apiResponse'
import { documentFetch } from './documentsApi'

export async function documentFetchDecoded<T>(
  path: string,
  context: RequestOptions,
  schema: ZodType<T>,
): Promise<T> {
  return parseApiResponse(schema, await documentFetch(path, context))
}
