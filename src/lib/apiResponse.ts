import type { ZodType } from 'zod'
import { apiFetch, type RequestOptions } from '@/lib/api'

export function parseApiResponse<T>(schema: ZodType<T>, payload: unknown): T {
  const parsed = schema.safeParse(payload)
  if (!parsed.success) {
    throw new Error('The server returned an invalid response.', {
      cause: parsed.error,
    })
  }
  return parsed.data
}

export async function apiFetchJson<T>(
  path: string,
  options: RequestOptions,
  schema: ZodType<T>,
): Promise<T> {
  return parseApiResponse(schema, await apiFetch(path, options))
}

export async function apiFetchNoContent(
  path: string,
  options: RequestOptions,
): Promise<void> {
  const payload = await apiFetch(path, options)
  if (payload !== undefined) {
    throw new Error('The server returned an invalid response.')
  }
}
