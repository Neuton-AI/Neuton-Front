import { changed, get, transaction } from '@/features/sync/store';
import type { Scope } from '@/features/sync/types';

export type UploadPolicy = { maxFiles: number; maxFileBytes: number };
export const legacyCapturePolicy: UploadPolicy = { maxFiles: 4, maxFileBytes: 10 * 1024 * 1024 };

function parseUploadPolicy(value: unknown): UploadPolicy | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const { maxFiles, maxFileBytes } = value as Record<string, unknown>;
  if (typeof maxFiles !== 'number' || !Number.isSafeInteger(maxFiles) || maxFiles <= 0 ||
      typeof maxFileBytes !== 'number' || !Number.isSafeInteger(maxFileBytes) || maxFileBytes <= 0 ||
      !Number.isSafeInteger(maxFiles * maxFileBytes)) {
    return undefined;
  }
  return { maxFiles, maxFileBytes };
}

function policyKey(scope: Scope) {
  return `${scope.key}:upload-policy`;
}

export async function cacheUploadPolicy(scopes: readonly Scope[], value: unknown) {
  const policy = parseUploadPolicy(value);
  if (!policy || scopes.length === 0) return;
  await transaction(['settings'], (tx) => {
    for (const scope of scopes) {
      tx.objectStore('settings').put({ key: policyKey(scope), scope: scope.key, policy });
    }
  });
  changed();
}

export async function readUploadPolicy(scope: Scope) {
  const cached = await get<{ policy: unknown }>('settings', policyKey(scope));
  return parseUploadPolicy(cached?.policy);
}

export async function readCapturePolicy(scope: Scope): Promise<UploadPolicy> {
  return (await readUploadPolicy(scope)) || legacyCapturePolicy;
}
