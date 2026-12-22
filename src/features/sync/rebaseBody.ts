import type { DocumentData } from './types';

export function rebaseBody(body: unknown, data: DocumentData) {
  const rebased = { ...((body as Record<string, unknown>) ?? {}) };
  for (const field of Object.keys(rebased)) {
    if (!(field in data)) continue;
    const value = data[field];
    rebased[field] =
      typeof rebased[field] === 'number' &&
      typeof value === 'string' &&
      Number.isFinite(Number(value))
        ? Number(value)
        : value;
  }
  return rebased;
}
