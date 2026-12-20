import libheifFactory from 'libheif-js/wasm-bundle';

const MAX_PIXELS = 40_000_000;

type HeifEnum = { value: number };
type HeifHandle = object;
type HeifImage = object;
type HeifContext = object;

interface HeifModule {
  heif_context_alloc(): HeifContext;
  heif_context_free(context: HeifContext): void;
  heif_context_set_maximum_image_size_limit(context: HeifContext, maxWidth: number): void;
  heif_context_read_from_memory(context: HeifContext, bytes: Uint8Array): { code: HeifEnum };
  heif_context_get_primary_image_handle(context: HeifContext): HeifHandle | null;
  heif_image_handle_get_width(handle: HeifHandle): number;
  heif_image_handle_get_height(handle: HeifHandle): number;
  heif_image_handle_release(handle: HeifHandle): void;
  heif_image_release(image: HeifImage): void;
  heif_colorspace: { heif_colorspace_RGB: HeifEnum };
  heif_chroma: { heif_chroma_interleaved_RGBA: HeifEnum };
  heif_js_decode_image2(
    handle: HeifHandle,
    colorspace: HeifEnum,
    chroma: HeifEnum,
  ): {
    image?: HeifImage;
    channels?: { width: number; height: number; stride: number; data: Uint8Array }[];
  };
}

let cachedModule: HeifModule | null = null;

function getHeifModule(): HeifModule {
  if (cachedModule) return cachedModule;
  const loaded = typeof libheifFactory === 'function'
    ? (libheifFactory as () => HeifModule)()
    : (libheifFactory as unknown as HeifModule);
  cachedModule = loaded;
  return loaded;
}

self.onmessage = (event: MessageEvent<{ id: number; buffer: ArrayBuffer }>) => {
  const { id, buffer } = event.data;
  const decoder = getHeifModule();
  const context = decoder.heif_context_alloc();
  try {
    decoder.heif_context_set_maximum_image_size_limit(context, Math.ceil(Math.sqrt(MAX_PIXELS)));
    const read = decoder.heif_context_read_from_memory(context, new Uint8Array(buffer));
    if (read.code.value !== 0) {
      throw new Error('This HEIC photo could not be read.');
    }
    const handle = decoder.heif_context_get_primary_image_handle(context);
    if (!handle) {
      throw new Error('This HEIC photo is missing its primary image.');
    }
    try {
      const width = decoder.heif_image_handle_get_width(handle);
      const height = decoder.heif_image_handle_get_height(handle);
      if (width <= 0 || height <= 0 || width * height > MAX_PIXELS) {
        throw new Error('Choose a photo no larger than 40 megapixels.');
      }
      const decoded = decoder.heif_js_decode_image2(
        handle,
        decoder.heif_colorspace.heif_colorspace_RGB,
        decoder.heif_chroma.heif_chroma_interleaved_RGBA,
      );
      if (!decoded.image) {
        throw new Error('This HEIC photo could not be decoded.');
      }
      try {
        const plane = decoded.channels?.[0];
        const rowBytes = width * 4;
        if (
          !plane ||
          plane.width !== width ||
          plane.height !== height ||
          plane.stride < rowBytes ||
          plane.data.length < plane.stride * height
        ) {
          throw new Error('Unexpected HEIC pixel layout.');
        }
        const rgba = new Uint8ClampedArray(rowBytes * height);
        for (let row = 0; row < height; row++) {
          const offset = row * plane.stride;
          rgba.set(plane.data.subarray(offset, offset + rowBytes), row * rowBytes);
        }
        self.postMessage({ id, ok: true, width, height, buffer: rgba.buffer }, { transfer: [rgba.buffer] });
      } finally {
        decoder.heif_image_release(decoded.image);
      }
    } finally {
      decoder.heif_image_handle_release(handle);
    }
  } catch (error) {
    self.postMessage({
      id,
      ok: false,
      message: error instanceof Error ? error.message : 'This HEIC photo could not be read.',
    });
  } finally {
    decoder.heif_context_free(context);
  }
};
