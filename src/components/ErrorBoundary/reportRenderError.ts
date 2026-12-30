import { faro } from '@grafana/faro-web-sdk'
import { browserFailure, getPageRoute } from '@/lib/telemetry'

const chunkLoadMessage =
  /^(?:Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Unable to preload CSS for|Loading chunk \S+ failed)/i

export function reportRenderError(pathname: string, error: unknown): string {
  const route = getPageRoute(pathname)
  const diagnosticId = crypto.randomUUID()
  if (!route || !Object.hasOwn(faro, 'api')) return diagnosticId

  try {
    const chunkLoad =
      error instanceof Error &&
      (error.name === 'ChunkLoadError' || chunkLoadMessage.test(error.message))
    const failure = chunkLoad ? browserFailure.chunk : browserFailure.render

    faro.api.pushError(new Error(failure.message), {
      type: failure.type,
      stackFrames: [],
      context: { route, diagnosticId },
    })
  } catch {
    return diagnosticId
  }
  return diagnosticId
}
