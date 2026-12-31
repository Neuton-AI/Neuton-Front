import { z } from 'zod'
import { kindSchema } from '@/features/sync/responseSchemas'
import { type RequestOptions, refreshDeniedShopAccess } from '@/lib/api'
import { reportSyncEvent } from '@/lib/telemetry'
import {
  fetchSyncJson,
  SyncReconciliationError,
  syncStorageFailure,
} from './diagnostics'
import * as store from './store'
import type { Kind, Scope } from './types'

const changesResponseSchema = z.union([
  z.looseObject({
    status: z.literal('reset'),
    accessKey: z.string(),
    kinds: z.array(kindSchema),
  }),
  z.looseObject({
    cursor: z.string(),
    accessKey: z.string(),
    status: z.literal('changes'),
    kinds: z.array(kindSchema),
    documents: z.array(
      z.looseObject({
        kind: kindSchema,
        id: z.string(),
        updatedAt: z.number(),
        deleted: z.boolean().optional(),
      }),
    ),
    page: z
      .looseObject({
        through: z.string(),
        after: z.looseObject({
          revision: z.string(),
          kind: kindSchema,
          id: z.string(),
        }),
      })
      .nullable(),
  }),
])

export type DocumentChange = {
  kind: Kind
  id: string
  updatedAt: number
  deleted?: boolean
}
export type SyncCheckpoint = { cursor: string; accessKey: string }
type Page = {
  through: string
  after: { revision: string; kind: Kind; id: string }
}
type ChangesResult =
  | { status: 'reset'; accessKey: string; kinds: Kind[] }
  | (SyncCheckpoint & {
      status: 'changes'
      kinds: Kind[]
      documents: DocumentChange[]
      page: Page | null
    })

const maxResetRetries = 2

export async function readChanges(
  scope: Scope,
  context: RequestOptions,
  checkpoint?: SyncCheckpoint,
) {
  let page: Page | null = null
  let accessKey = checkpoint?.accessKey
  let cursor = checkpoint?.cursor
  let resetCount = 0
  let pageCount = 0
  let documentCount = 0
  const documents: DocumentChange[] = []
  try {
    for (;;) {
      const result: ChangesResult = await fetchSyncJson(
        '/sync/changes',
        {
          ...context,
          method: 'POST',
          body: { cursor, accessKey, page: page ?? undefined },
        },
        changesResponseSchema,
      )
      if (result.status === 'reset') {
        resetCount++
        await refreshDeniedShopAccess(true)
        context.signal?.throwIfAborted()
        await store
          .removeUnreadableDocuments(scope.key, result.kinds, context.signal)
          .catch(syncStorageFailure)
        if (resetCount > maxResetRetries) {
          throw new SyncReconciliationError(
            'Shop permissions changed during sync',
          )
        }
        documents.length = 0
        page = null
        cursor = undefined
        accessKey = result.accessKey
        continue
      }
      pageCount++
      documentCount += result.documents.length
      documents.push(...result.documents)
      if (!result.page) {
        return {
          documents,
          refreshAll: resetCount > 0,
          checkpoint: { cursor: result.cursor, accessKey: result.accessKey },
        }
      }
      page = result.page
      accessKey = result.accessKey
    }
  } finally {
    if (pageCount || resetCount) {
      reportSyncEvent({
        operation: 'browser.sync.changes',
        outcome: 'succeeded',
        owner: 'http',
        reason: 'none',
        syncRunId: context.syncRunId,
        pageCount,
        resetCount,
        documentCount,
      })
    }
  }
}
