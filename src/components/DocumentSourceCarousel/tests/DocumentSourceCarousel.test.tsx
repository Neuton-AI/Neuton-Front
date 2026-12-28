import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Sheet } from '@/components/Sheet/Sheet'
import type { DocumentSource } from '@/features/uploads/types'
import { renderWithRouter } from '@/test/render'
import { requireTestValue } from '../../../test/requireTestValue'
import { DocumentSourceCarousel } from '../DocumentSourceCarousel'

const api = vi.hoisted(() => ({
  apiFetch:
    vi.fn<
      (path: string, options: { body: { path: string } }) => Promise<unknown>
    >(),
}))
vi.mock('@/lib/api', () => api)

const first: DocumentSource = {
  sourceId: 's1',
  storagePath: 'shop/first.pdf',
  contentType: 'application/pdf',
  originalFilename: 'first.pdf',
  preview: {
    storagePath: 'shop/first.webp',
    contentType: 'image/webp',
    width: 800,
    height: 1200,
  },
}
const second: DocumentSource = {
  sourceId: 's2',
  storagePath: 'shop/second.jpg',
  contentType: 'image/jpeg',
  originalFilename: 'second.jpg',
  preview: {
    ...requireTestValue(first.preview),
    storagePath: 'shop/second.webp',
  },
}

function renderCarousel(sources = [first, second]) {
  return renderWithRouter(
    <DocumentSourceCarousel userId="user" shopId="shop" sources={sources} />,
  )
}

beforeEach(() => {
  api.apiFetch.mockReset().mockImplementation((_path, options) =>
    Promise.resolve({
      url: `https://storage.test/${options.body.path}`,
      expiresIn: 3600,
    }),
  )
  vi.stubGlobal('fetch', vi.fn())
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true
    this.querySelector('button')?.focus()
  }
  HTMLDialogElement.prototype.close = function () {
    this.open = false
  }
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('opens fullscreen at the selected preview and returns to the last position', async () => {
  const user = userEvent.setup()
  renderCarousel()

  screen.getByRole('button', { name: 'Next preview' }).focus()
  await user.keyboard('{ArrowRight}')
  expect(screen.getByRole('img', { name: 'second.jpg' })).toHaveAttribute(
    'src',
    'https://storage.test/shop/second.webp',
  )
  const trigger = screen.getByRole('button', {
    name: 'Expand preview of second.jpg',
  })
  await user.click(trigger)

  const dialog = within(
    screen.getByRole('dialog', { name: 'Fullscreen document previews' }),
  )
  expect(dialog.getByText('2 of 2')).toBeVisible()
  dialog.getByRole('button', { name: 'Previous preview' }).focus()
  await user.keyboard('{ArrowLeft}')
  expect(await dialog.findByRole('img', { name: 'first.pdf' })).toBeVisible()
  await user.click(
    dialog.getByRole('button', { name: 'Close fullscreen previews' }),
  )

  expect(screen.queryByRole('dialog')).toBeNull()
  expect(
    screen.getByRole('button', { name: 'Expand preview of first.pdf' }),
  ).toHaveFocus()
  expect(
    api.apiFetch.mock.calls.map(([, options]) => options.body.path),
  ).toEqual(['shop/first.webp', 'shop/second.webp'])
})

it('advances on a swipe without opening fullscreen', async () => {
  const user = userEvent.setup()
  renderCarousel()
  const trigger = screen.getByRole('button', {
    name: 'Expand preview of first.pdf',
  })

  await user.pointer([
    {
      keys: '[TouchA>]',
      target: trigger,
      coords: { clientX: 140, clientY: 80 },
    },
    {
      pointerName: 'TouchA',
      target: trigger,
      coords: { clientX: 50, clientY: 80 },
    },
    {
      keys: '[/TouchA]',
      target: trigger,
      coords: { clientX: 50, clientY: 80 },
    },
  ])

  expect(screen.getByText('2 of 2')).toBeVisible()
  expect(screen.queryByRole('dialog')).toBeNull()
})

it('lets a nested fullscreen dialog handle Escape without closing the detail sheet', async () => {
  const user = userEvent.setup()
  const closeSheet = vi.fn()
  renderWithRouter(
    <Sheet label="Recipe details" open onClose={closeSheet}>
      <DocumentSourceCarousel userId="user" shopId="shop" sources={[first]} />
    </Sheet>,
  )
  await user.click(
    screen.getByRole('button', { name: 'Expand preview of first.pdf' }),
  )
  const dialog = screen.getByRole('dialog', {
    name: 'Fullscreen document previews',
  })

  await user.keyboard('{Escape}')
  fireEvent(dialog, new Event('cancel', { cancelable: true }))

  expect(closeSheet).not.toHaveBeenCalled()
  expect(
    screen.queryByRole('dialog', { name: 'Fullscreen document previews' }),
  ).toBeNull()
  expect(screen.getByRole('dialog', { name: 'Recipe details' })).toBeVisible()
})

it('keeps original access for a source without signing it as a preview', async () => {
  const user = userEvent.setup()
  const target = { opener: {}, location: { href: '' }, close: vi.fn() }
  vi.stubGlobal(
    'open',
    vi.fn(() => target),
  )
  renderCarousel([{ ...first, preview: undefined }])

  expect(screen.getByText('Preview unavailable.')).toBeVisible()
  expect(api.apiFetch).not.toHaveBeenCalled()
  await user.click(
    screen.getByRole('button', { name: 'View original first.pdf' }),
  )

  await waitFor(() => {
    expect(target.location.href).toBe('https://storage.test/shop/first.pdf')
  })
  expect(target.opener).toBeNull()
})

it('downloads the selected original with its filename', async () => {
  const user = userEvent.setup()
  const fetchOriginal = vi
    .mocked(fetch)
    .mockResolvedValue(new Response('original bytes'))
  const saveFile = vi
    .spyOn(HTMLAnchorElement.prototype, 'click')
    .mockImplementation(() => undefined)
  renderCarousel()

  await user.click(screen.getByRole('button', { name: 'Next preview' }))
  await user.click(
    screen.getByRole('button', { name: 'Download original second.jpg' }),
  )

  await waitFor(() => {
    expect(saveFile).toHaveBeenCalledOnce()
  })
  expect(fetchOriginal).toHaveBeenCalledWith(
    'https://storage.test/shop/second.jpg',
  )
  const link: unknown = saveFile.mock.contexts[0]
  if (!(link instanceof HTMLAnchorElement)) {
    throw new Error('Expected an anchor element')
  }
  expect(link.download).toBe('second.jpg')
  expect(link.href).toMatch(/^blob:/)
})

it('reports an original download failure and allows retrying', async () => {
  const user = userEvent.setup()
  vi.mocked(fetch).mockResolvedValue(new Response(null, { status: 403 }))
  renderCarousel([first])
  const download = screen.getByRole('button', {
    name: 'Download original first.pdf',
  })

  await user.click(download)

  expect(await screen.findByRole('alert')).toHaveTextContent(
    'The original could not be downloaded.',
  )
  expect(download).toBeEnabled()
})
