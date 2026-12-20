import type React from 'react';
import {
  useRecipePhotoImageModel,
  type RecipePhotoImageInput,
} from './RecipePhotoImage.module';

interface IRecipePhotoImage extends RecipePhotoImageInput {
  alt: string;
  className?: string;
  loading?: 'lazy' | 'eager';
}

export const RecipePhotoImage: React.FC<IRecipePhotoImage> = ({
  alt,
  className = 'h-full w-full object-cover',
  loading = 'lazy',
  ...input
}) => {
  const { src, isFailed, onLoad, onError } = useRecipePhotoImageModel(input);

  if (isFailed) {
    return (
      <div
        role="img"
        aria-label={`${alt} unavailable`}
        className="flex h-full w-full flex-col items-center justify-center gap-1 bg-surface-cream-strong p-2 text-center text-12 text-ink-muted"
      >
        <span>Photo unavailable</span>
      </div>
    );
  }

  if (!src) {
    return (
      <div
        aria-hidden="true"
        className="h-full w-full animate-pulse bg-surface-cream-strong"
      />
    );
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
  );
};
