import type { ZodType } from 'zod'
import { apiFetch, type RequestOptions } from '@/lib/api'

export async function apiFetchJson<T>(
  path: string,
  schema: ZodType<T>,
  options: RequestOptions = {},
): Promise<T> {
  const payload: unknown = await apiFetch(path, options)
  const parsed = payload == null ? undefined : schema.safeParse(payload)
  if (!parsed?.success) {
    throw new Error('The server returned an invalid response.')
  }
  return parsed.data
}

export async function apiFetchNoContent(
  path: string,
  options: RequestOptions,
): Promise<void> {
  const payload: unknown = await apiFetch(path, options)
  if (payload !== undefined) {
    throw new Error('The server returned an invalid response.')
  }
}
