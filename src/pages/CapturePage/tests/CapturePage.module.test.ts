import type * as reactRouter from 'react-router-dom'
import { requireTestValue } from '../../../test/requireTestValue'
import 'fake-indexeddb/auto'
import { act, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cacheUploadPolicy } from '@/features/shops/uploadPolicy'
import { transaction } from '@/features/sync/store'
import { scopeFor } from '@/features/sync/types'
import { authState, resetAuth } from '@/test/auth'
import { restoreCanvasContext, stubCanvasContext } from '@/test/canvas'
import { makeFile, renderHookWithProviders } from '@/test/render'
import { useCapturePage } from '../CapturePage.module'

const boundary = vi.hoisted(() => ({ upload: vi.fn(), navigate: vi.fn() }))
vi.mock(
  '@/features/auth/auth',
  async () => (await import('@/test/auth')).authMock,
)
vi.mock('@/features/sync/documentsApi', () => ({ saveScan: boundary.upload }))
vi.mock('react-router-dom', async (original) => ({
  ...(await original<typeof reactRouter>()),
  useNavigate: () => boundary.navigate,
}))
type CameraStream = { getTracks: () => { stop: () => void }[] }

const stop = vi.fn()
const stream: CameraStream = { getTracks: () => [{ stop }] }
const getUserMedia = vi.fn<() => Promise<CameraStream>>()
const photo = (name = 'photo.jpg') => makeFile(name, 'image/jpeg')
beforeEach(async () => {
  await transaction(['settings'], (tx) => {
    tx.objectStore('settings').clear()
  })
  resetAuth()
  authState.permissions.push('receipts.upload', 'recipes.create')
  boundary.upload.mockReset().mockResolvedValue({})
  boundary.navigate.mockReset()
  stop.mockReset()
  getUserMedia.mockReset().mockResolvedValue(stream)
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getUserMedia },
  })
})

afterEach(() => {
  restoreCanvasContext()
  vi.restoreAllMocks()
})

describe('capture collection', () => {
  it('offers a Member only Receipt even from a recipe capture link', async () => {
    authState.role = 'member'
    authState.permissions = ['receipts.upload', 'orders.edit']
    const { result } = renderHookWithProviders(() => useCapturePage(), {
      route: '/capture?kind=recipe',
    })
    expect(result.current.availableKinds).toEqual(['receipt'])
    act(() => {
      result.current.setKind('recipe')
    })
    act(() => {
      result.current.onPick([photo()])
    })
    await act(async () => result.current.submit())
    expect(boundary.upload).toHaveBeenCalledWith(
      [expect.any(File)],
      'receipt',
      expect.anything(),
    )
  })
  it('counts the current preview, adds it once, and retakes only the current capture', async () => {
    const { result } = renderHookWithProviders(() => useCapturePage())
    act(() => {
      result.current.onPick([photo('first.jpg')])
    })
    expect(result.current.total).toBe(1)
    expect(result.current.stacked).toHaveLength(0)
    await act(async () => {
      await Promise.all([
        result.current.addCurrent(),
        result.current.addCurrent(),
      ])
    })
    expect(result.current.current).toBeNull()
    expect(result.current.stacked).toHaveLength(1)
    act(() => {
      result.current.retake()
    })
    expect(result.current.total).toBe(1)
    act(() => {
      result.current.onPick([photo('second.jpg')])
    })
    act(() => {
      result.current.retake()
    })
    expect(result.current.current).toBeNull()
    expect(result.current.stacked.map((source) => source.file.name)).toEqual([
      'first.jpg',
    ])
  })
  it('holds Add locked until the shrink finishes, then restores live camera', async () => {
    let finish!: () => void
    const cancel = vi.fn()
    const animate = vi.fn().mockReturnValue({
      finished: new Promise<void>((resolve) => {
        finish = resolve
      }),
      cancel,
    })
    const { result } = renderHookWithProviders(() => useCapturePage())
    const element = document.createElement('div')
    element.animate = animate
    Object.defineProperty(result.current.previewRef, 'current', {
      value: element,
    })
    act(() => {
      result.current.onPick([photo()])
    })
    let transition!: Promise<void>
    act(() => {
      transition = result.current.addCurrent()
    })
    expect(result.current.adding).toBe(true)
    let duplicate!: Promise<void>
    act(() => {
      duplicate = result.current.addCurrent()
      result.current.onPick([photo('extra.jpg')])
    })
    expect(result.current.total).toBe(1)
    expect(animate).toHaveBeenCalledOnce()
    await act(async () => {
      finish()
      await Promise.all([transition, duplicate])
    })
    expect(result.current.adding).toBe(false)
    expect(result.current.current).toBeNull()
    expect(result.current.stacked).toHaveLength(1)
    expect(cancel).toHaveBeenCalled()
  })
  it('rejects the whole batch when it exceeds the legacy policy', () => {
    const { result } = renderHookWithProviders(() => useCapturePage())
    act(() => {
      result.current.onPick([photo('original')])
    })
    act(() => {
      result.current.onPick([
        photo('1'),
        photo('2'),
        photo('3'),
        photo('4'),
        photo('5'),
      ])
    })
    expect(result.current.total).toBe(1)
    expect(result.current.current?.file.name).toBe('original')
    expect(result.current.error).toMatch(/4/)
  })
  it.each(['receipt', 'recipe'])(
    'uses the cached policy to submit five %s sources after replacement at capacity',
    async (kind) => {
      const { result } = renderHookWithProviders(() => useCapturePage(), {
        route: `/capture?kind=${kind}`,
      })
      expect(result.current.policy.maxFiles).toBe(4)
      await act(async () => {
        await cacheUploadPolicy(
          [scopeFor(authState.userId, authState.activeShopId)],
          {
            maxFiles: 5,
            maxFileBytes: 10 * 1024 * 1024,
          },
        )
      })
      await waitFor(() => {
        expect(result.current.policy.maxFiles).toBe(5)
      })
      const files = [photo('1'), photo('2'), photo('3'), photo('4'), photo('5')]
      act(() => {
        result.current.onPick(files)
      })
      expect(result.current.total).toBe(5)
      act(() => {
        result.current.onPick([photo('6')])
      })
      expect(result.current.error).toMatch(/5 files maximum/)
      const replacement = photo('replacement')
      act(() => {
        result.current.replaceSource(
          requireTestValue(result.current.stacked[0]).id,
        )
      })
      act(() => {
        result.current.onPick([replacement])
      })
      await act(async () => result.current.submit())
      expect(boundary.upload).toHaveBeenCalledWith(
        [replacement, ...files.slice(1)],
        kind,
        expect.anything(),
      )
    },
  )
  it('reviews every source from the stack, including the current fourth source', () => {
    const { result } = renderHookWithProviders(() => useCapturePage())
    act(() => {
      result.current.onPick([
        photo('camera.jpg'),
        makeFile('upload.pdf', 'application/pdf'),
        photo('gallery.png'),
        photo('current.jpg'),
      ])
    })
    act(() => {
      result.current.openReview()
    })
    expect(
      result.current.reviewSources.map((source) => source.file.name),
    ).toEqual(['camera.jpg', 'upload.pdf', 'gallery.png', 'current.jpg'])
    act(() => {
      result.current.setReviewIndex(3)
    })
    act(() => {
      result.current.moveSource(requireTestValue(result.current.current).id, -1)
    })
    expect(result.current.reviewIndex).toBe(2)
    expect(requireTestValue(result.current.reviewSources[2]).file.name).toBe(
      'current.jpg',
    )
    act(() => {
      result.current.deleteSource(requireTestValue(result.current.current).id)
    })
    expect(result.current.current).toBeNull()
    expect(result.current.reviewSources).toHaveLength(3)
    expect(result.current.reviewIndex).toBe(2)
  })
  it('deletes saved carousel photos while retaining the current preview in review', () => {
    const { result } = renderHookWithProviders(() => useCapturePage())
    act(() => {
      result.current.onPick([
        photo('1'),
        photo('2'),
        photo('3'),
        photo('current'),
      ])
    })
    act(() => {
      result.current.openReview()
    })
    act(() => {
      result.current.setReviewIndex(1)
    })
    act(() => {
      result.current.deleteSource(
        requireTestValue(result.current.stacked[1]).id,
      )
    })
    expect(result.current.stacked.map((source) => source.file.name)).toEqual([
      '1',
      '3',
    ])
    expect(result.current.reviewIndex).toBe(1)
    act(() => {
      result.current.deleteSource(
        requireTestValue(result.current.stacked[0]).id,
      )
    })
    expect(result.current.reviewIndex).toBe(1)
    act(() => {
      result.current.deleteSource(
        requireTestValue(result.current.stacked[0]).id,
      )
    })
    expect(result.current.reviewIndex).toBe(0)
    expect(result.current.current?.file.name).toBe('current')
    expect(result.current.total).toBe(1)
  })
  it('closes an empty review, reorders and replaces only the chosen source, and preserves picker cancellation', async () => {
    const { result } = renderHookWithProviders(() => useCapturePage())
    act(() => {
      result.current.onPick([photo('1'), photo('2')])
    })
    await act(async () => result.current.addCurrent())
    act(() => {
      result.current.moveSource(
        requireTestValue(result.current.stacked[1]).id,
        -1,
      )
    })
    expect(result.current.stacked.map((source) => source.file.name)).toEqual([
      '2',
      '1',
    ])
    act(() => {
      result.current.replaceSource(
        requireTestValue(result.current.stacked[0]).id,
      )
    })
    act(() => {
      result.current.onPick(undefined)
    })
    expect(result.current.total).toBe(2)
    act(() => {
      result.current.onPick([makeFile('replacement.pdf', 'application/pdf')])
    })
    expect(result.current.stacked.map((source) => source.file.name)).toEqual([
      'replacement.pdf',
      '1',
    ])
    expect(requireTestValue(result.current.stacked[0]).previewUrl).toBeNull()
    act(() => {
      result.current.openReview()
    })
    act(() => {
      result.current.closeReview()
    })
    expect(result.current.total).toBe(2)
    act(() => {
      result.current.deleteSource(
        requireTestValue(result.current.stacked[0]).id,
      )
    })
    act(() => {
      result.current.deleteSource(
        requireTestValue(result.current.stacked[0]).id,
      )
    })
    expect(result.current.reviewIndex).toBeNull()
    expect(result.current.current).toBeNull()
    expect(result.current.total).toBe(0)
  })
  it('rejects invalid/oversized files, locks document kind during collection, and releases URLs', () => {
    const revoke = vi.spyOn(URL, 'revokeObjectURL')
    const { result, unmount } = renderHookWithProviders(
      () => useCapturePage(),
      { route: '/capture?kind=bad' },
    )
    expect(result.current.kind).toBe('receipt')
    act(() => {
      result.current.onPick([makeFile('script.js', 'text/javascript')])
    })
    expect(result.current.total).toBe(0)
    const oversized = photo()
    Object.defineProperty(oversized, 'size', { value: 10 * 1024 * 1024 + 1 })
    act(() => {
      result.current.onPick([oversized])
    })
    expect(result.current.total).toBe(0)
    act(() => {
      result.current.setKind('recipe')
    })
    act(() => {
      result.current.onPick([photo()])
    })
    const url = requireTestValue(result.current.current).previewUrl
    act(() => {
      result.current.setKind('receipt')
    })
    expect(result.current.kind).toBe('recipe')
    act(() => {
      result.current.retake()
    })
    expect(revoke).toHaveBeenCalledWith(url)
    unmount()
  })
  it('captures a ready camera frame and prevents duplicate in-flight camera callbacks', async () => {
    const drawImage = vi.fn()
    stubCanvasContext(drawImage)
    let blobCallback!: BlobCallback
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(
      (callback) => {
        blobCallback = callback
      },
    )
    const { result } = renderHookWithProviders(() => useCapturePage())
    const video = document.createElement('video')
    Object.defineProperties(video, {
      readyState: { value: 2 },
      videoWidth: { value: 640 },
      videoHeight: { value: 480 },
    })
    Object.defineProperty(result.current.videoRef, 'current', { value: video })
    let initialCapture!: Promise<void>
    let duplicateCapture!: Promise<void>
    act(() => {
      initialCapture = result.current.handleShutter()
      duplicateCapture = result.current.handleShutter()
    })
    await waitFor(() => {
      expect(drawImage).toHaveBeenCalledOnce()
    })
    await act(async () => {
      blobCallback(new Blob(['frame'], { type: 'image/jpeg' }))
      await Promise.all([initialCapture, duplicateCapture])
    })
    expect(result.current.current?.file.name).toBe('capture.jpg')
    expect(result.current.total).toBe(1)
  })
  it('opens native camera input on shutter when ImageCapture is unavailable', async () => {
    vi.stubGlobal('ImageCapture', undefined)
    const { result } = renderHookWithProviders(() => useCapturePage())
    const input = document.createElement('input')
    const click = vi.spyOn(input, 'click').mockImplementation(() => undefined)
    Object.defineProperty(result.current.nativeCameraInputRef, 'current', {
      value: input,
    })
    await act(async () => {
      await result.current.handleShutter()
    })
    expect(click).toHaveBeenCalledOnce()
    vi.unstubAllGlobals()
  })
  it('uses in-app capture instead of native camera input when ImageCapture is available', async () => {
    const takePhoto = vi
      .fn()
      .mockResolvedValue(new Blob(['still'], { type: 'image/jpeg' }))
    vi.stubGlobal(
      'ImageCapture',
      class {
        takePhoto = takePhoto
      },
    )
    const { result } = renderHookWithProviders(() => useCapturePage())
    const input = document.createElement('input')
    const click = vi.spyOn(input, 'click').mockImplementation(() => undefined)
    Object.defineProperty(result.current.nativeCameraInputRef, 'current', {
      value: input,
    })
    const video = document.createElement('video')
    Object.defineProperties(video, {
      readyState: { value: 2 },
      videoWidth: { value: 640 },
      videoHeight: { value: 480 },
      srcObject: {
        value: { getVideoTracks: () => [{ readyState: 'live' }] },
      },
    })
    Object.defineProperty(result.current.videoRef, 'current', { value: video })
    await act(async () => {
      await result.current.handleShutter()
    })
    expect(click).not.toHaveBeenCalled()
    expect(takePhoto).toHaveBeenCalledOnce()
    expect(result.current.current?.file.name).toBe('capture.jpg')
    vi.unstubAllGlobals()
  })
  it.each(['receipt', 'recipe'])(
    'sends %s sources in order exactly once including current',
    async (kind) => {
      const { result } = renderHookWithProviders(() => useCapturePage(), {
        route: `/capture?kind=${kind}`,
      })
      const files = [
        photo('1'),
        photo('2'),
        photo('3'),
        makeFile('4.pdf', 'application/pdf'),
      ]
      act(() => {
        result.current.onPick(files)
      })
      await act(async () => {
        await Promise.all([result.current.submit(), result.current.submit()])
      })
      expect(boundary.upload).toHaveBeenCalledOnce()
      expect(boundary.upload).toHaveBeenCalledWith(files, kind, {
        userId: 'userId-1',
        shopId: 'shop-1',
      })
      expect(boundary.navigate).toHaveBeenCalled()
    },
  )
  it('retains failed upload state for retry and refuses unauthenticated submissions', async () => {
    authState.userId = null
    const { result, rerender } = renderHookWithProviders(() => useCapturePage())
    act(() => {
      result.current.onPick([photo()])
    })
    await act(async () => result.current.submit())
    expect(boundary.upload).not.toHaveBeenCalled()
    authState.userId = 'userId-1'
    rerender()
    boundary.upload.mockRejectedValueOnce(new Error('Source 1 failed'))
    await act(async () => result.current.submit())
    expect(result.current.error).toBe('Source 1 failed')
    expect(result.current.busy).toBe(false)
    expect(result.current.total).toBe(1)
    await act(async () => result.current.submit())
    expect(boundary.upload).toHaveBeenCalledTimes(2)
  })
  it('stops a camera resolving after unmount', async () => {
    let resolve!: (stream: CameraStream) => void
    getUserMedia.mockReturnValue(
      new Promise((done) => {
        resolve = done
      }),
    )
    const { unmount } = renderHookWithProviders(() => useCapturePage())
    unmount()
    await act(() => {
      resolve(stream)
      return Promise.resolve()
    })
    await waitFor(() => {
      expect(stop).toHaveBeenCalled()
    })
  })
  it('reorders the current preview in full review and sends the displayed order', async () => {
    const { result } = renderHookWithProviders(() => useCapturePage())
    const first = photo('first')
    const second = photo('second')
    act(() => {
      result.current.onPick([first, second])
    })
    act(() => {
      result.current.openCurrentReview()
    })
    expect(result.current.reviewSources.map((source) => source.file)).toEqual([
      first,
      second,
    ])
    act(() => {
      result.current.moveSource(requireTestValue(result.current.current).id, -1)
    })
    expect(result.current.reviewIndex).toBe(0)
    expect(result.current.reviewSources.map((source) => source.file)).toEqual([
      second,
      first,
    ])
    await act(async () => result.current.submit())
    expect(boundary.upload).toHaveBeenCalledWith(
      [second, first],
      'receipt',
      expect.anything(),
    )
  })
  it('native picker cancellation exits replacement mode', () => {
    const { result } = renderHookWithProviders(() => useCapturePage())
    act(() => {
      result.current.onPick([photo('first'), photo('current')])
    })
    act(() => {
      result.current.replaceSource(
        requireTestValue(result.current.stacked[0]).id,
      )
    })
    act(() => {
      result.current.cancelPick()
    })
    act(() => {
      result.current.onPick([photo('new')])
    })
    expect(result.current.stacked.map((source) => source.file.name)).toEqual([
      'first',
      'current',
    ])
    expect(result.current.total).toBe(3)
  })
})
