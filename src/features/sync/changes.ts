import { z } from 'zod'
import { kindSchema } from '@/features/sync/responseSchemas'
import { type RequestOptions, refreshDeniedShopAccess } from '@/lib/api'
import { apiFetchJson } from '@/lib/apiResponse'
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

export async function readChanges(
  scope: Scope,
  context: RequestOptions,
  checkpoint?: SyncCheckpoint,
) {
  let page: Page | null = null
  let accessKey = checkpoint?.accessKey
  let cursor = checkpoint?.cursor
  let refreshAll = false
  const documents: DocumentChange[] = []
  for (;;) {
    const result: ChangesResult = await apiFetchJson(
      '/sync/changes',
      {
        ...context,
        method: 'POST',
        body: { cursor, accessKey, page: page ?? undefined },
      },
      changesResponseSchema,
    )
    if (result.status === 'reset') {
      await refreshDeniedShopAccess(true)
      context.signal?.throwIfAborted()
      await store.removeUnreadableDocuments(
        scope.key,
        result.kinds,
        context.signal,
      )
      if (refreshAll) throw new Error('Shop permissions changed during sync')
      documents.length = 0
      page = null
      cursor = undefined
      accessKey = result.accessKey
      refreshAll = true
      continue
    }
    documents.push(...result.documents)
    if (!result.page) {
      return {
        documents,
        refreshAll,
        checkpoint: { cursor: result.cursor, accessKey: result.accessKey },
      }
    }
    page = result.page
    accessKey = result.accessKey
  }
}
