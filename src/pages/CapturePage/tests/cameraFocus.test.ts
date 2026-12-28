import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  type CameraCapabilities,
  enableContinuousFocus,
  type FocusTrack,
  type FocusVideo,
  focusAtPoint,
  type TrackConstraints,
} from '../components/CaptureViewport/cameraFocus'

function camera(capabilities: CameraCapabilities = {}) {
  const getCapabilities = vi.fn<() => CameraCapabilities>(() => capabilities)
  const getConstraints = vi.fn<() => TrackConstraints>(() => ({}))
  const applyConstraints =
    vi.fn<(constraints?: MediaTrackConstraints) => Promise<void>>()
  applyConstraints.mockResolvedValue(undefined)
  const track: FocusTrack = {
    readyState: 'live',
    getCapabilities,
    getConstraints,
    applyConstraints,
  }
  return { track, getCapabilities, getConstraints, applyConstraints }
}

function preview(
  imageWidth: number,
  imageHeight: number,
  width = 200,
  height = 200,
): FocusVideo {
  return {
    videoWidth: imageWidth,
    videoHeight: imageHeight,
    getBoundingClientRect: () => ({ width, height, left: 10, top: 20 }),
  }
}

beforeEach(() => {
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getSupportedConstraints: () => ({ pointsOfInterest: true }) },
  })
})

describe('camera focus', () => {
  it('maps a horizontally cropped preview to the full image', async () => {
    const { track, applyConstraints } = camera()
    expect(await focusAtPoint(track, preview(400, 200), 10, 20)).toBe(true)
    expect(applyConstraints).toHaveBeenCalledWith({
      advanced: [{ pointsOfInterest: [{ x: 0.25, y: 0 }] }],
    })
  })

  it('maps a vertically cropped preview and clamps coordinates', async () => {
    const { track, applyConstraints } = camera()
    await focusAtPoint(track, preview(200, 400), 210, 220)
    expect(applyConstraints).toHaveBeenLastCalledWith({
      advanced: [{ pointsOfInterest: [{ x: 1, y: 0.75 }] }],
    })
    await focusAtPoint(track, preview(200, 200), -100, 500)
    expect(applyConstraints).toHaveBeenLastCalledWith({
      advanced: [{ pointsOfInterest: [{ x: 0, y: 1 }] }],
    })
  })

  it.each([
    [0, 200, 200, 200],
    [200, 0, 200, 200],
    [200, 200, 0, 200],
    [200, 200, 200, 0],
  ])(
    'rejects invalid image or preview dimensions %s %s %s %s',
    async (iw, ih, width, height) => {
      const { track, applyConstraints } = camera()
      expect(
        await focusAtPoint(track, preview(iw, ih, width, height), 10, 20),
      ).toBe(false)
      expect(applyConstraints).not.toHaveBeenCalled()
    },
  )

  it('keeps the focus mode unchanged for a point request', async () => {
    const { track, applyConstraints } = camera({
      focusMode: ['continuous', 'manual'],
    })
    await enableContinuousFocus(track)
    await focusAtPoint(track, preview(200, 200), 110, 120)
    expect(applyConstraints).toHaveBeenNthCalledWith(1, {
      advanced: [{ focusMode: 'continuous' }],
    })
    expect(applyConstraints).toHaveBeenNthCalledWith(2, {
      advanced: [
        { focusMode: 'continuous', pointsOfInterest: [{ x: 0.5, y: 0.5 }] },
      ],
    })
  })

  it('preserves resolution and other constraints across autofocus and consecutive taps', async () => {
    const { track, getConstraints, applyConstraints } = camera({
      focusMode: ['continuous'],
    })
    const resolution = { width: { ideal: 3840 }, height: { ideal: 2160 } }
    let constraints: TrackConstraints = {
      ...resolution,
      facingMode: { ideal: 'environment' },
      advanced: [{ frameRate: 30 }],
    }
    getConstraints.mockImplementation(() => constraints)
    applyConstraints.mockImplementation((next) => {
      constraints = next ?? {}
      return Promise.resolve()
    })
    await enableContinuousFocus(track)
    expect(constraints).toEqual({
      ...resolution,
      facingMode: { ideal: 'environment' },
      advanced: [{ frameRate: 30 }, { focusMode: 'continuous' }],
    })
    await focusAtPoint(track, preview(200, 200), 110, 120)
    await focusAtPoint(track, preview(200, 200), 10, 20)
    expect(constraints).toEqual({
      ...resolution,
      facingMode: { ideal: 'environment' },
      advanced: [
        { frameRate: 30 },
        { focusMode: 'continuous', pointsOfInterest: [{ x: 0, y: 0 }] },
      ],
    })
  })

  it('replaces stale point constraints without losing unrelated advanced settings', async () => {
    const { track, getConstraints, applyConstraints } = camera()
    getConstraints.mockReturnValue({
      focusMode: 'manual',
      pointsOfInterest: [{ x: 0.1, y: 0.1 }],
      advanced: [{ pointsOfInterest: [{ x: 0.2, y: 0.2 }], frameRate: 24 }],
    })
    await focusAtPoint(track, preview(200, 200), 110, 120)
    expect(applyConstraints).toHaveBeenCalledWith({
      advanced: [
        { frameRate: 24 },
        { focusMode: 'manual', pointsOfInterest: [{ x: 0.5, y: 0.5 }] },
      ],
    })
  })

  it('does not require nonstandard point capabilities when the constraint is supported', async () => {
    const { track, getCapabilities } = camera()
    getCapabilities.mockImplementation(() => {
      throw new Error('unavailable')
    })
    expect(await focusAtPoint(track, preview(200, 200), 110, 120)).toBe(true)
  })

  it('supports devices exposing point capabilities without the constraint registry', async () => {
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: undefined,
    })
    expect(
      await focusAtPoint(
        camera({ pointsOfInterest: [] }).track,
        preview(200, 200),
        110,
        120,
      ),
    ).toBe(true)
    expect(
      await focusAtPoint(camera().track, preview(200, 200), 110, 120),
    ).toBe(false)
  })

  it('handles rejected, missing, throwing, and ended hardware silently', async () => {
    const log = vi.spyOn(console, 'error')
    const { track, applyConstraints } = camera({ focusMode: ['continuous'] })
    applyConstraints.mockRejectedValue(new Error('unsupported'))
    await expect(enableContinuousFocus(track)).resolves.toBeUndefined()
    expect(await focusAtPoint(track, preview(200, 200), 110, 120)).toBe(false)
    const ended: FocusTrack = { readyState: 'ended' }
    expect(await focusAtPoint(ended, preview(200, 200), 110, 120)).toBe(false)
    await expect(enableContinuousFocus(ended)).resolves.toBeUndefined()
    const unavailable: FocusTrack = { readyState: 'live' }
    expect(await focusAtPoint(unavailable, preview(200, 200), 110, 120)).toBe(
      false,
    )
    await expect(enableContinuousFocus(unavailable)).resolves.toBeUndefined()
    expect(log).not.toHaveBeenCalled()
  })

  it('serializes point requests and skips work after a track ends', async () => {
    let finish!: () => void
    const { track, applyConstraints } = camera()
    applyConstraints.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve
        }),
    )
    const first = focusAtPoint(track, preview(200, 200), 110, 120)
    const second = focusAtPoint(track, preview(200, 200), 10, 20)
    await Promise.resolve()
    expect(applyConstraints).toHaveBeenCalledOnce()
    Object.defineProperty(track, 'readyState', { value: 'ended' })
    finish()
    expect(await first).toBe(false)
    expect(await second).toBe(false)
    expect(applyConstraints).toHaveBeenCalledOnce()
  })
})
