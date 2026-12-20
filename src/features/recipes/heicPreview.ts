import type { PendingRecipePhotoFile } from '@/features/recipes/types';
import {
  isHeicContentType,
  normalizeRecipePhotoContentType,
} from '@/features/recipes/photoModel';

const MAX_PREVIEW_SIDE = 1600;

interface DecodedHeicResult {
  previewBlob: Blob;
  width: number;
  height: number;
}

type HeicDecoder = (file: Blob) => Promise<DecodedHeicResult>;

let nextMessageId = 1;
let workerInstance: Worker | null = null;
const pendingMessages = new Map<
  number,
  { resolve: (value: { width: number; height: number; rgba: Uint8ClampedArray }) => void; reject: (error: Error) => void }
>();

function getWorker(): Worker {
  if (workerInstance) return workerInstance;
  const worker = new Worker(new URL('./heicPreview.worker.ts', import.meta.url), {
    type: 'module',
  });
  worker.onmessage = (
    event: MessageEvent<
      | { id: number; ok: true; width: number; height: number; buffer: ArrayBuffer }
      | { id: number; ok: false; message: string }
    >,
  ) => {
    const entry = pendingMessages.get(event.data.id);
    if (!entry) return;
    pendingMessages.delete(event.data.id);
    if (event.data.ok) {
      entry.resolve({
        width: event.data.width,
        height: event.data.height,
        rgba: new Uint8ClampedArray(event.data.buffer),
      });
      return;
    }
    entry.reject(new Error(event.data.message));
  };
  worker.onerror = () => {
    for (const entry of pendingMessages.values()) {
      entry.reject(new Error('This HEIC photo could not be read.'));
    }
    pendingMessages.clear();
    workerInstance = null;
  };
  workerInstance = worker;
  return worker;
}

async function encodeRgbaToBlob(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
): Promise<DecodedHeicResult> {
  const scale = Math.min(1, MAX_PREVIEW_SIDE / Math.max(width, height));
  const outWidth = Math.max(1, Math.round(width * scale));
  const outHeight = Math.max(1, Math.round(height * scale));

  const sourceCanvas = document.createElement('canvas');
  sourceCanvas.width = width;
  sourceCanvas.height = height;
  const sourceCtx = sourceCanvas.getContext('2d');
  if (!sourceCtx) {
    throw new Error('Unable to prepare image preview on this device.');
  }
  const imageData = new ImageData(new Uint8ClampedArray(rgba), width, height);
  sourceCtx.putImageData(imageData, 0, 0);

  let targetCanvas = sourceCanvas;
  if (outWidth !== width || outHeight !== height) {
    targetCanvas = document.createElement('canvas');
    targetCanvas.width = outWidth;
    targetCanvas.height = outHeight;
    const targetCtx = targetCanvas.getContext('2d');
    if (!targetCtx) {
      throw new Error('Unable to resize image preview on this device.');
    }
    targetCtx.drawImage(sourceCanvas, 0, 0, outWidth, outHeight);
  }

  const blob = await new Promise<Blob | null>((resolve) => {
    targetCanvas.toBlob((result) => resolve(result), 'image/webp', 0.85);
  });
  if (blob) {
    return { previewBlob: blob, width: outWidth, height: outHeight };
  }
  const jpegFallback = await new Promise<Blob | null>((resolve) => {
    targetCanvas.toBlob((result) => resolve(result), 'image/jpeg', 0.88);
  });
  if (!jpegFallback) {
    throw new Error('Unable to encode image preview.');
  }
  return { previewBlob: jpegFallback, width: outWidth, height: outHeight };
}

export async function decodeHeicPreview(file: Blob): Promise<DecodedHeicResult> {
  if (typeof Worker === 'undefined') {
    throw new Error('HEIC preview decoding is unavailable in this environment.');
  }
  const buffer = await file.arrayBuffer();
  const id = nextMessageId++;
  const worker = getWorker();
  const decoded = await new Promise<{ width: number; height: number; rgba: Uint8ClampedArray }>(
    (resolve, reject) => {
      pendingMessages.set(id, { resolve, reject });
      worker.postMessage({ id, buffer }, [buffer]);
    },
  );
  return encodeRgbaToBlob(decoded.rgba, decoded.width, decoded.height);
}

async function readNativeImageDimensions(file: Blob): Promise<{ width: number; height: number }> {
  if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function' || typeof Image === 'undefined') {
    return { width: 1200, height: 900 };
  }
  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    const done = (width: number, height: number) => {
      URL.revokeObjectURL(objectUrl);
      resolve({ width, height });
    };
    img.onload = () => done(img.naturalWidth || 1200, img.naturalHeight || 900);
    img.onerror = () => done(1200, 900);
    img.src = objectUrl;
  });
}

export async function prepareRecipePhotoFile(
  file: File,
  options: { decodeHeic?: HeicDecoder } = {},
): Promise<PendingRecipePhotoFile> {
  const contentType = normalizeRecipePhotoContentType(file);
  if (!contentType) {
    throw new Error(`"${file.name}" is not a supported image. Choose a JPEG, PNG, WebP, or HEIC photo.`);
  }
  if (file.size <= 0) {
    throw new Error(`"${file.name}" is empty. Choose a valid photo.`);
  }

  const stableBlob = file.slice(0, file.size, contentType);
  if (isHeicContentType(contentType)) {
    const decode = options.decodeHeic ?? decodeHeicPreview;
    const decoded = await decode(stableBlob);
    return {
      id: crypto.randomUUID(),
      file: stableBlob,
      previewBlob: decoded.previewBlob,
      filename: file.name,
      contentType,
      byteSize: file.size,
      width: decoded.width,
      height: decoded.height,
    };
  }

  const dimensions = await readNativeImageDimensions(stableBlob);
  return {
    id: crypto.randomUUID(),
    file: stableBlob,
    previewBlob: null,
    filename: file.name,
    contentType,
    byteSize: file.size,
    width: dimensions.width,
    height: dimensions.height,
  };
}
