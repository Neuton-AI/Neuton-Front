import {
  type ChangeEvent,
  type DragEvent,
  useEffect,
  useRef,
  useState,
} from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth, useShopMemberships } from '@/features/auth/auth'
import {
  legacyCapturePolicy,
  readCapturePolicy,
  type UploadPolicy,
} from '@/features/shops/uploadPolicy'
import { saveScan } from '@/features/sync/documentsApi'
import { subscribe } from '@/features/sync/store'
import { scopeFor } from '@/features/sync/types'
import { validateUploadFiles } from '@/features/uploads/uploadSources'
import { runInBackground } from '@/lib/runInBackground'
import {
  CAMERA_VIDEO_CONSTRAINTS,
  capturePhoto,
  supportsStillImageCapture,
} from './components/CaptureViewport/cameraCapture'
import {
  enableContinuousFocus,
  focusAtPoint,
} from './components/CaptureViewport/cameraFocus'

export type CaptureSource = {
  id: string
  file: File
  previewUrl: string | null
}
export type CaptureKind = 'receipt' | 'recipe'
type Collection = { sources: CaptureSource[]; currentId: string | null }

export function useIsRetiredCapture() {
  const [params] = useSearchParams()
  return params.getAll('kind').includes('order') || params.has('orderId')
}

export function useCapturePage() {
  const { user, userId } = useAuth()
  const { activeShopId, hasPermission, loading } = useShopMemberships(user?.id)
  const [cachedPolicy, setCachedPolicy] = useState<{
    key: string
    policy: UploadPolicy
  }>()
  const scopeKey = `${String(userId)}:${String(activeShopId)}`
  const policy =
    cachedPolicy?.key === scopeKey ? cachedPolicy.policy : legacyCapturePolicy
  const capacityError = `You can include up to ${policy.maxFiles} files or photos. Remove one to add another.`
  useEffect(() => {
    if (!userId || !activeShopId || loading) return
    const scope = scopeFor(userId, activeShopId)
    let revision = 0
    const refresh = () => {
      const request = ++revision
      void readCapturePolicy(scope).then(
        (value) => {
          if (request !== revision) return
          setCachedPolicy((previous) => {
            if (
              previous?.key === scope.key &&
              previous.policy.maxFiles === value.maxFiles &&
              previous.policy.maxFileBytes === value.maxFileBytes
            ) {
              return previous
            }
            if (value === legacyCapturePolicy) return undefined
            return { key: scope.key, policy: value }
          })
        },
        () => undefined,
      )
    }
    const unsubscribe = subscribe(refresh)
    refresh()
    return () => {
      revision += 1
      unsubscribe()
    }
  }, [userId, activeShopId, loading])
  const [params] = useSearchParams()
  const requestedKind = params.get('kind')
  const availableKinds: CaptureKind[] = []
  if (hasPermission('receipts.upload')) availableKinds.push('receipt')
  if (hasPermission('recipes.create')) availableKinds.push('recipe')
  const navigate = useNavigate()
  const [selectedKind, updateKind] = useState<CaptureKind>(() => {
    if (requestedKind === 'recipe') return 'recipe'
    return 'receipt'
  })
  const [collection, setCollection] = useState<Collection>({
    sources: [],
    currentId: null,
  })
  const collectionRef = useRef(collection)
  const updateCollection = (next: Collection) => {
    collectionRef.current = next
    setCollection(next)
  }
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)
  const [adding, setAdding] = useState(false)
  const addingRef = useRef(false)
  const capturingRef = useRef(false)
  const [capturing, setCapturing] = useState(false)
  const captureVersion = useRef(0)
  const streamRef = useRef<MediaStream | null>(null)
  const autofocus = useRef<Promise<void>>(Promise.resolve())
  const focusPending = useRef(false)
  const [reviewIndex, setReviewIndex] = useState<number | null>(null)
  const [sourcePickerOpen, setSourcePickerOpen] = useState(false)
  const replaceId = useRef<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const galleryInputRef = useRef<HTMLInputElement>(null)
  const nativeCameraInputRef = useRef<HTMLInputElement>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const previewRef = useRef<HTMLDivElement>(null)
  const animationRef = useRef<Animation | null>(null)
  const alive = useRef(true)
  const urls = useRef(new Set<string>())
  useEffect(() => {
    const inputs = [
      fileInputRef.current,
      galleryInputRef.current,
      nativeCameraInputRef.current,
    ]
    const cancel = () => {
      replaceId.current = null
    }
    inputs.forEach((input) => {
      input?.addEventListener('cancel', cancel)
    })
    return () => {
      inputs.forEach((input) => {
        input?.removeEventListener('cancel', cancel)
      })
    }
  }, [])
  const current =
    collection.sources.find((source) => source.id === collection.currentId) ??
    null
  const stacked = collection.sources.filter(
    (source) => source.id !== collection.currentId,
  )
  const total = collection.sources.length
  const kind =
    total > 0 || availableKinds.includes(selectedKind)
      ? selectedKind
      : (availableKinds[0] ?? selectedKind)
  const canCapture = availableKinds.includes(kind)
  const reviewSources = collection.sources
  const locked = busy || adding || capturing
  const editingLocked = () =>
    busyRef.current || addingRef.current || capturingRef.current

  useEffect(() => {
    alive.current = true
    const ownedUrls = urls.current
    return () => {
      alive.current = false
      captureVersion.current += 1
      animationRef.current?.cancel()
      ownedUrls.forEach((url) => {
        URL.revokeObjectURL(url)
      })
      ownedUrls.clear()
    }
  }, [])
  useEffect(() => {
    const retained = new Set(
      collection.sources.map((source) => source.previewUrl),
    )
    urls.current.forEach((url) => {
      if (!retained.has(url)) {
        URL.revokeObjectURL(url)
        urls.current.delete(url)
      }
    })
  }, [collection])
  useEffect(() => {
    if (!canCapture || current || total >= policy.maxFiles) return
    let stream: MediaStream | null = null
    const lifetime = new AbortController()
    runInBackground(
      (async () => {
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: CAMERA_VIDEO_CONSTRAINTS,
            audio: false,
          })
          if (lifetime.signal.aborted) {
            stream.getTracks().forEach((track) => {
              track.stop()
            })
            return
          }
          if (videoRef.current) videoRef.current.srcObject = stream
          streamRef.current = stream
          const track =
            typeof stream.getVideoTracks === 'function'
              ? stream.getVideoTracks().at(0)
              : undefined
          if (track) autofocus.current = enableContinuousFocus(track)
        } catch {
          if (!lifetime.signal.aborted)
            setError(
              'Camera access denied or unavailable. You can still upload files.',
            )
        }
      })(),
    )
    return () => {
      lifetime.abort()
      captureVersion.current += 1
      streamRef.current = null
      stream?.getTracks().forEach((track) => {
        track.stop()
      })
    }
  }, [canCapture, current, total, policy.maxFiles])

  const makeSource = (file: File): CaptureSource => {
    const previewUrl = ['image/jpeg', 'image/png', 'image/webp'].includes(
      file.type,
    )
      ? URL.createObjectURL(file)
      : null
    if (previewUrl) urls.current.add(previewUrl)
    return { id: crypto.randomUUID(), file, previewUrl }
  }
  const onPick = (picked: FileList | readonly File[] | undefined | null) => {
    if (!canCapture || !picked?.length || busyRef.current || addingRef.current)
      return
    const files = Array.from(picked)
    const first = files.at(0)
    if (!first) return
    captureVersion.current += 1
    const previous = collectionRef.current
    const replacing = replaceId.current
    replaceId.current = null
    if (replacing) {
      if (!previous.sources.some((source) => source.id === replacing)) return
      const validation = validateUploadFiles(
        previous.sources.map((source) =>
          source.id === replacing ? first : source.file,
        ),
        policy,
      )
      if (validation) {
        setError(validation)
        return
      }
      const replacement = makeSource(first)
      updateCollection({
        sources: previous.sources.map((source) =>
          source.id === replacing ? replacement : source,
        ),
        currentId:
          previous.currentId === replacing
            ? replacement.id
            : previous.currentId,
      })
      setError(null)
      return
    }
    const validation = validateUploadFiles(
      [...previous.sources.map((source) => source.file), ...files],
      policy,
    )
    if (validation) {
      setError(validation)
      return
    }
    const accepted = files.map(makeSource)
    const last = accepted.at(-1)
    if (!last) return
    updateKind(kind)
    updateCollection({
      sources: [...previous.sources, ...accepted],
      currentId: last.id,
    })
    setError(null)
  }
  const handleShutter = async () => {
    if (!canCapture || locked || current || capturingRef.current) return
    if (collectionRef.current.sources.length >= policy.maxFiles) {
      setError(capacityError)
      return
    }
    if (!supportsStillImageCapture() && nativeCameraInputRef.current) {
      replaceId.current = null
      nativeCameraInputRef.current.value = ''
      nativeCameraInputRef.current.click()
      return
    }
    const video = videoRef.current
    if (
      !video ||
      video.readyState < 2 ||
      !video.videoWidth ||
      !video.videoHeight
    )
      return
    capturingRef.current = true
    setCapturing(true)
    const version = captureVersion.current
    try {
      const photo = await capturePhoto(video)
      if (
        photo &&
        alive.current &&
        version === captureVersion.current &&
        !busyRef.current &&
        !addingRef.current
      )
        onPick([photo])
    } catch {
      if (alive.current && version === captureVersion.current)
        setError('Could not take a photo. Try again or use your phone camera.')
    } finally {
      capturingRef.current = false
      if (alive.current) setCapturing(false)
    }
  }
  const handleFocus = async (clientX: number, clientY: number) => {
    const video = videoRef.current
    const stream = streamRef.current
    const track =
      typeof stream?.getVideoTracks === 'function'
        ? stream.getVideoTracks().at(0)
        : undefined
    if (!video || !track || current || editingLocked() || focusPending.current)
      return
    focusPending.current = true
    try {
      await autofocus.current
      if (streamRef.current === stream)
        await focusAtPoint(track, video, clientX, clientY)
    } catch {
      void 0
    } finally {
      focusPending.current = false
    }
  }
  const addCurrent = async (instant = false) => {
    if (
      editingLocked() ||
      !collectionRef.current.currentId ||
      total >= policy.maxFiles
    )
      return
    addingRef.current = true
    setAdding(true)
    const id = collectionRef.current.currentId
    const element = previewRef.current
    try {
      if (element?.animate && !instant) {
        const reduce =
          typeof window.matchMedia === 'function' &&
          window.matchMedia('(prefers-reduced-motion: reduce)').matches
        const bounds = element.getBoundingClientRect()
        const animation = element.animate(
          reduce
            ? [{ opacity: 1 }, { opacity: 0.35 }]
            : [
                { transform: 'translate(0, 0) scale(1)', opacity: 1 },
                {
                  transform: `translate(10px, 12px) scale(${52 / (bounds.width || 358)}, ${68 / (bounds.height || 370)})`,
                  opacity: 0.7,
                },
              ],
          {
            duration: reduce ? 160 : 240,
            easing:
              getComputedStyle(element)
                .getPropertyValue('--ease-in-out')
                .trim() || 'cubic-bezier(0.77, 0, 0.175, 1)',
            fill: 'forwards',
          },
        )
        animationRef.current = animation
        await animation.finished
      }
      if (alive.current && collectionRef.current.currentId === id)
        updateCollection({ ...collectionRef.current, currentId: null })
    } catch {
      void 0
    } finally {
      animationRef.current?.cancel()
      animationRef.current = null
      addingRef.current = false
      if (alive.current) setAdding(false)
    }
  }
  const retake = () => {
    if (editingLocked() || !collectionRef.current.currentId) return
    const previous = collectionRef.current
    updateCollection({
      sources: previous.sources.filter(
        (source) => source.id !== previous.currentId,
      ),
      currentId: null,
    })
    setError(null)
  }
  const deleteSource = (id: string) => {
    if (editingLocked()) return
    const previous = collectionRef.current
    const sources = previous.sources.filter((source) => source.id !== id)
    const nextCurrent = previous.currentId === id ? null : previous.currentId
    updateCollection({ sources, currentId: nextCurrent })
    setReviewIndex((index) =>
      !sources.length
        ? null
        : index === null
          ? null
          : Math.min(index, sources.length - 1),
    )
    setError(null)
  }
  const moveSource = (id: string, direction: -1 | 1) => {
    if (editingLocked()) return
    const previous = collectionRef.current
    const sources = [...previous.sources]
    const index = sources.findIndex((source) => source.id === id)
    if (index < 0) return
    const source = sources.at(index)
    const nextIndex = index + direction
    if (nextIndex < 0) return
    const neighbor = sources.at(nextIndex)
    if (!source || !neighbor) return
    sources[index] = neighbor
    sources[nextIndex] = source
    updateCollection({ ...previous, sources })
    setReviewIndex(sources.findIndex((source) => source.id === id))
  }
  const chooseSource = (source: 'gallery' | 'file' | 'camera') => {
    if (editingLocked()) return
    if (!replaceId.current && total >= policy.maxFiles) {
      setError(capacityError)
      return
    }
    setSourcePickerOpen(false)
    const input =
      source === 'gallery'
        ? galleryInputRef.current
        : source === 'camera'
          ? nativeCameraInputRef.current
          : fileInputRef.current
    if (input) {
      input.value = ''
      input.click()
    }
  }
  const submit = async () => {
    if (
      !collectionRef.current.sources.length ||
      !userId ||
      !activeShopId ||
      !canCapture ||
      busyRef.current ||
      addingRef.current ||
      capturingRef.current
    )
      return
    busyRef.current = true
    setBusy(true)
    setError(null)
    try {
      await saveScan(
        collectionRef.current.sources.map((source) => source.file),
        kind,
        { userId, shopId: activeShopId },
      )
      navigate(kind === 'receipt' ? '/catalog?tab=receipts' : '/catalog')
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : 'Upload failed. Try again.',
      )
    } finally {
      busyRef.current = false
      if (alive.current) setBusy(false)
    }
  }
  const handleFileInput = (event: ChangeEvent<HTMLInputElement>) => {
    onPick(event.target.files ?? undefined)
    event.target.value = ''
  }
  const handleDrop = (event: DragEvent<HTMLButtonElement>) => {
    event.preventDefault()
    if (!locked) onPick(event.dataTransfer.files)
  }
  return {
    kind,
    availableKinds,
    canCapture,
    loading,
    setKind: (next: CaptureKind) => {
      if (
        availableKinds.includes(next) &&
        !collectionRef.current.sources.length &&
        !editingLocked()
      ) {
        updateKind(next)
      }
    },
    current,
    stacked,
    total,
    policy,
    adding,
    busy,
    capturing,
    locked,
    error,
    videoRef,
    previewRef,
    fileInputRef,
    galleryInputRef,
    nativeCameraInputRef,
    handleShutter,
    handleFocus,
    onPick,
    handleFileInput,
    handleDrop,
    retake,
    addCurrent,
    submit,
    cancelPick: () => {
      replaceId.current = null
    },
    sourcePickerOpen,
    handleBrowse: () => {
      if (!editingLocked()) {
        replaceId.current = null
        setSourcePickerOpen(true)
      }
    },
    closeSourcePicker: () => {
      setSourcePickerOpen(false)
      replaceId.current = null
    },
    chooseSource,
    replaceSource: (id: string) => {
      if (!editingLocked()) {
        replaceId.current = id
        setSourcePickerOpen(true)
      }
    },
    reviewIndex,
    reviewSources,
    setReviewIndex,
    openReview: () => {
      if (total && !locked) {
        setReviewIndex(0)
      }
    },
    openCurrentReview: () => {
      if (current && !busy && !adding) {
        setReviewIndex(
          collection.sources.findIndex((source) => source.id === current.id),
        )
      }
    },
    closeReview: () => {
      setReviewIndex(null)
    },
    deleteSource,
    moveSource,
    handleClose: () => {
      navigate(-1)
    },
  }
}
export type CapturePageModel = ReturnType<typeof useCapturePage>
