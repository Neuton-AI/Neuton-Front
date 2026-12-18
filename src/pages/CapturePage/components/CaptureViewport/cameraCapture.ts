export const CAMERA_VIDEO_CONSTRAINTS: MediaTrackConstraints = {
  facingMode: { ideal: "environment" },
  aspectRatio: { ideal: 4 / 3 },
  width: { ideal: 4096 },
  height: { ideal: 3072 },
};

export function supportsStillImageCapture(): boolean {
  return (
    typeof (
      globalThis as typeof globalThis & {
        ImageCapture?: unknown;
      }
    ).ImageCapture === "function"
  );
}

interface PhotoSettings {
  imageWidth?: number;
  imageHeight?: number;
}

interface StillCamera {
  getPhotoCapabilities?: () => Promise<unknown>;
  takePhoto?: (settings?: PhotoSettings) => Promise<Blob>;
}

type ImageCaptureConstructor = new (track: MediaStreamTrack) => StillCamera;

const IMAGE_EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/heic": "heic",
};

const MIME_ALIASES: Record<string, string> = {
  "image/jpg": "image/jpeg",
};

function normalizeImageMimeType(rawType: string): string {
  const base = rawType.split(";")[0]?.trim().toLowerCase() ?? "";
  return MIME_ALIASES[base] ?? base;
}

export function photoFile(blob: Blob | null, fallbackType?: string): File | null {
  if (!blob || !blob.size) return null;
  const rawType = blob.type.trim() ? blob.type : (fallbackType ?? "");
  const mimeType = normalizeImageMimeType(rawType);
  if (!Object.hasOwn(IMAGE_EXTENSIONS, mimeType)) return null;
  return new File([blob], `capture.${IMAGE_EXTENSIONS[mimeType]}`, {
    type: mimeType,
  });
}

export function stillPhotoFile(blob: Blob | null): File | null {
  return photoFile(blob, "image/jpeg");
}

function maximumDimension(
  capabilities: unknown,
  name: string,
): number | undefined {
  if (!capabilities || typeof capabilities !== "object") return;
  const range = (capabilities as Record<string, unknown>)[name];
  if (!range || typeof range !== "object" || !("max" in range)) return;
  const max = range.max;
  return typeof max === "number" && Number.isFinite(max) && max > 0
    ? max
    : undefined;
}

async function captureStill(video: HTMLVideoElement): Promise<File | null> {
  try {
    const ImageCapture = (
      globalThis as typeof globalThis & {
        ImageCapture?: ImageCaptureConstructor;
      }
    ).ImageCapture;
    const stream = video.srcObject as MediaStream | null;
    const track = stream?.getVideoTracks?.()[0];
    if (!ImageCapture || !track || track.readyState === "ended") return null;
    const camera = new ImageCapture(track);
    if (!camera.takePhoto) return null;

    let settings: PhotoSettings | undefined;
    try {
      const capabilities = await camera.getPhotoCapabilities?.();
      const imageWidth = maximumDimension(capabilities, "imageWidth");
      const imageHeight = maximumDimension(capabilities, "imageHeight");
      if (imageWidth || imageHeight) {
        settings = {
          ...(imageWidth ? { imageWidth } : {}),
          ...(imageHeight ? { imageHeight } : {}),
        };
      }
    } catch {
      // Capability queries are optional; the camera may still take a photo.
    }
    if (!settings) return stillPhotoFile(await camera.takePhoto());
    try {
      return stillPhotoFile(await camera.takePhoto(settings));
    } catch {
      // Some cameras reject their reported maximums but support default still capture.
      return stillPhotoFile(await camera.takePhoto());
    }
  } catch {
    // Still capture is optional. Fall back to the camera's native video frame.
    return null;
  }
}

export async function capturePhoto(
  video: HTMLVideoElement,
): Promise<File | null> {
  const still = await captureStill(video);
  if (still) return still;
  if (
    video.readyState < 2 ||
    !Number.isFinite(video.videoWidth) ||
    !Number.isFinite(video.videoHeight) ||
    video.videoWidth <= 0 ||
    video.videoHeight <= 0
  ) {
    return null;
  }

  const canvas = document.createElement("canvas");
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  const context = canvas.getContext("2d");
  if (!context) return null;
  context.drawImage(video, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob(resolve, "image/jpeg", 0.95);
  });
  return photoFile(blob);
}
