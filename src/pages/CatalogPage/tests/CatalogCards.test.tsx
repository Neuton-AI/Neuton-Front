import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { HttpResponse, http } from 'msw'
import { useLocation } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { resetAuth } from '@/test/auth'
import { buildReceiptDetail } from '@/test/factories/receipts.factory'
import { buildRecipe } from '@/test/factories/recipes.factory'
import { apiPath } from '@/test/mocks/handlers/context'
import { server } from '@/test/mocks/server'
import { renderWithRouter } from '@/test/render'
import { requireTestValue } from '../../../test/requireTestValue'
import { ReceiptRow } from '../components/ReceiptRow/ReceiptRow'
import { RecipeCard } from '../components/RecipeCard/RecipeCard'

vi.mock(
  '@/features/auth/auth',
  async () => (await import('@/test/auth')).authMock,
)

beforeEach(() => {
  resetAuth()
})

function Location() {
  return <output data-testid="location">{useLocation().pathname}</output>
}
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it.each(['עוגת שוקולד עם קרם וניל', 'Chocolate cake', '123 עוגת שוקולד'])(
  'lets each catalog heading detect its own text direction (%s)',
  (name) => {
    const recipe = {
      ...buildRecipe({ name }),
      total: 1,
      linked: 1,
      incomplete: false,
    }
    renderWithRouter(
      <>
        <RecipeCard
          recipe={recipe}
          currency="USD"
          state={{ recipeReturnTo: '/catalog' }}
        />
        <ReceiptRow
          receipt={buildReceiptDetail({ merchantName: name })}
          currency="USD"
        />
      </>,
    )
    for (const heading of screen.getAllByRole('heading', { name })) {
      expect(heading).toHaveAttribute('dir', 'auto')
      expect(heading).toHaveAttribute('title', name)
    }
  },
)

it.each([null, 0])(
  'distinguishes an unavailable recipe cost from zero (%s)',
  (batchCost) => {
    const base = buildRecipe()
    const recipe = {
      ...base,
      costing: { ...base.costing, batchCost },
      total: 1,
      linked: 1,
      incomplete: false,
    }
    renderWithRouter(
      <RecipeCard
        recipe={recipe}
        currency="USD"
        state={{ recipeReturnTo: '/catalog' }}
      />,
    )
    if (batchCost === null) {
      expect(screen.getByText('No price yet')).toBeInTheDocument()
      expect(screen.queryByText('$0.00')).toBeNull()
    } else {
      expect(screen.getByText('$0.00')).toBeInTheDocument()
    }
  },
)

it.each(['recipe', 'receipt'] as const)(
  'expands a %s status independently of detail navigation',
  (kind) => {
    vi.useFakeTimers()
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => ({ matches: true })),
    )
    const recipe = { ...buildRecipe(), total: 1, linked: 1, incomplete: false }
    const card =
      kind === 'recipe' ? (
        <RecipeCard
          recipe={recipe}
          currency="USD"
          state={{ recipeReturnTo: '/catalog' }}
        />
      ) : (
        <ReceiptRow receipt={buildReceiptDetail()} currency="USD" />
      )
    renderWithRouter(
      <>
        {card}
        <Location />
      </>,
      { route: '/catalog' },
    )
    const button = screen.getByRole('button', { name: /Unverified/ })
    expect(button.closest('a')).toBeNull()
    fireEvent.click(button)
    expect(button).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByTestId('location')).toHaveTextContent('/catalog')
    act(() => {
      vi.advanceTimersByTime(1000)
    })
    expect(button).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(screen.getByRole('link'))
    expect(screen.getByTestId('location')).toHaveTextContent(
      `/catalog/${kind}s/`,
    )
  },
)

it.each([0, 1, 3])(
  "shows the receipt summary's actual count of %s",
  (count) => {
    renderWithRouter(
      <ReceiptRow
        receipt={{ ...buildReceiptDetail(), itemCount: count }}
        currency="USD"
      />,
    )
    expect(screen.getByText(`Items: ${count}`)).toBeInTheDocument()
  },
)

it('shows an unavailable count when the summary has no item count', () => {
  renderWithRouter(<ReceiptRow receipt={buildReceiptDetail()} currency="USD" />)
  expect(screen.getByText('Items: —')).toBeInTheDocument()
})

it('does not treat an unprocessed local scan as a receipt with zero items', () => {
  renderWithRouter(
    <ReceiptRow
      receipt={{ ...buildReceiptDetail(), localUpload: true, itemCount: 0 }}
      currency="USD"
    />,
  )
  expect(screen.getByRole('button', { name: /Uploading/ })).toBeInTheDocument()
  expect(screen.getByText('Items: —')).toBeInTheDocument()
})

it('uses the recipe image and restores the placeholder when it fails', () => {
  const recipe = {
    ...buildRecipe({ imageUrl: '/broken.png' }),
    total: 1,
    linked: 1,
    incomplete: false,
  }
  renderWithRouter(
    <RecipeCard
      recipe={recipe}
      currency="USD"
      state={{ recipeReturnTo: '/catalog' }}
    />,
  )
  const image = document.querySelector('img')
  expect(image).toHaveAttribute('src', '/broken.png')
  fireEvent.error(requireTestValue(image))
  expect(document.querySelector('img')).toBeNull()
})

it('keeps an unavailable partial cost from being displayed as zero', () => {
  const base = buildRecipe({ status: 'unverified', orderPricing: null })
  const recipe = {
    ...base,
    costing: {
      ...base.costing,
      costComplete: false,
      unitCost: null,
      batchCost: null,
    },
    total: 4,
    linked: 2,
    incomplete: true,
  }
  renderWithRouter(
    <RecipeCard
      recipe={recipe}
      currency="USD"
      state={{ recipeReturnTo: '/catalog' }}
    />,
  )
  expect(screen.getByRole('button', { name: /Unverified/ })).toBeInTheDocument()
  expect(screen.getByText('incomplete')).toBeInTheDocument()
  expect(screen.queryByText(/ingredients linked/)).toBeNull()
  expect(screen.queryByText('No price yet')).toBeNull()
  expect(screen.queryByText('$0.00')).toBeNull()
})

it('resolves the chosen gallery preview photo or earliest fallback on the catalog card', async () => {
  server.use(
    http.post(
      apiPath('/recipes/:id/photos/:photoId/download-url'),
      ({ params }) =>
        HttpResponse.json({
          url: `https://r2.test/cards/${String(params.photoId)}.webp`,
          expiresIn: 3600,
        }),
    ),
  )
  const recipe = {
    ...buildRecipe({
      id: 'rp-card',
      imageUrl: null,
      previewPhotoId: 'photo-2',
      photos: [
        {
          id: 'photo-1',
          contentType: 'image/webp',
          width: 800,
          height: 600,
          byteSize: 12_000,
          position: 0,
          createdAt: '2026-01-01T00:00:00.000Z',
        },
        {
          id: 'photo-2',
          contentType: 'image/webp',
          width: 800,
          height: 600,
          byteSize: 12_000,
          position: 1,
          createdAt: '2026-01-01T00:00:01.000Z',
        },
      ],
    }),
    total: 1,
    linked: 1,
    incomplete: false,
  }
  renderWithRouter(
    <RecipeCard
      recipe={recipe}
      currency="USD"
      state={{ recipeReturnTo: '/catalog' }}
    />,
  )
  await waitFor(() => {
    expect(document.querySelector('img')).toHaveAttribute(
      'src',
      'https://r2.test/cards/photo-2.webp',
    )
  })
})
