import { type UseQueryResult, useQuery } from '@tanstack/react-query'
import { z } from 'zod'
import { uploadsKeys } from '@/features/uploads/keys'
import { apiFetchJson } from '@/lib/apiResponse'
import type { ShopId, UserId } from '@/lib/queryTypes'
import { enabled } from '@/lib/queryTypes'

const signedDownloadSchema = z.object({
  url: z.url({ protocol: /^https?$/ }),
  expiresIn: z.number(),
})

type SignedDownload = z.infer<typeof signedDownloadSchema>

export function signedDownloadOptions(
  userId: UserId,
  shopId: ShopId,
  storagePath: string,
) {
  return {
    queryKey: uploadsKeys.signedDownloadUrl(shopId, storagePath),
    queryFn: ({ signal }: { signal: AbortSignal }) =>
      apiFetchJson(
        '/uploads/download-url',
        {
          method: 'POST',
          userId,
          shopId,
          signal,
          body: { path: storagePath },
        },
        signedDownloadSchema,
      ),
    staleTime: 50 * 60 * 1000,
    gcTime: 50 * 60 * 1000,
  }
}

export function useSignedDownloadUrl(
  userId: UserId,
  shopId: ShopId,
  storagePath: string,
): UseQueryResult<SignedDownload> {
  return useQuery({
    ...signedDownloadOptions(userId, shopId, storagePath),
    enabled: enabled(userId, shopId) && Boolean(storagePath),
  })
}
