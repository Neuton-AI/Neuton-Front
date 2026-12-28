import { rebaseBody } from './rebaseBody'
import * as store from './store'
import type { DocumentData, LocalDocument, PendingWrite } from './types'

type ConflictChoice = 'local' | 'server'

function resolvedConflictData(
  localData: DocumentData,
  serverData: DocumentData,
  field: string,
  choice: ConflictChoice,
  whole: boolean,
): DocumentData {
  if (choice === 'server' && whole) return serverData
  const data = { ...localData }
  if (choice === 'server') {
    if (Object.hasOwn(serverData, field)) data[field] = serverData[field]
    else Reflect.deleteProperty(data, field)
  }
  return data
}

function rewriteConflictQueue(
  queue: IDBObjectStore,
  pending: PendingWrite[],
  resolution: {
    data: DocumentData
    serverData: DocumentData
    field: string
    choice: ConflictChoice
    discarded: boolean
    baseVersion: number
    revision: number
  },
): number {
  const { data, serverData, field, choice, discarded } = resolution
  let { baseVersion, revision } = resolution
  for (const write of pending) {
    queue.delete(write.key)
    if (discarded) continue
    const body = rebaseBody(write.body, data)
    if (choice === 'server' && field in body) {
      if (field in serverData) body[field] = serverData[field]
      else Reflect.deleteProperty(body, field)
    }
    const id = crypto.randomUUID()
    queue.put({
      ...write,
      key: id,
      id,
      body,
      baseVersion,
      updatedAt: revision,
    })
    baseVersion = revision++
  }
  return revision
}

export async function resolveDocumentConflict(
  key: string,
  field: string,
  choice: ConflictChoice,
) {
  await store.transaction(['documents', 'writes'], async (tx) => {
    const docs = tx.objectStore('documents'),
      queue = tx.objectStore('writes')
    const current = await store.readDocument(docs, key)
    if (
      !current?.conflicts?.includes(field) ||
      !current.serverData ||
      current.serverVersion === undefined
    )
      return
    if (current.remoteDeleted && choice === 'local')
      throw new Error('Export your draft before accepting the deletion.')
    const writes = await store.readPendingWrites(queue, current.scope)
    const pending = writes
      .filter((write) => write.documentKey === key)
      .sort((a, b) => a.updatedAt - b.updatedAt)
    const whole = field.startsWith('$')
    const discarded = whole && choice === 'server'
    const data = resolvedConflictData(
      current.data,
      current.serverData,
      field,
      choice,
      whole,
    )
    const conflicts = whole
      ? []
      : current.conflicts.filter((item) => item !== field)
    let revision = Math.max(
      Date.now(),
      current.updatedAt + 1,
      current.serverVersion + 1,
    )
    revision = rewriteConflictQueue(queue, pending, {
      data,
      serverData: current.serverData,
      field,
      choice,
      discarded,
      baseVersion: current.serverVersion,
      revision,
    })
    docs.put({
      ...current,
      data,
      conflicts,
      remoteDeleted: discarded ? false : current.remoteDeleted,
      deleted: discarded ? Boolean(current.remoteDeleted) : current.deleted,
      updatedAt: discarded ? current.serverVersion : revision - 1,
      syncStatus: discarded ? 'synced' : 'pending-push',
    } satisfies LocalDocument)
  })
  store.changed()
}
