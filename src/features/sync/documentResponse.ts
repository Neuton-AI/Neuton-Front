import { useEffect, useRef, useState } from 'react'
import type { ZodType } from 'zod'
import { ApiError, parseDiagnosticId, type RequestOptions } from '@/lib/api'
import { parseApiResponse } from '@/lib/apiResponse'
import type { ShopId, UserId } from '@/lib/queryTypes'
import { runInBackground } from '@/lib/runInBackground'
import { documentFetch } from './documentsApi'
import { errorsFor } from './errors'
import { subscribe } from './store'
import { scopeFor } from './types'

export async function documentFetchDecoded<T>(
  path: string,
  context: RequestOptions,
  schema: ZodType<T>,
): Promise<T> {
  return parseApiResponse(schema, await documentFetch(path, context))
}

type VerificationFailure = {
  key: string
  message: string
  diagnosticId?: string
}

export function useDocumentVerification(
  kind: 'receipt' | 'recipe',
  userId: UserId,
  shopId: ShopId,
  id: string,
) {
  const scopeKey = userId && shopId ? scopeFor(userId, shopId).key : null
  const key = JSON.stringify([scopeKey, kind, id])
  const pending = useRef(new Set<string>())
  const [localFailure, setLocalFailure] = useState<VerificationFailure>()
  const [syncFailure, setSyncFailure] = useState<VerificationFailure>()

  useEffect(() => {
    if (!scopeKey || !id) return
    let refreshVersion = 0
    const refresh = async () => {
      const version = ++refreshVersion
      const errors = await errorsFor(scopeKey)
      if (version !== refreshVersion) return
      const latest = errors
        .filter(
          (error) =>
            error.documentId === id &&
            error.entity === kind &&
            error.operation === 'verify' &&
            error.savedLocally &&
            error.state === 'unresolved',
        )
        .sort(
          (a, b) =>
            b.revision - a.revision || b.lastOccurrence - a.lastOccurrence,
        )
        .at(0)
      setSyncFailure(
        latest && {
          key,
          message: latest.message,
          diagnosticId: parseDiagnosticId(latest.technical.diagnosticId),
        },
      )
    }
    const onChange = () => {
      runInBackground(refresh())
    }
    const unsubscribe = subscribe(onChange)
    onChange()
    return () => {
      refreshVersion += 1
      unsubscribe()
    }
  }, [id, key, kind, scopeKey])

  async function submitVerification(action: () => Promise<unknown>) {
    if (pending.current.has(key)) return
    pending.current.add(key)
    setLocalFailure(undefined)
    try {
      await action()
    } catch (error) {
      const cause = error instanceof Error ? error.cause : undefined
      const apiError = error instanceof ApiError ? error : cause
      setLocalFailure({
        key,
        message:
          error instanceof Error
            ? error.message
            : `Could not verify the ${kind}.`,
        diagnosticId:
          apiError instanceof ApiError
            ? parseDiagnosticId(apiError.diagnosticId)
            : undefined,
      })
    } finally {
      pending.current.delete(key)
    }
  }

  const failure =
    localFailure?.key === key
      ? localFailure
      : syncFailure?.key === key
        ? syncFailure
        : undefined
  return {
    verifyError: failure?.message ?? null,
    verifyDiagnosticId: failure?.diagnosticId,
    submitVerification,
  }
}
