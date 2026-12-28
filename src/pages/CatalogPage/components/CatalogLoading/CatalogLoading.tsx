import type React from 'react'

interface IPulse {
  className: string
}

const Pulse: React.FC<IPulse> = ({ className }) => {
  return <div className={`animate-pulse bg-surface-canvas ${className}`} />
}

interface ICatalogLoading {
  tab: 'recipes' | 'receipts' | 'inventory'
}

export const CatalogLoading: React.FC<ICatalogLoading> = ({ tab }) => {
  if (tab === 'inventory') {
    return (
      <div className="grid grid-cols-2 gap-x-5 gap-y-3" aria-hidden="true">
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className="flex aspect-square flex-col gap-2 rounded-card bg-surface-card p-3"
          >
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-input bg-surface-canvas" />
            <div className="h-4.5 shrink-0" />
            <Pulse className="h-3 w-20 max-w-full rounded-chip" />
            <Pulse className="h-7 w-15 max-w-full rounded-chip" />
          </div>
        ))}
      </div>
    )
  }
  return (
    <div className="flex flex-col gap-3" aria-hidden="true">
      {Array.from({ length: 4 }).map((_, i) => (
        <div
          key={i}
          className="pressable flex flex-col gap-2 rounded-card bg-surface-card p-4"
        >
          <div className="flex items-start justify-between gap-3">
            <Pulse
              className={
                tab === 'recipes'
                  ? 'h-14 w-50 max-w-[50%] rounded-card'
                  : 'h-6 w-45 max-w-[50%] rounded-card'
              }
            />
            <Pulse
              className={
                tab === 'recipes'
                  ? 'h-6 w-20 shrink-0 rounded-pill'
                  : 'h-5 w-16 shrink-0 rounded-pill'
              }
            />
          </div>
          <div className="flex items-baseline justify-between gap-3">
            <Pulse
              className={
                tab === 'recipes'
                  ? 'h-3 w-30 max-w-[40%] rounded-chip'
                  : 'h-3 w-25 max-w-[40%] rounded-chip'
              }
            />
            <Pulse
              className={
                tab === 'recipes'
                  ? 'h-3 w-20 max-w-[30%] rounded-chip'
                  : 'h-4.5 w-14 shrink-0 rounded-chip'
              }
            />
          </div>
        </div>
      ))}
    </div>
  )
}
