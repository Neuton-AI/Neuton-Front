import type { RequestOptions } from '@/lib/api';
import type { MediaKind } from '@/features/uploads/types';
import type { OrderCacheAccess } from '@/features/orders/cacheProjection';

export type Kind = 'receipt' | 'recipe' | 'order';
export type Scope = { userId: string; shopId: string; key: string };
export type DocumentData = Record<string, unknown> & { id: string };
export type BlockedGalleryUpload = {
  mutationId: string;
  addPhotoIds: string[];
  removePhotoIds: string[];
  previewPhotoId?: string | null;
  maxFiles: number;
  currentCount: number;
  detectedAt: number;
  retryError?: string | null;
};

export type StoredRecipePhotoBlob = {
  key: string;
  scope: string;
  recipeId: string;
  photoId: string;
  file: Blob;
  previewBlob: Blob | null;
  filename: string;
  contentType: string;
  byteSize: number;
  width: number;
  height: number;
  staged?: boolean;
  createdAt: number;
};

export type LocalDocument = {
  key: string;
  scope: string;
  kind: Kind;
  id: string;
  updatedAt: number;
  data: DocumentData;
  deleted: boolean;
  localOnly?: boolean;
  syncStatus: 'synced' | 'pending-push' | 'pending-pull';
  lastSyncedAt?: number;
  serverVersion?: number;
  serverData?: DocumentData;
  orderCacheAccess?: OrderCacheAccess;
  conflicts?: string[];
  remoteDeleted?: boolean;
  blockedGallery?: BlockedGalleryUpload;
};
export type PendingWrite = {
  operation: 'edit' | 'gallery' | 'verify' | 'archive';
  key: string;
  scope: string;
  documentKey: string;
  id: string;
  updatedAt: number;
  path: string;
  method: Extract<RequestOptions['method'], 'PATCH' | 'POST'>;
  body?: unknown;
  baseVersion: number;
  attempted?: boolean;
};
export type PendingScan = {
  upload?: {
    uploadId: string | null;
    receiptId: string | null;
    recipeId: string | null;
    sources: { sourceId: string | null; uploaded: boolean }[];
  };
  key: string;
  scope: string;
  documentKey: string;
  id: string;
  kind: MediaKind;
  filenames: string[];
  createdAt: number;
};
export type PendingPull = {
  key: string;
  scope: string;
  kind: Kind;
  id: string;
  updatedAt: number;
  deleted?: boolean;
};
export type RejectedSyncWork = {
  key: string;
  scope: string;
  work: PendingWrite | PendingScan;
  reason: 'permission_denied' | 'depends_on_denied_write';
};
export const documentKey = (scope: Scope, kind: Kind, id: string) =>
  `${scope.key}:${kind}:${id}`;

/** Preserve the existing partition using the server-confirmed account and shop IDs. */
export function scopeFor(
  userId: string | null | undefined,
  shopId: string | null | undefined,
): Scope {
  if (!userId || !shopId) throw new Error('Sign in');
  return { userId, shopId, key: `${userId}:${shopId}` };
}
