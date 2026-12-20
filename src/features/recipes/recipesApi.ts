import { analyticsKeys } from '@/features/analytics/keys';
import type {
  ManualProduct,
  ManualProductInput,
  ManualProductUsage,
} from './types';
import { recipesKeys } from '@/features/recipes/keys';
import {
  type BarcodePrice,
  type BarcodePriceInput,
  type Recipe,
  type RecipeGalleryDraftSave,
  type RecipeUpdate,
} from '@/features/recipes/types';
import { documentFetch as apiFetch } from '@/features/sync/documentsApi';
import { saveRecipeWithPhotos } from '@/features/sync/recipePhotosSync';
import type { ShopId, UserId } from '@/lib/queryTypes';
import { enabled } from '@/lib/queryTypes';
import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';

export function useRecipes(
  userId: UserId,
  shopId: ShopId,
  active = true,
): UseQueryResult<{ recipes: Recipe[] }> {
  return useQuery({
    queryKey: recipesKeys.recipes(shopId),
    queryFn: ({ signal }) =>
      apiFetch<{ recipes: Recipe[] }>('/recipes?includeUnverified=true', {
        userId,
        shopId,
        signal,
      }),
    enabled: enabled(userId, shopId) && active,
  });
}

export function useRecipe(
  userId: UserId,
  shopId: ShopId,
  id: string,
): UseQueryResult<{ recipe: Recipe }> {
  return useQuery({
    queryKey: recipesKeys.recipe(shopId, id),
    queryFn: ({ signal }) =>
      apiFetch<{ recipe: Recipe }>(`/recipes/${id}`, { userId, shopId, signal }),
    enabled: enabled(userId, shopId) && Boolean(id),
  });
}

export function useVerifyRecipe(
  userId: UserId,
  shopId: ShopId,
): UseMutationResult<{ recipe: Recipe }, Error, { id: string }> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id }) =>
      apiFetch<{ recipe: Recipe }>(`/recipes/${id}/verify`, {
        method: 'POST',
        userId,
        shopId,
        // Every field of the body is optional, but the endpoint still parses an
        // object — a bodyless POST comes back as a 400.
        body: {},
      }),
    onSuccess: (data, { id }) => {
      const key = recipesKeys.recipe(shopId, id);
      queryClient.setQueryData<{ recipe: Recipe }>(key, (old) =>
        old
          ? {
              recipe: {
                ...old.recipe,
                status: data.recipe.status ?? 'verified',
              },
            }
          : old,
      );
      void queryClient.invalidateQueries({ queryKey: key });
      void queryClient.invalidateQueries({
        queryKey: recipesKeys.recipes(shopId),
      });
    },
  });
}

export function useArchiveRecipe(
  userId: UserId,
  shopId: ShopId,
): UseMutationResult<{ ok: true }, Error, { id: string }> {
  const queryClient = useQueryClient();
  return useMutation({
    networkMode: 'always',
    mutationFn: ({ id }) =>
      apiFetch<{ ok: true }>(`/recipes/${id}/archive`, {
        method: 'POST',
        userId,
        shopId,
      }),
    onSuccess: (_data, { id }) => {
      const detailKey = recipesKeys.recipe(shopId, id);
      queryClient.setQueryData<{ recipe: Recipe }>(detailKey, (detail) =>
        detail ? { recipe: { ...detail.recipe, isActive: false } } : detail,
      );
      void queryClient.invalidateQueries({ queryKey: detailKey });
      void queryClient.invalidateQueries({
        queryKey: recipesKeys.recipes(shopId),
      });
      void queryClient.invalidateQueries({
        queryKey: analyticsKeys.dashboardRoot,
      });
    },
  });
}

export function useUpdateRecipe(userId: UserId, shopId: ShopId) {
  const queryClient = useQueryClient();
  return useMutation({
    // documentFetch saves to IndexedDB first; its sync engine owns network retries.
    networkMode: 'always',
    mutationFn: ({
      id,
      body,
      gallery,
    }: {
      id: string;
      body?: Partial<RecipeUpdate>;
      gallery?: RecipeGalleryDraftSave;
    }) => {
      if (gallery) {
        return saveRecipeWithPhotos(
          id,
          { recipePatch: body, gallery },
          { userId, shopId },
        );
      }
      return apiFetch<{ recipe: Omit<Recipe, 'costing'> }>(`/recipes/${id}`, {
        method: 'PATCH',
        userId,
        shopId,
        body,
      });
    },
    onSuccess: (_data, { id }) => {
      void queryClient.invalidateQueries({
        queryKey: recipesKeys.recipe(shopId, id),
      });
      void queryClient.invalidateQueries({
        queryKey: recipesKeys.recipes(shopId),
      });
      void queryClient.invalidateQueries({
        queryKey: analyticsKeys.dashboardRoot,
      });
    },
  });
}

export function useBarcodePrice(userId: UserId, shopId: ShopId) {
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: BarcodePriceInput }) =>
      apiFetch<{ price: BarcodePrice }>(`/recipes/${id}/barcode-price`, {
        method: 'POST',
        userId,
        shopId,
        body,
      }),
  });
}

export function useManualProduct(userId: UserId, shopId: ShopId) {
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: ManualProductInput }) =>
      apiFetch<{ product: ManualProduct; usage: ManualProductUsage }>(
        `/recipes/${id}/manual-product`,
        {
          method: 'POST',
          userId,
          shopId,
          body,
        },
      ),
  });
}
