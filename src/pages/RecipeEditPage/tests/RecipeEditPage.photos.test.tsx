import type * as recipePhotosSyncModule from '@/features/sync/recipePhotosSync'
import { requireTestValue } from '../../../test/requireTestValue'
import 'fake-indexeddb/auto'
import { Blob as NativeBlob, File as NativeFile } from 'node:buffer'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { recipesKeys } from '@/features/recipes/keys'
import type { Recipe, RecipePhoto } from '@/features/recipes/types'
import { cacheUploadPolicy } from '@/features/shops/uploadPolicy'
import * as syncStore from '@/features/sync/store'
import {
  documentKey,
  type LocalDocument,
  scopeFor,
} from '@/features/sync/types'
import { authState, resetAuth } from '@/test/auth'
import { buildRecipe } from '@/test/factories/recipes.factory'
import { apiPath } from '@/test/mocks/handlers/context'
import { server } from '@/test/mocks/server'
import { createTestQueryClient, renderWithRouter } from '@/test/render'
import { RecipeEditPage } from '../RecipeEditPage'

vi.mock(
  '@/features/auth/auth',
  async () => (await import('@/test/auth')).authMock,
)
vi.mock('@/features/sync/recipePhotosSync', async (original) => ({
  ...(await original<typeof recipePhotosSyncModule>()),
  saveRecipeWithPhotos: vi.fn((_id, _input) =>
    Promise.resolve({
      recipe: buildRecipe(),
    }),
  ),
}))

import { saveRecipeWithPhotos } from '@/features/sync/recipePhotosSync'

function makePhoto(id: string, position: number): RecipePhoto {
  return {
    id,
    contentType: 'image/webp',
    width: 1200,
    height: 900,
    byteSize: 20_000,
    position,
    createdAt: `2026-01-01T00:00:0${position}.000Z`,
  }
}

function makeFile(name: string, type = 'image/jpeg', size = 2048): File {
  const bytes = new Uint8Array(size).fill(1)
  return new File([bytes], name, { type })
}

const originalCreateObjectURL = URL.createObjectURL.bind(URL)
const originalRevokeObjectURL = URL.revokeObjectURL.bind(URL)

beforeEach(async () => {
  vi.stubGlobal('File', NativeFile)
  vi.stubGlobal('Blob', NativeBlob)
  URL.createObjectURL = vi.fn(() => 'blob:mock-preview')
  URL.revokeObjectURL = vi.fn()
  vi.mocked(saveRecipeWithPhotos).mockClear()
  resetAuth()
  authState.permissions.push('recipes.edit', 'recipes.archive')

  const scope = scopeFor(
    requireTestValue(authState.userId),
    requireTestValue(authState.activeShopId),
  )
  await syncStore.transaction(
    ['documents', 'settings', 'writes', 'blobs'],
    (tx) => {
      tx.objectStore('documents').clear()
      tx.objectStore('settings').clear()
      tx.objectStore('writes').clear()
      tx.objectStore('blobs').clear()
    },
  )
  await cacheUploadPolicy([scope], {
    maxFiles: 5,
    maxFileBytes: 10 * 1024 * 1024,
  })

  server.use(
    http.post(
      apiPath('/recipes/:id/photos/:photoId/download-url'),
      ({ params }) =>
        HttpResponse.json({
          url: `https://r2.test/photo/${String(params.photoId)}.webp`,
          expiresIn: 3600,
        }),
    ),
  )
})

afterEach(() => {
  URL.createObjectURL = originalCreateObjectURL
  URL.revokeObjectURL = originalRevokeObjectURL
})

async function renderEditor(overrides: Partial<Recipe> = {}) {
  const recipe = buildRecipe({
    id: 'rp-1',
    photos: [],
    previewPhotoId: null,
    ...overrides,
  })
  const scope = scopeFor(
    requireTestValue(authState.userId),
    requireTestValue(authState.activeShopId),
  )
  await syncStore.transaction(['documents'], (tx) => {
    tx.objectStore('documents').put({
      key: documentKey(scope, 'recipe', recipe.id),
      scope: scope.key,
      kind: 'recipe',
      id: recipe.id,
      updatedAt: 100,
      data: { ...recipe },
      serverVersion: 100,
      serverData: { ...recipe },
      deleted: false,
      syncStatus: 'synced',
    } satisfies LocalDocument)
  })

  const queryClient = createTestQueryClient()
  queryClient.setQueryData(
    recipesKeys.recipe(authState.activeShopId, recipe.id),
    { recipe },
  )
  return renderWithRouter(
    <Routes>
      <Route path="/catalog/recipes/:id/edit" element={<RecipeEditPage />} />
      <Route
        path="/catalog/recipes/:id"
        element={<div>Recipe destination</div>}
      />
    </Routes>,
    { route: `/catalog/recipes/${recipe.id}/edit`, queryClient },
  )
}

describe('Edit Recipe product photo manager', () => {
  it('replaces Photo URL with the device picker, supports multi-select up to 5, preview choice, and rejects a 6th', async () => {
    const user = userEvent.setup()
    const savedThree = [
      makePhoto('p-1', 0),
      makePhoto('p-2', 1),
      makePhoto('p-3', 2),
    ]
    await renderEditor({ photos: savedThree, previewPhotoId: 'p-1' })

    expect(
      await screen.findByText('3 of 5 photos · 2 slots left'),
    ).toBeInTheDocument()
    expect(screen.queryByLabelText('Photo URL')).toBeNull()

    const fileInput =
      screen.getByLabelText<HTMLInputElement>('Add product photos')

    fireEvent.change(fileInput, {
      target: {
        files: [makeFile('a.jpg'), makeFile('b.jpg'), makeFile('c.jpg')],
      },
    })
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /only 2 slots left/i,
    )
    expect(screen.getByText('3 of 5 photos · 2 slots left')).toBeInTheDocument()

    fireEvent.change(fileInput, {
      target: {
        files: [makeFile('dish-4.jpg'), makeFile('dish-5.png', 'image/png')],
      },
    })
    expect(
      await screen.findByText('5 of 5 photos · Gallery full'),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add photos' })).toBeDisabled()

    await user.click(
      screen.getByRole('button', { name: 'Set Photo 5 as card preview' }),
    )
    expect(
      screen.getByRole('button', { name: 'Photo 5 is card preview' }),
    ).toHaveAttribute('aria-pressed', 'true')

    await user.click(screen.getByRole('button', { name: 'Save changes' }))
    await waitFor(() => {
      expect(saveRecipeWithPhotos).toHaveBeenCalledTimes(1)
    })
    const [, saveInput] = requireTestValue(
      vi.mocked(saveRecipeWithPhotos).mock.calls[0],
    )
    expect(saveInput.gallery?.addPhotos).toHaveLength(2)
    expect(saveInput.gallery?.addPhotos.map((p) => p.filename)).toEqual([
      'dish-4.jpg',
      'dish-5.png',
    ])
    expect(saveInput.gallery?.previewPhotoId).toBe(
      requireTestValue(saveInput.gallery?.addPhotos[1]).id,
    )
  })

  it('allows remove-and-replace at capacity and falls back to the earliest remaining preview when removing the preview', async () => {
    const user = userEvent.setup()
    const savedFive = [
      makePhoto('p-1', 0),
      makePhoto('p-2', 1),
      makePhoto('p-3', 2),
      makePhoto('p-4', 3),
      makePhoto('p-5', 4),
    ]
    await renderEditor({ photos: savedFive, previewPhotoId: 'p-2' })

    expect(
      await screen.findByText('5 of 5 photos · Gallery full'),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Photo 2 is card preview' }),
    ).toHaveAttribute('aria-pressed', 'true')

    await user.click(screen.getByRole('button', { name: 'Remove Photo 2' }))
    expect(screen.getByText('4 of 5 photos · 1 slot left')).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Photo 1 is card preview' }),
    ).toHaveAttribute('aria-pressed', 'true')

    const fileInput =
      screen.getByLabelText<HTMLInputElement>('Add product photos')
    fireEvent.change(fileInput, {
      target: { files: [makeFile('replacement.webp', 'image/webp')] },
    })
    expect(
      await screen.findByText('5 of 5 photos · Gallery full'),
    ).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Save changes' }))
    await waitFor(() => {
      expect(saveRecipeWithPhotos).toHaveBeenCalledTimes(1)
    })
    const [, saveInput] = requireTestValue(
      vi.mocked(saveRecipeWithPhotos).mock.calls[0],
    )
    expect(saveInput.gallery?.removePhotoIds).toEqual(['p-2'])
    expect(saveInput.gallery?.addPhotos.map((p) => p.filename)).toEqual([
      'replacement.webp',
    ])
  })

  it('discards unsaved photo edits on Cancel without saving', async () => {
    const user = userEvent.setup()
    await renderEditor({ photos: [makePhoto('p-1', 0)], previewPhotoId: 'p-1' })

    expect(
      await screen.findByText('1 of 5 photos · 4 slots left'),
    ).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Remove Photo 1' }))
    expect(screen.getByText('0 of 5 photos')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(await screen.findByText('Recipe destination')).toBeInTheDocument()
    expect(saveRecipeWithPhotos).not.toHaveBeenCalled()
  })
})
