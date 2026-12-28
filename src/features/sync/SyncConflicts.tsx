import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth, useShopMemberships } from '@/features/auth/auth'
import { runInBackground } from '@/lib/runInBackground'
import { resolveDocumentConflict } from './conflicts'
import { syncDocuments } from './engine'
import {
  abandonBlockedGalleryUpload,
  retryBlockedGalleryUpload,
} from './recipePhotosSync'
import * as store from './store'
import { type LocalDocument, scopeFor } from './types'

function displayText(value: unknown, fallback: string): string {
  if (typeof value === 'string') return value
  if (
    typeof value === 'number' ||
    typeof value === 'boolean' ||
    typeof value === 'bigint'
  ) {
    return String(value)
  }
  return fallback
}

export function SyncConflicts() {
  const { userId, user } = useAuth()
  const { activeShopId } = useShopMemberships(user?.id)
  const [documents, setDocuments] = useState<LocalDocument[]>([])
  const [error, setError] = useState('')
  const scope =
    userId && activeShopId ? scopeFor(userId, activeShopId).key : null
  useEffect(() => {
    let active = true
    const refresh = () => {
      if (!scope) {
        setDocuments([])
        return
      }
      void store
        .documents(scope)
        .then((rows) => {
          if (active) {
            setDocuments(
              rows.filter((row) =>
                Boolean(row.conflicts?.length || row.blockedGallery),
              ),
            )
          }
        })
        .catch(() => {
          if (active) setError('Cannot read saved conflicts.')
        })
    }
    refresh()
    const unsubscribe = store.subscribe(refresh)
    return () => {
      active = false
      unsubscribe()
    }
  }, [scope])
  const visible = documents.filter((row) => row.scope === scope)
  if (!visible.length) return null
  const fieldConflicts = visible.filter((row) => row.conflicts?.length)
  const galleryConflicts = visible.filter((row) => Boolean(row.blockedGallery))
  return (
    <section
      aria-label="Conflicting edits"
      className="relative z-50 border border-semantic-error bg-surface-canvas p-3 text-sm"
    >
      {fieldConflicts.length > 0 && (
        <p role="status">
          Some fields changed while you were editing. Choose which changes to
          keep.
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      {fieldConflicts.flatMap((row) =>
        (row.conflicts ?? []).map((field) => {
          const nameValue = row.data.name ?? row.data.merchantName
          const displayName = displayText(nameValue, row.kind)
          let fieldLabel = field
          if (field === '$deleted') {
            fieldLabel =
              'Deleted elsewhere. Export pending work before accepting if you need a copy.'
          } else if (field.startsWith('$')) {
            fieldLabel = 'Document changes'
          }
          return (
            <div
              key={`${row.key}:${field}`}
              className="my-2 flex flex-wrap items-center gap-3"
            >
              <span>
                {displayName}: {fieldLabel}
              </span>
              {(['local', 'server'] as const).map((choice) => {
                let buttonLabel = 'Use server change'
                if (choice === 'local') {
                  buttonLabel = 'Keep my change'
                } else if (row.remoteDeleted) {
                  buttonLabel = 'Accept deletion'
                }
                return (
                  <button
                    key={choice}
                    type="button"
                    className="underline"
                    disabled={choice === 'local' && row.remoteDeleted}
                    onClick={() => {
                      if (!userId || !activeShopId) return
                      setError('')
                      void resolveDocumentConflict(row.key, field, choice)
                        .then(() =>
                          syncDocuments(scopeFor(userId, activeShopId), {
                            userId,
                            shopId: activeShopId,
                          }),
                        )
                        .catch(() => {
                          setError(
                            'Could not resolve or sync this change. Your saved work is retained.',
                          )
                        })
                    }}
                  >
                    {buttonLabel}
                  </button>
                )
              })}
            </div>
          )
        }),
      )}
      {galleryConflicts.map((row) => {
        const blocked = row.blockedGallery
        if (!blocked) return null
        const recipeName = displayText(row.data.name, 'Recipe')
        const pendingCount = blocked.addPhotoIds.length
        const photoWord = pendingCount === 1 ? 'photo' : 'photos'
        return (
          <div
            key={`${row.key}:gallery`}
            className="my-2 flex flex-wrap items-center gap-3"
          >
            <span>
              {recipeName}: Gallery full ({pendingCount} pending {photoWord}{' '}
              saved on this device).
            </span>
            {blocked.retryError ? (
              <span role="alert" className="text-semantic-error-strong">
                {blocked.retryError}
              </span>
            ) : null}
            <Link to={`/catalog/recipes/${row.id}/edit`} className="underline">
              Make room
            </Link>
            <button
              type="button"
              className="underline"
              onClick={() => {
                if (!userId || !activeShopId) return
                setError('')
                runInBackground(
                  retryBlockedGalleryUpload(
                    scopeFor(userId, activeShopId),
                    row.id,
                    {
                      userId,
                      shopId: activeShopId,
                    },
                  ).then((result) => {
                    if (result.status !== 'synced' && result.message) {
                      setError(result.message)
                    }
                  }),
                )
              }}
            >
              Retry
            </button>
            <button
              type="button"
              className="underline"
              onClick={() => {
                if (!userId || !activeShopId) return
                setError('')
                void abandonBlockedGalleryUpload(
                  scopeFor(userId, activeShopId),
                  row.id,
                  {
                    userId,
                    shopId: activeShopId,
                  },
                ).catch(() => {
                  setError(
                    'Could not abandon pending photo upload. Your saved work is retained.',
                  )
                })
              }}
            >
              Abandon upload
            </button>
          </div>
        )
      })}
    </section>
  )
}
