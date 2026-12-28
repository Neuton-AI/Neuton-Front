export type CameraCapabilities = MediaTrackCapabilities & {
  focusMode?: string[]
  pointsOfInterest?: unknown
}
type FocusConstraints = MediaTrackConstraintSet & {
  focusMode?: string
  pointsOfInterest?: { x: number; y: number }[]
}
export type TrackConstraints = Omit<MediaTrackConstraints, 'advanced'> & {
  focusMode?: string
  pointsOfInterest?: { x: number; y: number }[]
  advanced?: FocusConstraints[]
}
export type FocusTrack = {
  readyState: MediaStreamTrackState
  getCapabilities?: () => CameraCapabilities
  getConstraints?: () => TrackConstraints
  applyConstraints?: (constraints?: MediaTrackConstraints) => Promise<void>
}
export type FocusVideo = {
  videoWidth: number
  videoHeight: number
  getBoundingClientRect: () => Pick<
    DOMRect,
    'width' | 'height' | 'left' | 'top'
  >
}

const pendingRequests = new WeakMap<FocusTrack, Promise<unknown>>()

function withFocusConstraints(
  track: FocusTrack,
  update: FocusConstraints,
): MediaTrackConstraints {
  const previous =
    typeof track.getConstraints === 'function' ? track.getConstraints() : {}
  const base: MediaTrackConstraints & FocusConstraints = { ...previous }
  const focus: FocusConstraints = {}
  const retained: MediaTrackConstraintSet[] = []
  for (const constraints of [base, ...(previous.advanced ?? [])]) {
    const settings: FocusConstraints = constraints
    if (settings.focusMode !== undefined) focus.focusMode = settings.focusMode
    if (settings.pointsOfInterest !== undefined)
      focus.pointsOfInterest = settings.pointsOfInterest
  }
  delete base.focusMode
  delete base.pointsOfInterest
  delete base.advanced
  for (const constraints of previous.advanced ?? []) {
    const settings: FocusConstraints = { ...constraints }
    delete settings.focusMode
    delete settings.pointsOfInterest
    if (Object.keys(settings).length) retained.push(settings)
  }
  return { ...base, advanced: [...retained, { ...focus, ...update }] }
}

function supportsContinuousFocus(track: FocusTrack): boolean {
  try {
    const capabilities: CameraCapabilities | undefined =
      typeof track.getCapabilities === 'function'
        ? track.getCapabilities()
        : undefined
    return capabilities?.focusMode?.includes('continuous') === true
  } catch {
    return false
  }
}

function requestFocus<T>(
  track: FocusTrack,
  fallback: T,
  request: () => Promise<T>,
): Promise<T> {
  const pending = pendingRequests.get(track) ?? Promise.resolve()
  const next = pending.then(async () => {
    if (track.readyState === 'ended') return fallback
    try {
      return await request()
    } catch {
      return fallback
    }
  })
  pendingRequests.set(track, next)
  return next
}

export function enableContinuousFocus(track: FocusTrack): Promise<void> {
  return requestFocus(track, undefined, async () => {
    const applyConstraints = track.applyConstraints
    if (!applyConstraints || !supportsContinuousFocus(track)) return
    const focus: FocusConstraints = { focusMode: 'continuous' }
    await applyConstraints.call(track, withFocusConstraints(track, focus))
  })
}

export function focusAtPoint(
  track: FocusTrack,
  video: FocusVideo,
  clientX: number,
  clientY: number,
): Promise<boolean> {
  const bounds = video.getBoundingClientRect()
  const { videoWidth, videoHeight } = video
  if (
    ![bounds.width, bounds.height, videoWidth, videoHeight].every(
      (size) => Number.isFinite(size) && size > 0,
    ) ||
    !Number.isFinite(clientX) ||
    !Number.isFinite(clientY)
  )
    return Promise.resolve(false)

  const scale = Math.max(bounds.width / videoWidth, bounds.height / videoHeight)
  const imageWidth = videoWidth * scale
  const imageHeight = videoHeight * scale
  const clamp = (value: number) => Math.max(0, Math.min(1, value))
  const point = {
    x: clamp(
      (clientX - bounds.left + (imageWidth - bounds.width) / 2) / imageWidth,
    ),
    y: clamp(
      (clientY - bounds.top + (imageHeight - bounds.height) / 2) / imageHeight,
    ),
  }

  return requestFocus(track, false, async () => {
    const applyConstraints = track.applyConstraints
    if (!applyConstraints) return false
    let supported = false
    try {
      const devices =
        'mediaDevices' in navigator ? navigator.mediaDevices : undefined
      const constraints:
        | (MediaTrackSupportedConstraints & { pointsOfInterest?: boolean })
        | undefined =
        typeof devices?.getSupportedConstraints === 'function'
          ? devices.getSupportedConstraints()
          : undefined
      supported = constraints?.pointsOfInterest === true
    } catch {
      void 0
    }
    if (!supported) {
      const capabilities: CameraCapabilities | undefined =
        typeof track.getCapabilities === 'function'
          ? track.getCapabilities()
          : undefined
      supported = Boolean(capabilities?.pointsOfInterest)
    }
    if (!supported) return false
    const focus: FocusConstraints = {
      pointsOfInterest: [point],
      ...(supportsContinuousFocus(track) ? { focusMode: 'continuous' } : {}),
    }
    await applyConstraints.call(track, withFocusConstraints(track, focus))
    return track.readyState !== 'ended'
  })
}
