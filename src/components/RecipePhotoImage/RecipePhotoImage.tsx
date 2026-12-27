import type React from 'react'
import { IconImage } from '@/components/icons'
import {
  type RecipePhotoImageInput,
  useRecipePhotoImageModel,
} from './RecipePhotoImage.module'

interface IRecipePhotoImage extends RecipePhotoImageInput {
  alt: string
  className?: string
  loading?: 'lazy' | 'eager'
  variant?: 'thumbnail' | 'hero' | 'fullscreen'
}

export const RecipePhotoImage: React.FC<IRecipePhotoImage> = ({
  alt,
  className = 'h-full w-full object-cover',
  loading = 'lazy',
  variant = 'thumbnail',
  ...input
}) => {
  const { src, isFailed, onLoad, onError } = useRecipePhotoImageModel(input)

  if (isFailed) {
    if (variant === 'thumbnail') {
      return (
        <div
          role="img"
          aria-label={`${alt} unavailable`}
          className="flex h-full w-full flex-col items-center justify-center gap-1 bg-surface-cream-strong p-2 text-center text-12 text-ink-muted"
        >
          <span>Photo unavailable</span>
        </div>
      )
    }

    const isDark = variant === 'fullscreen'
    return (
      <div
        role="img"
        aria-label={`${alt} unavailable`}
        className={`flex h-full w-full flex-col items-center justify-center gap-2 p-4 text-center ${
          isDark ? 'bg-surface-dark-soft' : 'bg-surface-soft'
        }`}
      >
        <IconImage
          className={`size-6 shrink-0 ${
            isDark ? 'text-ink-on-dark-soft' : 'text-ink-muted'
          }`}
        />
        <span
          className={`text-14 font-semibold leading-20 ${
            isDark ? 'text-ink-on-dark' : 'text-ink'
          }`}
        >
          Photo unavailable
        </span>
        <span
          className={`text-12 leading-17 ${
            isDark ? 'text-ink-on-dark-soft' : 'text-ink-muted'
          }`}
        >
          Try again in a moment.
        </span>
      </div>
    )
  }

  if (!src) {
    if (variant === 'thumbnail') {
      return (
        <div
          aria-hidden="true"
          className="h-full w-full animate-pulse bg-surface-cream-strong"
        />
      )
    }

    const isDark = variant === 'fullscreen'
    return (
      <div
        role="status"
        aria-label="Loading photo"
        className={`flex h-full w-full flex-col items-center justify-center gap-2 p-4 text-center ${
          isDark
            ? 'bg-surface-dark-soft text-ink-on-dark-soft'
            : 'bg-surface-soft text-ink-muted'
        }`}
      >
        <IconImage className="size-6 shrink-0" />
        <span className="text-13 font-medium leading-18">Loading photo…</span>
      </div>
    )
  }

  return (
    <img
      src={src}
      alt={alt}
      loading={loading}
      className={className}
      onLoad={onLoad}
      onError={onError}
    />
  )
}
