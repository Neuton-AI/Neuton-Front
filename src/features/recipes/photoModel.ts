import type {
  RecipeGalleryDraftSave,
  RecipePhoto,
} from '@/features/recipes/types'
import type { UploadPolicy } from '@/features/shops/uploadPolicy'

const RECIPE_PHOTO_CONTENT_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
] as const

export type RecipePhotoContentType = (typeof RECIPE_PHOTO_CONTENT_TYPES)[number]

export const RECIPE_PHOTO_ACCEPT =
  'image/jpeg,image/png,image/webp,image/heic,image/heif,.jpg,.jpeg,.png,.webp,.heic,.heif'

const MIME_BY_EXTENSION = new Map<string, RecipePhotoContentType>([
  ['jpg', 'image/jpeg'],
  ['jpeg', 'image/jpeg'],
  ['png', 'image/png'],
  ['webp', 'image/webp'],
  ['heic', 'image/heic'],
  ['heif', 'image/heif'],
])

export function normalizeRecipePhotoContentType(
  file: Pick<File, 'type' | 'name'>,
): RecipePhotoContentType | null {
  const rawType = file.type.trim().toLowerCase()
  const supportedType = RECIPE_PHOTO_CONTENT_TYPES.find(
    (type) => type === rawType,
  )
  if (supportedType) return supportedType
  const dot = file.name.lastIndexOf('.')
  if (dot >= 0) {
    const ext = file.name.slice(dot + 1).toLowerCase()
    return MIME_BY_EXTENSION.get(ext) ?? null
  }
  return null
}

export function isHeicContentType(contentType: string): boolean {
  const normalized = contentType.trim().toLowerCase()
  return normalized === 'image/heic' || normalized === 'image/heif'
}

export function formatPhotoSizeMb(bytes: number): number {
  return Math.round(bytes / (1024 * 1024))
}

export function validateRecipePhotoBatch(
  files: readonly File[],
  currentCount: number,
  policy: UploadPolicy,
): string | null {
  if (files.length === 0) return null
  const remaining = Math.max(0, policy.maxFiles - currentCount)
  if (remaining === 0) {
    return `This recipe already has ${policy.maxFiles} photos. Remove a photo to add another.`
  }
  if (files.length > remaining) {
    const slotWord = remaining === 1 ? 'slot' : 'slots'
    return `You selected ${files.length} photos, but only ${remaining} ${slotWord} left (maximum ${policy.maxFiles}).`
  }
  const maxMb = formatPhotoSizeMb(policy.maxFileBytes)
  for (const file of files) {
    if (file.size <= 0) {
      return `"${file.name}" is empty. Choose a valid JPEG, PNG, WebP, or HEIC photo.`
    }
    if (file.size > policy.maxFileBytes) {
      return `"${file.name}" exceeds the ${maxMb} MB limit. Choose a smaller photo.`
    }
    if (!normalizeRecipePhotoContentType(file)) {
      return `"${file.name}" is not a supported image. Choose a JPEG, PNG, WebP, or HEIC photo.`
    }
  }
  return null
}

export function sortRecipePhotos(
  photos: readonly RecipePhoto[] | undefined | null,
): RecipePhoto[] {
  if (!photos?.length) return []
  return [...photos].sort((a, b) => {
    if (a.position !== b.position) return a.position - b.position
    return a.createdAt.localeCompare(b.createdAt)
  })
}

export function resolveRecipePreviewPhotoId(
  photos: readonly Pick<RecipePhoto, 'id'>[] | undefined | null,
  preferredId: string | null | undefined,
): string | null {
  if (!photos?.length) return null
  if (preferredId && photos.some((photo) => photo.id === preferredId)) {
    return preferredId
  }
  return photos.at(0)?.id ?? null
}

export function resolveRecipePreviewPhoto(
  photos: readonly RecipePhoto[] | undefined | null,
  preferredId: string | null | undefined,
): RecipePhoto | null {
  const ordered = sortRecipePhotos(photos)
  const previewId = resolveRecipePreviewPhotoId(ordered, preferredId)
  if (!previewId) return null
  return ordered.find((photo) => photo.id === previewId) ?? null
}

export function applyLocalGalleryDraft(
  basePhotos: readonly RecipePhoto[] | undefined | null,
  currentPreviewPhotoId: string | null | undefined,
  change: Pick<
    RecipeGalleryDraftSave,
    'addPhotos' | 'removePhotoIds' | 'previewPhotoId'
  >,
  nowIso = new Date().toISOString(),
): { photos: RecipePhoto[]; previewPhotoId: string | null } {
  const removeSet = new Set(change.removePhotoIds)
  const kept = sortRecipePhotos(basePhotos).filter(
    (photo) => !removeSet.has(photo.id),
  )
  const keptIds = new Set(kept.map((photo) => photo.id))
  const appended: RecipePhoto[] = []

  for (const added of change.addPhotos) {
    if (keptIds.has(added.id) || removeSet.has(added.id)) continue
    appended.push({
      id: added.id,
      contentType: added.previewBlob
        ? added.previewBlob.type
        : added.contentType,
      width: added.width,
      height: added.height,
      byteSize: added.byteSize,
      position: kept.length + appended.length,
      createdAt: nowIso,
      localOnly: true,
      originalFilename: added.filename,
    })
  }

  const photos = [...kept, ...appended].map((photo, index) => ({
    ...photo,
    position: index,
  }))

  const candidatePreview =
    change.previewPhotoId !== undefined
      ? change.previewPhotoId
      : currentPreviewPhotoId
  const previewPhotoId = resolveRecipePreviewPhotoId(photos, candidatePreview)

  return { photos, previewPhotoId }
}
