import {
  type UseMutationResult,
  type UseQueryResult,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { z } from 'zod'
import { analyticsKeys } from '@/features/analytics/keys'
import { recipesKeys } from '@/features/recipes/keys'
import {
  barcodePriceSchema,
  manualProductSchema,
  manualProductUsageSchema,
  recipeSchema,
} from '@/features/recipes/responseSchemas'
import type {
  BarcodePriceInput,
  ManualProductInput,
  Recipe,
  RecipeGalleryDraftSave,
  RecipeUpdate,
} from '@/features/recipes/types'
import { documentFetchDecoded } from '@/features/sync/documentResponse'
import { documentFetch } from '@/features/sync/documentsApi'
import { saveRecipeWithPhotos } from '@/features/sync/recipePhotosSync'
import type { ShopId, UserId } from '@/lib/queryTypes'
import { enabled } from '@/lib/queryTypes'
import { runInBackground } from '@/lib/runInBackground'

export function useRecipes(
  userId: UserId,
  shopId: ShopId,
  active = true,
): UseQueryResult<{ recipes: Recipe[] }> {
  return useQuery({
    queryKey: recipesKeys.recipes(shopId),
    queryFn: ({ signal }) =>
      documentFetchDecoded(
        '/recipes?includeUnverified=true',
        {
          userId,
          shopId,
          signal,
        },
        z.looseObject({
          recipes: z.array(recipeSchema),
        }),
      ),
    enabled: enabled(userId, shopId) && active,
  })
}

export function useRecipe(
  userId: UserId,
  shopId: ShopId,
  id: string,
): UseQueryResult<{ recipe: Recipe }> {
  return useQuery({
    queryKey: recipesKeys.recipe(shopId, id),
    queryFn: ({ signal }) =>
      documentFetchDecoded(
        `/recipes/${id}`,
        {
          userId,
          shopId,
          signal,
        },
        z.looseObject({
          recipe: recipeSchema,
        }),
      ),
    enabled: enabled(userId, shopId) && Boolean(id),
  })
}

export function useVerifyRecipe(
  userId: UserId,
  shopId: ShopId,
): UseMutationResult<
  { recipe: Pick<Recipe, 'status'> },
  Error,
  { id: string }
> {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id }) =>
      documentFetchDecoded(
        `/recipes/${id}/verify`,
        {
          method: 'POST',
          userId,
          shopId,
          body: {},
        },
        z.looseObject({
          recipe: recipeSchema.pick({ status: true }),
        }),
      ),
    onSuccess: (data, { id }) => {
      const key = recipesKeys.recipe(shopId, id)
      queryClient.setQueryData<{ recipe: Recipe }>(key, (old) =>
        old
          ? {
              recipe: {
                ...old.recipe,
                status: data.recipe.status ?? 'verified',
              },
            }
          : old,
      )
      runInBackground(queryClient.invalidateQueries({ queryKey: key }))
      runInBackground(
        queryClient.invalidateQueries({
          queryKey: recipesKeys.recipes(shopId),
        }),
      )
    },
  })
}

export function useArchiveRecipe(
  userId: UserId,
  shopId: ShopId,
): UseMutationResult<{ ok: true }, Error, { id: string }> {
  const queryClient = useQueryClient()
  return useMutation({
    networkMode: 'always',
    mutationFn: ({ id }) =>
      documentFetchDecoded(
        `/recipes/${id}/archive`,
        {
          method: 'POST',
          userId,
          shopId,
        },
        z.looseObject({
          ok: z.literal(true),
        }),
      ),
    onSuccess: (_data, { id }) => {
      const detailKey = recipesKeys.recipe(shopId, id)
      queryClient.setQueryData<{ recipe: Recipe }>(detailKey, (detail) =>
        detail ? { recipe: { ...detail.recipe, isActive: false } } : detail,
      )
      runInBackground(queryClient.invalidateQueries({ queryKey: detailKey }))
      runInBackground(
        queryClient.invalidateQueries({
          queryKey: recipesKeys.recipes(shopId),
        }),
      )
      runInBackground(
        queryClient.invalidateQueries({
          queryKey: analyticsKeys.dashboardRoot,
        }),
      )
    },
  })
}

export function useUpdateRecipe(userId: UserId, shopId: ShopId) {
  const queryClient = useQueryClient()
  return useMutation({
    networkMode: 'always',
    mutationFn: async ({
      id,
      body,
      gallery,
    }: {
      id: string
      body?: Partial<RecipeUpdate>
      gallery?: RecipeGalleryDraftSave
    }) => {
      if (gallery) {
        await saveRecipeWithPhotos(
          id,
          { recipePatch: body, gallery },
          { userId, shopId },
        )
        return
      }
      await documentFetch(`/recipes/${id}`, {
        method: 'PATCH',
        userId,
        shopId,
        body,
      })
    },
    onSuccess: (_data, { id }) => {
      runInBackground(
        queryClient.invalidateQueries({
          queryKey: recipesKeys.recipe(shopId, id),
        }),
      )
      runInBackground(
        queryClient.invalidateQueries({
          queryKey: recipesKeys.recipes(shopId),
        }),
      )
      runInBackground(
        queryClient.invalidateQueries({
          queryKey: analyticsKeys.dashboardRoot,
        }),
      )
    },
  })
}

export function useBarcodePrice(userId: UserId, shopId: ShopId) {
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: BarcodePriceInput }) =>
      documentFetchDecoded(
        `/recipes/${id}/barcode-price`,
        {
          method: 'POST',
          userId,
          shopId,
          body,
        },
        z.looseObject({
          price: barcodePriceSchema,
        }),
      ),
  })
}

export function useManualProduct(userId: UserId, shopId: ShopId) {
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: ManualProductInput }) =>
      documentFetchDecoded(
        `/recipes/${id}/manual-product`,
        {
          method: 'POST',
          userId,
          shopId,
          body,
        },
        z.looseObject({
          product: manualProductSchema,
          usage: manualProductUsageSchema,
        }),
      ),
  })
}
