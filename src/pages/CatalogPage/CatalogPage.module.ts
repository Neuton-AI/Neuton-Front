import { useLocation, useSearchParams } from 'react-router-dom'
import {
  useAuth,
  useCurrentShop,
  useShopMemberships,
} from '@/features/auth/auth'
import { useInventory } from '@/features/inventory/inventoryApi'
import { useReceipts } from '@/features/receipts/receiptsApi'
import { useRecipes } from '@/features/recipes/recipesApi'
import { ingredientLinkSummary } from '@/features/recipes/selectors'
import { isInventoryEnabled } from '@/lib/featureFlags'
import { runInBackground } from '@/lib/runInBackground'

type Tab = 'recipes' | 'receipts' | 'inventory'

const TABS: { key: Tab; label: string }[] = [
  { key: 'recipes', label: 'Recipes' },
  { key: 'receipts', label: 'Receipts' },
  { key: 'inventory', label: 'Inventory' },
]

export function useCatalogPage() {
  const location = useLocation()
  const { user, userId } = useAuth()

  const { memberships, activeShopId, hasPermission } = useShopMemberships(
    user?.id,
  )

  const shop = useCurrentShop(memberships, activeShopId)

  const [searchParams, setSearchParams] = useSearchParams()

  const visibleTabs = isInventoryEnabled()
    ? TABS
    : TABS.filter((t) => t.key !== 'inventory')

  const requestedTab = searchParams.get('tab')

  const tab =
    visibleTabs.find((entry) => entry.key === requestedTab)?.key ?? 'recipes'
  const canCreateRecipe = hasPermission('recipes.create')
  const captureKind: 'recipe' | undefined =
    tab === 'recipes' && canCreateRecipe ? 'recipe' : undefined
  const canCaptureForTab =
    tab === 'recipes' ? canCreateRecipe : hasPermission('receipts.upload')

  const recipesQuery = useRecipes(userId, activeShopId, tab === 'recipes')

  const inventoryQuery = useInventory(userId, activeShopId, tab === 'inventory')

  const receiptsQuery = useReceipts(userId, activeShopId, tab === 'receipts')

  const recipes = (recipesQuery.data?.recipes ?? [])
    .filter((recipe) => recipe.isActive)
    .map((recipe) => ({ ...recipe, ...ingredientLinkSummary(recipe.costing) }))

  const inventory = inventoryQuery.data?.items ?? []

  const receipts = receiptsQuery.data?.receipts ?? []

  const errors: Partial<Record<Tab, string>> = {}

  const queries = {
    recipes: recipesQuery,
    inventory: inventoryQuery,
    receipts: receiptsQuery,
  }
  for (const { key } of TABS) {
    const query = queries[key]
    if (query.error) {
      errors[key] =
        query.error instanceof Error
          ? query.error.message
          : 'Could not load this list'
    }
  }

  const loadingTab = queries[tab].isLoading ? tab : null

  const refetchTab = (which: Tab) => {
    runInBackground(queries[which].refetch())
  }

  const currency = shop?.currency ?? 'USD'

  const showInventoryGrid =
    tab === 'inventory' &&
    !errors.inventory &&
    loadingTab !== 'inventory' &&
    inventory.length > 0
  const handleSelectTab = (key: Tab) => {
    setSearchParams(key === 'recipes' ? {} : { tab: key })
  }
  return {
    recipeNavigationState: {
      recipeReturnTo: `${location.pathname}${location.search}${location.hash}`,
    },
    shop,
    tab,
    captureKind,
    canCaptureForTab,
    recipes,
    inventory,
    receipts,
    errors,
    loadingTab,
    refetchTab,
    currency,
    showInventoryGrid,
    handleSelectTab,
  }
}
export type CatalogPageModel = ReturnType<typeof useCatalogPage>
