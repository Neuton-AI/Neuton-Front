import type React from 'react'
export const OrdersSkeleton: React.FC = () => {
  return (
    <div
      role="status"
      aria-label="Loading orders"
      className="flex flex-col gap-3"
    >
      {Array.from({ length: 6 }).map((_, i) => (
        <div
          key={i}
          className="flex h-18.5 items-center gap-3 rounded-card border border-hairline bg-surface-canvas p-3"
          aria-hidden="true"
        >
          <div className="h-11 w-11 shrink-0 rounded-input bg-surface-card animate-pulse" />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <div className="h-4 w-37.5 max-w-[75%] rounded-chip bg-surface-card animate-pulse" />
            <div className="h-3 w-22.5 max-w-[45%] rounded-chip bg-surface-card animate-pulse" />
          </div>
          <div className="h-4.5 w-14 shrink-0 rounded-chip bg-surface-card animate-pulse" />
        </div>
      ))}
    </div>
  )
}
