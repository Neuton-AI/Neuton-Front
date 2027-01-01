import { fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { type ComponentProps, useRef } from 'react'
import { beforeEach, expect, it, vi } from 'vitest'
import { resetAuth } from '@/test/auth'
import { buildRecipe } from '@/test/factories/recipes.factory'
import { apiPath } from '@/test/mocks/handlers/context'
import { server } from '@/test/mocks/server'
import { renderWithRouter } from '@/test/render'
import { requireTestValue } from '../../../../test/requireTestValue'
import { RecipePicker } from './RecipePicker'

vi.mock(
  '@/features/auth/auth',
  async () => (await import('@/test/auth')).authMock,
)
beforeEach(resetAuth)

const cake = buildRecipe({ name: 'Honey Cake', imageUrl: '/cake.webp' })
const defaults = {
  recipes: [cake],
  loading: false,
  error: false,
  disabled: false,
  onAdd: vi.fn(),
}

function PickerWithItems(
  props: Omit<
    ComponentProps<typeof RecipePicker>,
    'scrollArea' | 'itemsSection'
  >,
) {
  const scrollArea = useRef<HTMLDivElement>(null)
  const itemsSection = useRef<HTMLElement>(null)
  return (
    <>
      <div ref={scrollArea}>
        <section ref={itemsSection}>Items</section>
      </div>
      <RecipePicker
        {...props}
        scrollArea={scrollArea}
        itemsSection={itemsSection}
      />
    </>
  )
}

it('dismisses on Escape and outside clicks, and leaves keyboard tab order intact', async () => {
  const user = userEvent.setup()
  const onAdd = vi.fn()
  renderWithRouter(
    <>
      <p>Outside</p>
      <PickerWithItems {...defaults} onAdd={onAdd} />
      <button type="button">Next</button>
    </>,
  )
  const trigger = screen.getByRole('button', { name: 'Add item' })
  await user.click(trigger)
  await user.keyboard('{Escape}')
  expect(trigger).toHaveFocus()
  expect(trigger).toHaveAttribute('aria-expanded', 'false')
  await user.click(trigger)
  await user.click(screen.getByText('Outside'))
  expect(trigger).toHaveFocus()
  await user.click(trigger)
  await user.tab()
  expect(screen.getByRole('button', { name: 'Next' })).toHaveFocus()
  expect(screen.queryByRole('listbox')).toBeNull()
  expect(onAdd).not.toHaveBeenCalled()
})

it('shows loading, error, empty and no-match states and reuses the preview fallback', async () => {
  const user = userEvent.setup()
  const { rerender } = renderWithRouter(
    <PickerWithItems {...defaults} loading recipes={[]} />,
  )
  await user.click(screen.getByRole('button', { name: 'Add item' }))
  expect(screen.getByText('Loading shop recipes…')).toBeInTheDocument()
  rerender(<PickerWithItems {...defaults} error recipes={[]} />)
  expect(screen.getByText('Could not load shop recipes.')).toBeInTheDocument()
  rerender(<PickerWithItems {...defaults} recipes={[]} />)
  expect(
    screen.getByText('No active, verified recipes yet.'),
  ).toBeInTheDocument()
  rerender(<PickerWithItems {...defaults} />)
  const option = screen.getByRole('option', { name: 'Honey Cake' })
  const image = requireTestValue(option.querySelector('img'))
  expect(image).toHaveAttribute('src', '/cake.webp')
  fireEvent.error(image)
  expect(option.querySelector('img')).toBeNull()
  expect(option.querySelector('svg')).toBeInTheDocument()
  await user.type(screen.getByRole('combobox'), 'pie')
  expect(screen.getByText('No matching recipes.')).toBeInTheDocument()
  expect(screen.getByText('0 recipes')).toBeInTheDocument()
})

it('restores focus to Add item without scrolling after a selection', async () => {
  const user = userEvent.setup()
  const onAdd = vi.fn()
  const reveal = vi.fn()
  renderWithRouter(<PickerWithItems {...defaults} onAdd={onAdd} />)
  const trigger = screen.getByRole('button', { name: 'Add item' })
  Object.defineProperty(trigger, 'scrollIntoView', { value: reveal })
  await user.click(trigger)
  await user.click(screen.getByRole('option', { name: 'Honey Cake' }))
  expect(onAdd).toHaveBeenCalledWith(cake)
  expect(screen.queryByRole('listbox')).toBeNull()
  expect(reveal).not.toHaveBeenCalled()
  expect(trigger).toHaveFocus()
})

it('keeps the exiting panel mounted at its last position until the 120ms exit finishes', async () => {
  const user = userEvent.setup()
  const { container } = renderWithRouter(<PickerWithItems {...defaults} />)
  const section = requireTestValue(container.querySelector('section'))
  const area = requireTestValue(section.parentElement)
  const rect = (
    left: number,
    top: number,
    width: number,
    height: number,
  ): DOMRect => ({
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
    x: left,
    y: top,
    toJSON: () => ({}),
  })
  vi.spyOn(section, 'getBoundingClientRect').mockReturnValue(
    rect(12, 40, 320, 200),
  )
  vi.spyOn(area, 'getBoundingClientRect').mockReturnValue(rect(0, 0, 360, 640))
  const trigger = screen.getByRole('button', { name: 'Add item' })
  await user.click(trigger)
  const panel = requireTestValue(screen.getByRole('listbox').parentElement)
  expect(panel.style.left).toBe('12px')
  expect(panel.style.top).toBe('40px')
  expect(panel.style.width).toBe('320px')

  await user.keyboard('{Escape}')

  expect(trigger).toHaveAttribute('aria-expanded', 'false')
  expect(trigger).toHaveFocus()
  expect(screen.queryByRole('listbox')).toBeNull()
  expect(panel).toHaveAttribute('data-exiting', 'true')
  expect(panel).toHaveAttribute('aria-hidden', 'true')
  expect(panel.style.left).toBe('12px')
  expect(panel.style.top).toBe('40px')
  expect(panel.style.width).toBe('320px')
  vi.spyOn(section, 'getBoundingClientRect').mockReturnValue(
    rect(99, 140, 180, 200),
  )
  fireEvent(window, new Event('resize'))
  expect(panel.style.left).toBe('12px')
  await waitFor(() => {
    expect(container.querySelector('[data-exiting="true"]')).toBeNull()
  })
})

it('finishes the picker exit early on transitionend and cancels an exit when reopened', async () => {
  const user = userEvent.setup()
  const { container } = renderWithRouter(<PickerWithItems {...defaults} />)
  const trigger = screen.getByRole('button', { name: 'Add item' })
  await user.click(trigger)
  const panel = requireTestValue(screen.getByRole('listbox').parentElement)
  await user.keyboard('{Escape}')
  expect(panel).toHaveAttribute('data-exiting', 'true')
  fireEvent.transitionEnd(panel)
  expect(container.querySelector('[data-exiting="true"]')).toBeNull()
  expect(screen.queryByRole('listbox')).toBeNull()

  await user.click(trigger)
  const reopened = requireTestValue(screen.getByRole('listbox').parentElement)
  await user.keyboard('{Escape}')
  expect(reopened).toHaveAttribute('data-exiting', 'true')
  await user.click(trigger)
  expect(screen.getByRole('listbox').parentElement).not.toHaveAttribute(
    'data-exiting',
  )
})

it('resolves committed recipe gallery thumbnails when imageUrl is null', async () => {
  const galleryRecipe = buildRecipe({
    id: 'rp-gallery',
    name: 'Gallery Tart',
    imageUrl: null,
    previewPhotoId: 'photo-1',
    photos: [
      {
        id: 'photo-1',
        contentType: 'image/webp',
        width: 800,
        height: 600,
        byteSize: 12000,
        position: 0,
        createdAt: '2026-11-20T00:00:00Z',
      },
    ],
  })
  server.use(
    http.post(apiPath('/recipes/rp-gallery/photos/photo-1/download-url'), () =>
      HttpResponse.json({
        url: 'https://cdn.example.test/tart.webp',
        expiresIn: 3600,
      }),
    ),
  )

  const user = userEvent.setup()
  renderWithRouter(<PickerWithItems {...defaults} recipes={[galleryRecipe]} />)
  await user.click(screen.getByRole('button', { name: 'Add item' }))
  const option = screen.getByRole('option', { name: 'Gallery Tart' })
  await waitFor(() => {
    const image = option.querySelector('img')
    expect(image).toHaveAttribute('src', 'https://cdn.example.test/tart.webp')
  })
})
