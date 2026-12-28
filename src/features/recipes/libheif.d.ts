declare module 'libheif-js/wasm-bundle' {
  type HeifEnum = { value: number }
  type HeifHandle = object
  type HeifImage = object
  type HeifContext = object

  export interface HeifModule {
    heif_context_alloc(): HeifContext
    heif_context_free(context: HeifContext): void
    heif_context_set_maximum_image_size_limit(
      context: HeifContext,
      maxWidth: number,
    ): void
    heif_context_read_from_memory(
      context: HeifContext,
      bytes: Uint8Array,
    ): { code: HeifEnum }
    heif_context_get_primary_image_handle(
      context: HeifContext,
    ): HeifHandle | null
    heif_image_handle_get_width(handle: HeifHandle): number
    heif_image_handle_get_height(handle: HeifHandle): number
    heif_image_handle_release(handle: HeifHandle): void
    heif_image_release(image: HeifImage): void
    heif_colorspace: { heif_colorspace_RGB: HeifEnum }
    heif_chroma: { heif_chroma_interleaved_RGBA: HeifEnum }
    heif_js_decode_image2(
      handle: HeifHandle,
      colorspace: HeifEnum,
      chroma: HeifEnum,
    ): {
      image?: HeifImage
      channels?: {
        width: number
        height: number
        stride: number
        data: Uint8Array
      }[]
    }
  }

  const libheif: HeifModule | (() => HeifModule)
  export default libheif
}
