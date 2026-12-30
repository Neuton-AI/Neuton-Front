import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Recipe, RecipeStatus } from '@/features/recipes/types'
import type * as apiModule from '@/lib/api'
import { ApiError } from '@/lib/api'
import { asyncMock } from '@/test/asyncMock'
import { buildRecipe } from '@/test/factories/recipes.factory'
import { renderWithRouter } from '@/test/render'
import { requireTestValue } from '../../../test/requireTestValue'

const api = vi.hoisted(() => ({ apiFetch: vi.fn() }))

vi.mock('@/lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof apiModule>()),
  apiFetch: api.apiFetch,
}))

const state = vi.hoisted(() => ({
  role: 'owner',
}))

vi.mock('@/features/auth/auth', async () => {
  const { buildShop } = await import('@/test/factories/shops.factory')
  const shop = buildShop()
  return {
    useAuth: () => ({
      session: null,
      loading: false,
      user: { id: 'u1' },
      userId: 'userId-1',
    }),
    useShopMemberships: () => ({
      memberships: [{ shopId: 'shop-1', role: state.role, shops: shop }],
      activeShopId: 'shop-1',
      hasPermission: (permission: string) =>
        state.role !== 'member' &&
        ['recipes.edit', 'recipes.verify', 'recipes.archive'].includes(
          permission,
        ),
      loading: false,
      error: null,
      setActiveShopId: vi.fn(),
      reload: vi.fn(),
    }),
    useCurrentShop: () => shop,
  }
})

const { RecipeDetailPage } = await import(
  '@/pages/RecipeDetailPage/RecipeDetailPage'
)

function makeRecipe(status: RecipeStatus): Recipe {
  return buildRecipe({ status })
}

function mockApi() {
  function unlinkedRecipe(status: RecipeStatus) {
    const recipe = makeRecipe(status)
    Object.assign(recipe.costing, {
      costComplete: false,
      linkedCount: 0,
      unresolvedCount: 1,
      unitCost: null,
      batchCost: null,
      retailPrice: null,
      inStock: false,
    })
    Object.assign(requireTestValue(recipe.costing.ingredients[0]), {
      inventoryItemId: null,
      linked: false,
      averageUnitCost: null,
      lineCost: null,
    })
    recipe.orderPricing = {
      unitPrice: '0.50',
      unitCost: '0.5000',
      costComplete: false,
    }
    return recipe
  }
  const current: { status: RecipeStatus } = { status: 'unverified' }

  api.apiFetch.mockImplementation(
    asyncMock((path: string) => {
      if (path.startsWith('/recipes/') && path.endsWith('/verify')) {
        current.status = 'verified'
        return { recipe: unlinkedRecipe('verified') }
      }
      if (path.endsWith('/archive')) return { ok: true }
      return { recipe: unlinkedRecipe(current.status) }
    }),
  )

  return current
}

beforeEach(() => {
  api.apiFetch.mockReset()
  state.role = 'owner'
})

function renderDetail() {
  return renderWithRouter(
    <Routes>
      <Route path="/catalog" element={<h1>Catalog destination</h1>} />
      <Route path="/catalog/recipes/:id" element={<RecipeDetailPage />} />
      <Route
        path="/catalog/recipes/:id/edit"
        element={<h1>Recipe editor destination</h1>}
      />
    </Routes>,
    { route: '/catalog/recipes/rp-1' },
  )
}

describe('RecipeDetailPage verification', () => {
  it('opens the recipe editor from Edit Recipe', async () => {
    const user = userEvent.setup()
    mockApi()
    renderDetail()
    await user.click(await screen.findByRole('button', { name: 'Edit Recipe' }))
    expect(
      await screen.findByText('Recipe editor destination'),
    ).toBeInTheDocument()
  })
  it('opens the same editor from an unlinked ingredient Link action', async () => {
    const user = userEvent.setup()
    mockApi()
    renderDetail()
    expect(await screen.findByText('Tomato')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Link Tomato' }))
    expect(
      await screen.findByText('Recipe editor destination'),
    ).toBeInTheDocument()
  })
  it('holds the tooltip for two seconds, then keeps it mounted for its 600ms exit', async () => {
    vi.useFakeTimers()
    try {
      mockApi()
      renderDetail()
      await act(async () => {
        await vi.advanceTimersByTimeAsync(0)
      })
      expect(screen.getByText('Danger: Incomplete cost')).toBeInTheDocument()
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1999)
      })
      expect(screen.getByText('Danger: Incomplete cost')).toBeInTheDocument()
      expect(screen.getByRole('note')).toHaveAttribute('data-exiting', 'false')
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1)
      })
      expect(screen.getByRole('note')).toHaveAttribute('data-exiting', 'true')
      await act(async () => {
        await vi.advanceTimersByTimeAsync(599)
      })
      expect(screen.getByText('Danger: Incomplete cost')).toBeInTheDocument()
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1)
      })
      expect(screen.queryByText('Danger: Incomplete cost')).toBeNull()
      expect(screen.getByText(/cost is incomplete/)).toBeInTheDocument()
      expect(
        screen.getByRole('button', { name: 'Verify Recipe' }),
      ).not.toHaveAttribute(
        'aria-describedby',
        expect.stringContaining('recipe-cost-warning'),
      )
    } finally {
      vi.useRealTimers()
    }
  })

  it('displays the server link state for a supermarket price', async () => {
    const recipe = makeRecipe('unverified')
    requireTestValue(recipe.costing.ingredients[0]).inventoryItemId = null
    requireTestValue(recipe.costing.ingredients[0]).generalPriceId = 'price-1'
    api.apiFetch.mockResolvedValue({ recipe })
    renderDetail()
    expect(
      await screen.findByLabelText('Linked to inventory'),
    ).toBeInTheDocument()
    expect(screen.queryByLabelText('Not linked to inventory')).toBeNull()
    expect(screen.queryByText('Unlinked')).toBeNull()
  })

  it('offers the verify action on an unverified recipe', async () => {
    mockApi()
    renderDetail()

    expect(
      await screen.findByRole('button', { name: 'Verify Recipe' }),
    ).toBeInTheDocument()
    expect(
      screen.getByText(/Verify it to publish the recipe for orders/i),
    ).toBeInTheDocument()
  })

  it('hides the verify action once the recipe is verified', async () => {
    const current = mockApi()
    current.status = 'verified'
    renderDetail()

    await screen.findByText('Verified')
    expect(screen.queryByRole('button', { name: 'Verify Recipe' })).toBeNull()
  })

  it('hides the verify action from members, who would only get a 403', async () => {
    state.role = 'member'
    mockApi()
    renderDetail()

    await screen.findByText('Unverified')
    expect(screen.queryByRole('button', { name: 'Verify Recipe' })).toBeNull()
  })

  it('calls the verify endpoint and flips the sheet to verified', async () => {
    const user = userEvent.setup()
    mockApi()
    renderDetail()

    await user.click(
      await screen.findByRole('button', { name: 'Verify Recipe' }),
    )

    await waitFor(() => {
      expect(api.apiFetch).toHaveBeenCalledWith(
        '/recipes/rp-1/verify',
        expect.objectContaining({
          method: 'POST',
          shopId: 'shop-1',
          body: {},
        }),
      )
    })
    expect(await screen.findByText('Verified')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Verify Recipe' })).toBeNull()
  })

  it.each([
    { reference: 'c723aaa6-6ce3-4251-8601-050bb5dd5c17', copyable: true },
    { reference: 'private-value', copyable: false },
  ])(
    'keeps the verify action available after a rejection (copyable: $copyable)',
    async ({ reference, copyable }) => {
      const user = userEvent.setup()
      const copy = vi.spyOn(navigator.clipboard, 'writeText')
      api.apiFetch.mockImplementation(
        asyncMock((path: string) => {
          if (path.startsWith('/recipes/') && path.endsWith('/verify')) {
            throw new ApiError(
              'Recipe is already verified',
              409,
              'INVALID_STATUS',
              undefined,
              reference,
            )
          }
          return { recipe: makeRecipe('unverified') }
        }),
      )
      renderDetail()

      await user.click(
        await screen.findByRole('button', { name: 'Verify Recipe' }),
      )

      expect(
        await screen.findByText('Recipe is already verified'),
      ).toBeInTheDocument()
      expect(
        screen.getByRole('button', { name: 'Verify Recipe' }),
      ).toBeEnabled()
      const diagnostic = screen.queryByRole('button', {
        name: 'Copy diagnostic ID',
      })
      if (copyable) {
        await user.click(requireTestValue(diagnostic))
        expect(copy).toHaveBeenCalledExactlyOnceWith(reference)
        expect(screen.getByText('Copied')).toBeInTheDocument()
      } else {
        expect(diagnostic).toBeNull()
        expect(screen.queryByText(reference)).toBeNull()
      }
    },
  )
})

it('shows original scans in one carousel on the recipe detail sheet', async () => {
  const user = userEvent.setup()
  const source = {
    sourceId: 'scan-1',
    storagePath: 'shop-1/scan-1.jpg',
    contentType: 'image/jpeg',
    originalFilename: 'scan-1.jpg',
  }
  api.apiFetch.mockResolvedValue({
    recipe: buildRecipe({
      sources: [
        source,
        {
          ...source,
          sourceId: 'scan-2',
          storagePath: 'shop-1/scan-2.jpg',
          originalFilename: 'scan-2.jpg',
        },
      ],
    }),
  })
  renderDetail()

  await user.click(await screen.findByRole('button', { name: 'Next preview' }))

  expect(
    screen.getByRole('button', { name: 'Expand preview of scan-2.jpg' }),
  ).toBeVisible()
  expect(screen.getByText('2 of 2')).toBeVisible()
})

describe('RecipeDetailPage archive', () => {
  it('offers the archive action to owners on a verified recipe', async () => {
    const current = mockApi()
    current.status = 'verified'
    renderDetail()
    expect(
      await screen.findByRole('button', { name: 'Archive Recipe' }),
    ).toBeEnabled()
  })

  it('hides the archive action from members, who would only get a 403', async () => {
    state.role = 'member'
    mockApi()
    renderDetail()

    await screen.findByText('Tomato Soup')
    expect(screen.queryByRole('button', { name: 'Archive Recipe' })).toBeNull()
  })

  it('opens archived details without offering another archive action', async () => {
    api.apiFetch.mockResolvedValue({
      recipe: { ...makeRecipe('verified'), isActive: false },
    })
    renderDetail()
    expect(await screen.findByText('Archived')).toBeInTheDocument()
    expect(screen.getByText('Tomato Soup')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Archive Recipe' })).toBeNull()
  })

  it('keeps the recipe open when archive is cancelled', async () => {
    const user = userEvent.setup()
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    const current = mockApi()
    current.status = 'verified'
    renderDetail()
    await user.click(
      await screen.findByRole('button', { name: 'Archive Recipe' }),
    )
    expect(confirm).toHaveBeenCalledWith(
      expect.stringMatching(
        /ingredients, scans, and order history will be kept/,
      ),
    )
    expect(api.apiFetch).not.toHaveBeenCalledWith(
      '/recipes/rp-1/archive',
      expect.anything(),
    )
    expect(screen.getByText('Tomato Soup')).toBeInTheDocument()
    confirm.mockRestore()
  })

  it('posts to the recipe archive route after confirmation', async () => {
    const user = userEvent.setup()
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
    const current = mockApi()
    current.status = 'verified'
    renderDetail()

    await user.click(
      await screen.findByRole('button', { name: 'Archive Recipe' }),
    )

    await waitFor(() => {
      expect(api.apiFetch).toHaveBeenCalledWith(
        '/recipes/rp-1/archive',
        expect.objectContaining({ method: 'POST', shopId: 'shop-1' }),
      )
    })
    expect(
      await screen.findByRole('heading', { name: 'Catalog destination' }),
    ).toBeInTheDocument()
    confirm.mockRestore()
  })

  it('explains a failed archive inline without navigating away', async () => {
    const user = userEvent.setup()
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    api.apiFetch.mockImplementation(
      asyncMock((path: string) => {
        if (path === '/recipes/rp-1/archive') {
          throw new Error('Could not archive the recipe.')
        }
        return { recipe: makeRecipe('verified') }
      }),
    )
    renderDetail()

    await user.click(
      await screen.findByRole('button', { name: 'Archive Recipe' }),
    )

    expect(
      await screen.findByText('Could not archive the recipe.'),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Archive Recipe' })).toBeEnabled()
  })
})

it('shows incomplete costs instead of formatting unresolved totals as zero', async () => {
  const recipe = makeRecipe('verified')
  Object.assign(recipe.costing, {
    costComplete: false,
    unitCost: null,
    batchCost: null,
    retailPrice: null,
    linkedCount: 0,
    totalCount: 1,
  })
  Object.assign(requireTestValue(recipe.costing.ingredients[0]), {
    linked: false,
    lineCost: null,
    averageUnitCost: null,
  })
  api.apiFetch.mockResolvedValue({ recipe })
  renderDetail()
  expect(await screen.findByText(/Unit cost Incomplete/)).toBeInTheDocument()
  expect(screen.getByText(/cost is incomplete/)).toBeInTheDocument()
  expect(screen.getByText(/Ingredients .*\(partial\)/)).toBeInTheDocument()
})

describe.each(['verified', 'unverified'] as const)(
  'Recipe detail %s design',
  (status) => {
    it.each([false, true])(
      'shows the correct actions and link state (unlinked: %s)',
      async (hasUnlinked) => {
        const recipe = makeRecipe(status)
        recipe.costing.ingredients = [
          {
            ...requireTestValue(recipe.costing.ingredients[0]),
            rawMaterialName: 'Flour',
            inventoryItemId: 'inv-1',
            linked: true,
          },
          {
            ...requireTestValue(recipe.costing.ingredients[0]),
            rawMaterialName: 'Honey',
            inventoryItemId: hasUnlinked ? null : 'inv-2',
            linked: !hasUnlinked,
          },
        ]
        recipe.costing.costComplete = !hasUnlinked
        recipe.costing.linkedCount = hasUnlinked ? 1 : 2
        recipe.costing.totalCount = 2
        recipe.costing.unresolvedCount = hasUnlinked ? 1 : 0
        api.apiFetch.mockResolvedValue({ recipe })
        renderDetail()
        expect(
          await screen.findByText(
            status === 'verified' ? 'Verified' : 'Unverified',
          ),
        ).toBeInTheDocument()
        expect(
          screen.getByRole('button', { name: 'Edit Recipe' }),
        ).toBeEnabled()
        expect(
          screen.getByRole('button', {
            name: status === 'verified' ? 'Archive Recipe' : 'Verify Recipe',
          }),
        ).toBeEnabled()
        expect(
          screen.queryByRole('button', {
            name: status === 'verified' ? 'Verify Recipe' : 'Archive Recipe',
          }),
        ).toBeNull()
        if (hasUnlinked) {
          expect(
            screen.getByText('1 of 2 not linked · cost is incomplete'),
          ).toBeInTheDocument()
          expect(
            screen.getByText('Not Extracted · cost missing'),
          ).toBeInTheDocument()
          expect(
            screen.getByRole('button', { name: 'Link Honey' }),
          ).toBeEnabled()
          expect(screen.getByTestId('unlinked-dot')).toHaveClass(
            'bg-brand-primary-active',
          )
          expect(screen.getByText(/Unit cost/)).toHaveTextContent('(partial)')
        } else {
          expect(screen.queryByText(/cost is incomplete/)).toBeNull()
          expect(screen.queryByRole('button', { name: /^Link / })).toBeNull()
        }
        expect(screen.queryByText('Danger: Incomplete cost') !== null).toBe(
          status === 'unverified' && hasUnlinked,
        )
      },
    )
  },
)

describe('RecipeDetailPage when VITE_ENABLE_INVENTORY is false', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('hides the stock status badge and removes inventory wording from ingredient labels', async () => {
    vi.stubEnv('VITE_ENABLE_INVENTORY', 'false')
    const recipe = buildRecipe()
    recipe.costing.inStock = true
    recipe.costing.ingredients = [
      { ...requireTestValue(recipe.costing.ingredients[0]), linked: true },
      {
        ...requireTestValue(recipe.costing.ingredients[0]),
        extractedName: 'Honey',
        rawMaterialName: 'Honey',
        inventoryItemId: null,
        linked: false,
        lineCost: null,
      },
    ]
    api.apiFetch.mockResolvedValue({ recipe })

    renderWithRouter(
      <Routes>
        <Route path="/recipes/:id" element={<RecipeDetailPage />} />
      </Routes>,
      { route: `/recipes/${recipe.id}` },
    )

    await screen.findByText('Batch yield check')
    expect(screen.queryByText('In stock')).toBeNull()
    expect(screen.queryByText('Short')).toBeNull()
    expect(screen.getByLabelText('Ingredient linked')).toBeInTheDocument()
    expect(screen.getByLabelText('Ingredient not linked')).toBeInTheDocument()
    expect(screen.queryByLabelText(/inventory/i)).toBeNull()
    expect(screen.getByRole('button', { name: 'Link Honey' })).toBeEnabled()
  })
})

describe('RecipeDetailPage product photo carousel', () => {
  beforeEach(() => {
    HTMLDialogElement.prototype.showModal = function () {
      this.open = true
    }
    HTMLDialogElement.prototype.close = function () {
      this.open = false
    }
  })

  it('opens on the selected preview photo, supports keyboard and fullscreen navigation, restores focus, and keeps original scans accessible', async () => {
    const user = userEvent.setup()
    const photos = [
      {
        id: 'photo-1',
        contentType: 'image/webp',
        width: 1200,
        height: 900,
        byteSize: 20_000,
        position: 0,
        createdAt: '2026-01-01T00:00:00.000Z',
      },
      {
        id: 'photo-2',
        contentType: 'image/webp',
        width: 1200,
        height: 900,
        byteSize: 20_000,
        position: 1,
        createdAt: '2026-01-01T00:00:01.000Z',
      },
      {
        id: 'photo-3',
        contentType: 'image/webp',
        width: 1200,
        height: 900,
        byteSize: 20_000,
        position: 2,
        createdAt: '2026-01-01T00:00:02.000Z',
      },
    ]
    const recipe = buildRecipe({
      id: 'rp-1',
      name: 'Brioche',
      status: 'verified',
      photos,
      previewPhotoId: 'photo-2',
      sources: [
        {
          sourceId: 'src-1',
          storagePath: 'shop-1/recipes/scan.jpg',
          contentType: 'image/jpeg',
          originalFilename: 'recipe-scan.jpg',
          byteSize: 1024,
        },
      ],
    })

    api.apiFetch.mockImplementation(
      asyncMock((path: string) => {
        if (path.endsWith('/download-url')) {
          const photoId = requireTestValue(path.split('/').at(-2))
          return {
            url: `https://r2.test/gallery/${photoId}.webp`,
            expiresIn: 3600,
          }
        }
        return { recipe }
      }),
    )

    state.role = 'member'
    renderDetail()

    expect(await screen.findByText('2 of 3')).toBeInTheDocument()
    expect(screen.getByText('Original scans')).toBeInTheDocument()

    const opener = screen.getByRole('button', {
      name: 'View Brioche photo 2 full screen',
    })
    await user.click(opener)
    const dialog = await screen.findByRole('dialog', {
      name: 'Fullscreen product photos',
    })
    expect(dialog).toBeInTheDocument()
    expect(
      within(dialog).getByRole('heading', { name: 'Brioche' }),
    ).toBeInTheDocument()
    expect(
      within(dialog).getByRole('button', { name: 'Done' }),
    ).toBeInTheDocument()

    const nextButtons = screen.getAllByRole('button', { name: 'Next photo' })
    await user.click(requireTestValue(nextButtons.at(-1)))
    expect(screen.getAllByText('3 of 3').length).toBeGreaterThan(0)

    await user.click(within(dialog).getByRole('button', { name: 'Done' }))
    await waitFor(() => {
      expect(
        screen.queryByRole('dialog', { name: 'Fullscreen product photos' }),
      ).toBeNull()
    })
    expect(screen.getByText('3 of 3')).toBeInTheDocument()
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'View Brioche photo 3 full screen' }),
    )
  })

  it('shows the unavailable state when a product photo download fails', async () => {
    const recipe = buildRecipe({
      id: 'rp-1',
      name: 'Honey Cake',
      status: 'verified',
      previewPhotoId: 'photo-broken',
      photos: [
        {
          id: 'photo-broken',
          contentType: 'image/webp',
          width: 1200,
          height: 900,
          byteSize: 15_000,
          position: 0,
          createdAt: '2026-01-01T00:00:00.000Z',
        },
      ],
    })
    api.apiFetch.mockImplementation(
      asyncMock((path: string) => {
        if (path.endsWith('/download-url')) {
          throw new Error('Network error')
        }
        return { recipe }
      }),
    )

    renderDetail()
    expect(await screen.findByText('Loading photo…')).toBeInTheDocument()
    expect(
      await screen.findByText('Photo unavailable', {}, { timeout: 3000 }),
    ).toBeInTheDocument()
    expect(screen.getByText('Try again in a moment.')).toBeInTheDocument()
  })

  it('hides prev/next navigation when a recipe has a single product photo', async () => {
    const recipe = buildRecipe({
      id: 'rp-1',
      name: 'Tart',
      status: 'verified',
      previewPhotoId: 'photo-only',
      photos: [
        {
          id: 'photo-only',
          contentType: 'image/webp',
          width: 1200,
          height: 900,
          byteSize: 15_000,
          position: 0,
          createdAt: '2026-01-01T00:00:00.000Z',
        },
      ],
    })
    api.apiFetch.mockImplementation(
      asyncMock((path: string) => {
        if (path.endsWith('/download-url')) {
          return {
            url: 'https://r2.test/gallery/photo-only.webp',
            expiresIn: 3600,
          }
        }
        return { recipe }
      }),
    )

    renderDetail()
    expect(
      await screen.findByRole('button', {
        name: 'View Tart photo 1 full screen',
      }),
    ).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Next photo' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Previous photo' })).toBeNull()
  })
})

vi.mock('@/features/sync/documentsApi', async () => ({
  documentFetch: (await import('@/lib/api')).apiFetch,
}))
