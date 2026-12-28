import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createRef } from 'react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeAll, expect, it, vi } from 'vitest'
import { requireTestValue } from '@/test/requireTestValue'
import { CapturePage } from '../CapturePage'
import type * as capturePageModel from '../CapturePage.module'
import {
  type CapturePageModel,
  type CaptureSource,
  useCapturePage,
} from '../CapturePage.module'

vi.mock('../CapturePage.module', async (original) => ({
  ...(await original<typeof capturePageModel>()),
  useCapturePage: vi.fn(),
}))
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '')
  }
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open')
  }
})
const source = (id: string, type = 'image/png'): CaptureSource => ({
  id,
  file: new File(
    ['document'],
    `${id}.${type === 'application/pdf' ? 'pdf' : 'png'}`,
    { type },
  ),
  previewUrl: type === 'application/pdf' ? null : `blob:${id}`,
})
const model = (): CapturePageModel => ({
  handleShutter: vi.fn().mockResolvedValue(undefined),
  handleFocus: vi.fn().mockResolvedValue(undefined),
  capturing: false,
  handleBrowse: vi.fn(),
  handleClose: vi.fn(),
  kind: 'receipt',
  availableKinds: ['receipt', 'recipe'],
  canCapture: true,
  loading: false,
  setKind: vi.fn(),
  current: null,
  stacked: [],
  total: 0,
  policy: { maxFiles: 4, maxFileBytes: 10 * 1024 * 1024 },
  adding: false,
  busy: false,
  locked: false,
  error: null,
  fileInputRef: createRef<HTMLInputElement>(),
  galleryInputRef: createRef<HTMLInputElement>(),
  nativeCameraInputRef: createRef<HTMLInputElement>(),
  videoRef: createRef<HTMLVideoElement>(),
  previewRef: createRef<HTMLDivElement>(),
  onPick: vi.fn(),
  handleFileInput: vi.fn(),
  handleDrop: vi.fn(),
  cancelPick: vi.fn(),
  retake: vi.fn(),
  addCurrent: vi.fn().mockResolvedValue(undefined),
  submit: vi.fn().mockResolvedValue(undefined),
  sourcePickerOpen: false,
  closeSourcePicker: vi.fn(),
  chooseSource: vi.fn(),
  reviewIndex: null,
  openReview: vi.fn(),
  closeReview: vi.fn(),
  setReviewIndex: vi.fn(),
  deleteSource: vi.fn(),
  moveSource: vi.fn(),
  replaceSource: vi.fn(),
  reviewSources: [],
  openCurrentReview: vi.fn(),
})

it.each(['?kind=order', '?kind=order&orderId=old-order', '?orderId=old-order'])(
  'redirects retired capture links (%s) before initializing capture',
  async (query) => {
    vi.mocked(useCapturePage).mockClear().mockReturnValue(model())
    const { container } = render(
      <MemoryRouter initialEntries={[`/capture${query}`]}>
        <Routes>
          <Route path="/capture" element={<CapturePage />} />
          <Route path="/orders" element={<h1>Orders</h1>} />
        </Routes>
      </MemoryRouter>,
    )
    expect(await screen.findByRole('heading', { name: 'Orders' })).toBeVisible()
    expect(useCapturePage).not.toHaveBeenCalled()
    expect(container.querySelector('video, input[type="file"]')).toBeNull()
  },
)

const renderCapture = () => render(<CapturePage />, { wrapper: MemoryRouter })

it('wires camera, browse, close and permitted document types', async () => {
  const state = model()
  vi.mocked(useCapturePage).mockReturnValue(state)
  renderCapture()
  const user = userEvent.setup()
  await user.click(screen.getByRole('button', { name: 'Take photo' }))
  await user.click(screen.getByRole('button', { name: 'Upload' }))
  await user.click(screen.getByRole('button', { name: 'Recipe' }))
  await user.click(screen.getByRole('button', { name: 'Close capture' }))
  expect(state.handleShutter).toHaveBeenCalledOnce()
  expect(state.handleBrowse).toHaveBeenCalledOnce()
  expect(state.setKind).toHaveBeenCalledWith('recipe')
  expect(
    screen.queryByRole('button', { name: 'Order' }),
  ).not.toBeInTheDocument()
  expect(state.handleClose).toHaveBeenCalledOnce()
})

it('keeps Retake, Add and Send separate and disables adding at four sources', async () => {
  const state = {
    ...model(),
    current: source('current'),
    total: 4,
    stacked: [source('one'), source('two'), source('three')],
  }
  vi.mocked(useCapturePage).mockReturnValue(state)
  renderCapture()
  const user = userEvent.setup()
  expect(screen.getByRole('button', { name: 'Add' })).toBeDisabled()
  expect(
    screen.queryByRole('button', { name: 'Upload' }),
  ).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Receipt' })).toBeDisabled()
  await user.click(
    screen.getByRole('button', { name: 'Review current document' }),
  )
  await user.click(screen.getByRole('button', { name: 'Retake' }))
  await user.click(screen.getByRole('button', { name: 'Send' }))
  expect(state.retake).toHaveBeenCalledOnce()
  expect(state.submit).toHaveBeenCalledOnce()
  expect(state.addCurrent).not.toHaveBeenCalled()
  expect(state.openCurrentReview).toHaveBeenCalledOnce()
  expect(
    screen.getByRole('button', { name: 'Review 3 saved sources' }),
  ).toBeInTheDocument()
})

it('passes keyboard activation through to Add without requesting motion', async () => {
  const state = { ...model(), current: source('current'), total: 1 }
  vi.mocked(useCapturePage).mockReturnValue(state)
  renderCapture()
  expect(
    screen.queryByRole('button', { name: 'Upload' }),
  ).not.toBeInTheDocument()
  screen.getByRole('button', { name: 'Add' }).focus()
  await userEvent.setup().keyboard('{Enter}')
  expect(state.addCurrent).toHaveBeenCalledWith(true)
})

it('reviews saved sources and the current preview in the same dialog', async () => {
  const state = {
    ...model(),
    current: source('current'),
    stacked: [source('one'), source('two', 'application/pdf')],
    reviewSources: [
      source('one'),
      source('two', 'application/pdf'),
      source('current'),
    ],
    total: 3,
    reviewIndex: 0,
  }
  vi.mocked(useCapturePage).mockReturnValue(state)
  renderCapture()
  const dialog = within(
    screen.getByRole('dialog', { name: 'Review document sources' }),
  )
  expect(
    dialog.getByText('1 of 3', { selector: '.capture-review-count' }),
  ).toBeInTheDocument()
  expect(
    dialog.getByText('3 of 3', { selector: '.capture-review-count' }),
  ).toBeInTheDocument()
  expect(dialog.getByRole('button', { name: 'Move earlier' })).toBeDisabled()
  const user = userEvent.setup()
  await user.click(dialog.getByRole('button', { name: 'Next →' }))
  await user.click(dialog.getByRole('button', { name: 'Delete' }))
  await user.click(dialog.getByRole('button', { name: 'Replace' }))
  await user.click(dialog.getByRole('button', { name: 'Move later' }))
  expect(state.setReviewIndex).toHaveBeenCalledWith(1)
  expect(state.deleteSource).toHaveBeenCalledWith('one')
  expect(state.replaceSource).toHaveBeenCalledWith('one')
  expect(state.moveSource).toHaveBeenCalledWith('one', 1)
  fireEvent(
    screen.getByRole('dialog'),
    new Event('cancel', { cancelable: true }),
  )
  expect(state.closeReview).toHaveBeenCalledOnce()
})

it('can reorder the current document in full review at the four-source limit', async () => {
  const current = source('current')
  const stacked = [source('one'), source('two'), source('three')]
  const state = {
    ...model(),
    current,
    stacked,
    total: 4,
    reviewIndex: 3,
    reviewSources: [...stacked, current],
  }
  vi.mocked(useCapturePage).mockReturnValue(state)
  renderCapture()
  const dialog = within(
    screen.getByRole('dialog', { name: 'Review document sources' }),
  )
  expect(
    dialog.getByText('4 of 4', { selector: '.capture-review-count' }),
  ).toBeInTheDocument()
  expect(dialog.getByRole('button', { name: 'Next →' })).toBeDisabled()
  await userEvent
    .setup()
    .click(dialog.getByRole('button', { name: 'Move earlier' }))
  expect(state.moveSource).toHaveBeenCalledWith('current', -1)
})

it('offers gallery, file explorer and camera and accepts multiple files', async () => {
  const state = { ...model(), sourcePickerOpen: true }
  vi.mocked(useCapturePage).mockReturnValue(state)
  renderCapture()
  const dialog = within(
    screen.getByRole('dialog', { name: 'Choose upload source' }),
  )
  const user = userEvent.setup()
  await user.click(dialog.getByRole('button', { name: 'Photo gallery' }))
  await user.click(dialog.getByRole('button', { name: 'Browse files' }))
  await user.click(
    dialog.getByRole('button', { name: 'Native camera (best quality)' }),
  )
  expect(
    vi.mocked(state.chooseSource).mock.calls.map(([value]) => value),
  ).toEqual(['gallery', 'file', 'camera'])
  const input = screen.getByLabelText('Choose document files')
  const files = [source('one').file, source('two').file]
  fireEvent.change(input, { target: { files } })
  expect(state.handleFileInput).toHaveBeenCalledTimes(1)
  expect(
    requireTestValue(vi.mocked(state.handleFileInput).mock.calls[0])[0].target
      .files,
  ).toBe(files)
})

it('retains the file preview and allows resubmission after a local save failure', () => {
  const current = source('document', 'application/pdf')
  vi.mocked(useCapturePage).mockReturnValue({
    ...model(),
    current,
    total: 1,
    error: 'Device storage is full',
  })
  renderCapture()
  expect(screen.getByText('document.pdf')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Send' })).toBeEnabled()
  expect(screen.getByRole('button', { name: 'Retake' })).toBeEnabled()
  expect(screen.getByRole('alert')).toHaveTextContent('Device storage is full')
})
