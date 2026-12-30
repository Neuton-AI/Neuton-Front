import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import {
  useAuth,
  useCurrentShop,
  useShopMemberships,
} from '@/features/auth/auth'
import { useRecipeNavigation } from '@/features/recipes/recipeNavigation'
import {
  useArchiveRecipe,
  useRecipe,
  useVerifyRecipe,
} from '@/features/recipes/recipesApi'
import { ingredientLinkSummary } from '@/features/recipes/selectors'
import { useDocumentVerification } from '@/features/sync/documentResponse'
import { runInBackground } from '@/lib/runInBackground'

export function useRecipeDetailPage() {
  const { id = '' } = useParams()

  const { user, userId } = useAuth()

  const { memberships, activeShopId, hasPermission } = useShopMemberships(
    user?.id,
  )

  const shop = useCurrentShop(memberships, activeShopId)

  const recipeQuery = useRecipe(userId, activeShopId, id)

  const recipe = recipeQuery.data?.recipe ?? null

  const verifyMutation = useVerifyRecipe(userId, activeShopId)

  const archiveMutation = useArchiveRecipe(userId, activeShopId)

  const { verifyError, verifyDiagnosticId, submitVerification } =
    useDocumentVerification('recipe', userId, activeShopId, id)

  const [archiveError, setArchiveError] = useState<string | null>(null)

  const loading = recipeQuery.isLoading && !recipe

  const error = recipeQuery.error
    ? recipeQuery.error instanceof Error
      ? recipeQuery.error.message
      : 'Could not load the recipe.'
    : null

  const currency = shop?.currency ?? 'USD'

  const {
    close,
    edit: openEditor,
    linkIngredient: openIngredientLink,
  } = useRecipeNavigation()

  const navigate = useNavigate()

  const canVerify =
    hasPermission('recipes.verify') && recipe?.status === 'unverified'
  const canEdit =
    hasPermission('recipes.edit') &&
    (recipe?.status === 'unverified' || recipe?.status === 'verified')
  const canArchive =
    hasPermission('recipes.archive') &&
    recipe?.isActive === true &&
    recipe.status !== 'unverified'

  const verify = async () => {
    if (
      !userId ||
      !activeShopId ||
      !id ||
      !canVerify ||
      verifyMutation.isPending
    ) {
      return
    }

    await submitVerification(() => verifyMutation.mutateAsync({ id }))
  }

  const steps = (recipe?.steps ?? []).map((step) => step.instruction)

  const archive = async () => {
    if (
      !userId ||
      !activeShopId ||
      !id ||
      !canArchive ||
      archiveMutation.isPending
    ) {
      return
    }
    if (
      !window.confirm(
        'Archive this recipe? It will be removed from the catalog and new orders. Its ingredients, scans, and order history will be kept.',
      )
    ) {
      return
    }

    setArchiveError(null)
    try {
      await archiveMutation.mutateAsync({ id })
      navigate('/catalog?tab=recipes', { replace: true })
    } catch (cause) {
      setArchiveError(
        cause instanceof Error
          ? cause.message
          : 'Could not archive the recipe.',
      )
    }
  }

  const { total, linked, incomplete } = recipe
    ? ingredientLinkSummary(recipe.costing)
    : { total: 0, linked: 0, incomplete: false }
  const [costWarningDismissedFor, setCostWarningDismissedFor] = useState<
    string | null
  >(null)
  const [costWarningExitingFor, setCostWarningExitingFor] = useState<
    string | null
  >(null)
  const showCostWarning =
    canVerify && incomplete && costWarningDismissedFor !== id
  const costWarningExiting = showCostWarning && costWarningExitingFor === id

  useEffect(() => {
    if (!showCostWarning) return
    const exitTimeout = window.setTimeout(() => {
      setCostWarningExitingFor(id)
    }, 2000)
    const dismissTimeout = window.setTimeout(() => {
      setCostWarningDismissedFor(id)
    }, 2600)
    return () => {
      window.clearTimeout(exitTimeout)
      window.clearTimeout(dismissTimeout)
    }
  }, [id, showCostWarning])

  const handleRetry = () => {
    runInBackground(recipeQuery.refetch())
  }
  const verifyPending = verifyMutation.isPending
  const archivePending = archiveMutation.isPending
  const edit = () => {
    if (!canEdit || !id) return
    openEditor()
  }
  const linkIngredient = (index: number) => {
    const ingredient = recipe?.costing.ingredients[index]
    if (!canEdit || !id || !ingredient || ingredient.linked) return
    openIngredientLink(ingredient.id ?? `original-${index}`)
  }
  return {
    userId,
    activeShopId,
    edit,
    linkIngredient,
    recipe,
    verifyError,
    verifyDiagnosticId,
    archiveError,
    loading,
    error,
    currency,
    close,
    canVerify,
    canEdit,
    canArchive,
    verify,
    steps,
    archive,
    total,
    linked,
    incomplete,
    showCostWarning,
    costWarningExiting,
    handleRetry,
    verifyPending,
    archivePending,
  }
}
export type RecipeDetailPageModel = ReturnType<typeof useRecipeDetailPage>
