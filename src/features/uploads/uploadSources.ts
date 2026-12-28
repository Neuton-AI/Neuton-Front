import {
  legacyCapturePolicy,
  type UploadPolicy,
} from '@/features/shops/uploadPolicy'
import {
  groupPresignResponseSchema,
  uploadCompleteResponseSchema,
} from '@/features/uploads/responseSchemas'
import { ApiError, requestScopeSignal } from '@/lib/api'
import { apiFetchJson } from '@/lib/apiResponse'
import type {
  GroupPresignResponse,
  MediaKind,
  PresignedUploadSource,
  UploadCompleteResponse,
  UploadContext,
} from './types'
import { ALLOWED_CONTENT_TYPES } from './types'

type UploadSourceState = {
  file: File
  status: 'pending' | 'uploading' | 'uploaded' | 'failed'
  error: string | null
  presign: PresignedUploadSource | null
}

export type UploadSession = {
  clientRequestId: string
  kind: MediaKind
  uploadId: string | null
  receiptId: string | null
  recipeId: string | null
  phase: 'presigning' | 'uploading' | 'queueing' | 'done' | 'failed'
  ratio: number | null
  sources: UploadSourceState[]
  result?: UploadCompleteResponse
}

type UploadSourcesOptions = {
  signal?: AbortSignal
  context: UploadContext
  policy?: UploadPolicy
  session?: UploadSession | null
  onProgress?: (session: UploadSession) => void
  persistProgress?: (session: UploadSession) => Promise<void>
}

type UploadSourceFailure = {
  error: unknown
  phase: 'presign' | 'storage-put' | 'completion' | 'local-persistence'
  sourceIndex: number | null
  sourceId: string | null
}

export class UploadSourcesError extends Error {
  readonly session: UploadSession
  override readonly cause?: unknown
  readonly failures: UploadSourceFailure[]

  constructor(
    message: string,
    session: UploadSession,
    cause?: unknown,
    failures: UploadSourceFailure[] = [],
  ) {
    super(message)
    this.session = session
    this.cause = cause
    this.failures = failures
    this.name = 'UploadSourcesError'
  }
}

export function validateUploadFiles(
  files: readonly File[],
  policy = legacyCapturePolicy,
): string | null {
  if (files.length === 0) return 'Add files'
  if (files.length > policy.maxFiles)
    return `${policy.maxFiles} files maximum. Remove files and try again.`
  for (const file of files) {
    if (
      !ALLOWED_CONTENT_TYPES.some((contentType) => contentType === file.type)
    ) {
      return 'Unsupported format'
    }
    if (file.size === 0) return 'Empty file'
    if (file.size > policy.maxFileBytes) {
      return `File oversized. Choose a file no larger than ${formatUploadSize(policy.maxFileBytes)}.`
    }
  }
  return null
}

export function formatUploadSize(bytes: number): string {
  const mebibytes = bytes / (1024 * 1024)
  if (Number.isInteger(mebibytes)) return `${mebibytes} MiB`
  return `${bytes.toLocaleString()} bytes`
}

export async function uploadSources(
  files: readonly File[],
  kind: MediaKind,
  {
    context,
    policy,
    session: previous,
    onProgress,
    persistProgress,
    signal: callerSignal,
  }: UploadSourcesOptions,
): Promise<UploadCompleteResponse> {
  const signal = requestScopeSignal(
    context.userId,
    context.shopId,
    callerSignal,
  )
  signal?.throwIfAborted()
  const validationError = validateUploadFiles(files, policy)
  if (validationError) throw new Error(validationError)
  if (
    previous &&
    (previous.kind !== kind ||
      previous.sources.length !== files.length ||
      previous.sources.some((source, index) => source.file !== files[index]))
  ) {
    throw new Error('Sources changed')
  }
  if (previous?.result) return previous.result

  let session: UploadSession = previous
    ? {
        ...previous,
        sources: previous.sources.map((source) => ({ ...source })),
      }
    : {
        clientRequestId: crypto.randomUUID(),
        kind,
        uploadId: null,
        receiptId: null,
        recipeId: null,
        phase: 'presigning',
        ratio: null,
        sources: files.map((file) => ({
          file,
          status: 'pending',
          error: null,
          presign: null,
        })),
      }

  async function publish(update: Partial<UploadSession> = {}) {
    session = {
      ...session,
      ...update,
      sources: session.sources.map((source) => ({ ...source })),
    }
    onProgress?.({
      ...session,
      sources: session.sources.map((source) => ({ ...source })),
    })
    try {
      await persistProgress?.(session)
    } catch (error) {
      failures.push({
        error,
        phase: 'local-persistence',
        sourceId: null,
        sourceIndex: null,
      })
      throw error
    }
  }
  function uploadedRatio() {
    return (
      session.sources.filter((source) => source.status === 'uploaded').length /
      files.length
    )
  }
  let phase: 'presign' | 'storage-put' | 'completion' = 'presign'
  const failures: UploadSourcesError['failures'] = []

  async function presignPendingSources(pending: UploadSourceState[]) {
    const sourceIds = pending.flatMap((source) =>
      source.presign ? [source.presign.sourceId] : [],
    )
    await publish({ phase: 'presigning', ratio: uploadedRatio() })
    const presign = await apiFetchJson(
      '/uploads/presign',
      {
        method: 'POST',
        ...context,
        signal,
        body: session.uploadId
          ? {
              uploadId: session.uploadId,
              ...(sourceIds.length === pending.length ? { sourceIds } : {}),
            }
          : {
              clientRequestId: session.clientRequestId,
              kind,
              sources: files.map((file) => ({
                originalFilename: file.name,
                contentType: file.type,
                byteSize: file.size,
              })),
            },
      },
      groupPresignResponseSchema,
    )

    session.uploadId = presign.uploadId
    session.receiptId = presign.receiptId
    session.recipeId = presign.recipeId
    for (const [index, source] of session.sources.entries()) {
      if (source.status === 'uploaded') continue
      const existing = source.presign
      const signedSource = existing
        ? presign.sources.find(
            (signed) => signed.sourceId === existing.sourceId,
          )
        : presign.sources[index]
      if (!signedSource) {
        throw new Error(
          'The server did not provide an upload link for every source.',
        )
      }
      source.presign = signedSource
      source.error = null
      source.status = 'pending'
    }
    await publish({ phase: 'uploading', ratio: uploadedRatio() })
    return presign.method
  }

  async function uploadPendingSources(method: GroupPresignResponse['method']) {
    for (let index = 0; index < session.sources.length; index += 1) {
      const source = session.sources.at(index)
      if (!source) throw new Error('The upload is missing a source.')
      if (source.status === 'uploaded') continue
      session.sources[index] = {
        ...source,
        status: 'uploading',
        error: null,
      }
      await publish({ phase: 'uploading', ratio: uploadedRatio() })
      try {
        if (!source.presign) {
          throw new Error(
            'The server did not provide an upload link for this source.',
          )
        }
        const response = await fetch(source.presign.uploadUrl, {
          method,
          headers: { 'Content-Type': source.file.type },
          body: source.file,
          signal,
        })
        if (!response.ok)
          throw new ApiError('Storage upload failed', response.status)
        session.sources[index] = {
          ...source,
          status: 'uploaded',
          error: null,
        }
      } catch (error) {
        failures.push({
          error,
          phase: 'storage-put',
          sourceIndex: index,
          sourceId: source.presign?.sourceId ?? null,
        })
        session.sources[index] = {
          ...source,
          status: 'failed',
          error: 'Upload failed',
        }
      }
      await publish({ ratio: uploadedRatio() })
    }
  }

  async function completeUpload() {
    const result = await apiFetchJson(
      '/uploads/complete',
      {
        method: 'POST',
        ...context,
        signal,
        body: { uploadId: session.uploadId },
      },
      uploadCompleteResponseSchema,
    )
    if (!result.queued) {
      throw new Error(
        'Your files uploaded, but processing is unavailable. Retry to submit this document.',
      )
    }
    return result
  }

  try {
    const pending = session.sources.filter(
      (source) => source.status !== 'uploaded',
    )
    if (pending.length > 0) {
      const method = await presignPendingSources(pending)
      phase = 'storage-put'
      await uploadPendingSources(method)
    }

    if (session.sources.some((source) => source.status !== 'uploaded')) {
      throw new Error('Upload failed')
    }
    await publish({ phase: 'queueing', ratio: 1 })
    phase = 'completion'
    const result = await completeUpload()
    await publish({ phase: 'done', ratio: 1, result })
    return result
  } catch (error) {
    if (!failures.length)
      failures.push({ error, phase, sourceIndex: null, sourceId: null })
    await publish({ phase: 'failed', ratio: uploadedRatio() }).catch(
      () => undefined,
    )
    throw new UploadSourcesError('Upload failed', session, error, failures)
  }
}
