import { useAuth, useShopMemberships } from '@/features/auth/auth'
import { resolveRecipePreviewPhoto } from '@/features/recipes/photoModel'
import { useRecipePhotoUrl } from '@/features/recipes/recipePhotosApi'
import type { Recipe } from '@/features/recipes/types'

export function useRecipeCardThumbnail(
  recipe: Pick<Recipe, 'id' | 'photos' | 'previewPhotoId' | 'imageUrl'>,
) {
  const { user, userId } = useAuth()
  const { activeShopId } = useShopMemberships(user?.id)
  const previewPhoto = resolveRecipePreviewPhoto(
    recipe.photos,
    recipe.previewPhotoId,
  )
  const resolved = useRecipePhotoUrl(
    userId,
    activeShopId,
    recipe.id,
    previewPhoto,
  )
  return {
    thumbnailUrl: previewPhoto ? resolved.url : recipe.imageUrl,
    onImageError:
      previewPhoto && !previewPhoto.localOnly ? resolved.refresh : undefined,
  }
}
