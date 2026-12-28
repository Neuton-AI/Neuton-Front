import type React from 'react'
import { isInventoryEnabled } from '@/lib/featureFlags'

type Tab = 'recipes' | 'receipts' | 'inventory'

const TABS: { key: Tab; label: string }[] = [
  { key: 'recipes', label: 'Recipes' },
  { key: 'receipts', label: 'Receipts' },
  { key: 'inventory', label: 'Inventory' },
]

interface ICatalogTabs {
  tab: Tab
  onSelect: (tab: Tab) => void
  className?: string
}

export const CatalogTabs: React.FC<ICatalogTabs> = ({
  tab,
  onSelect,
  className = 'mt-4',
}) => {
  const visibleTabs = isInventoryEnabled()
    ? TABS
    : TABS.filter((item) => item.key !== 'inventory')

  const onKeyDown = (
    event: React.KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) => {
    const last = visibleTabs.length - 1
    let next: number
    if (event.key === 'ArrowRight') next = index === last ? 0 : index + 1
    else if (event.key === 'ArrowLeft') next = index === 0 ? last : index - 1
    else if (event.key === 'Home') next = 0
    else if (event.key === 'End') next = last
    else return

    const nextTab = visibleTabs.at(next)
    if (!nextTab) return
    event.preventDefault()
    onSelect(nextTab.key)
    const tabs =
      event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>(
        '[role="tab"]',
      )
    tabs?.[next]?.focus()
  }

  return (
    <div
      role="tablist"
      aria-label="Catalog section"
      className={`mx-4 flex gap-1 rounded-card border border-hairline bg-surface-soft p-1 ${className}`}
    >
      {visibleTabs.map(({ key, label }, index) => (
        <button
          key={key}
          id={`catalog-tab-${key}`}
          role="tab"
          aria-selected={tab === key}
          aria-controls="catalog-panel"
          tabIndex={tab === key ? 0 : -1}
          type="button"
          onClick={() => {
            onSelect(key)
          }}
          onKeyDown={(event) => {
            onKeyDown(event, index)
          }}
          className={`pressable flex min-w-0 flex-1 items-center justify-center rounded-input px-3.5 py-2 text-center text-sm font-medium leading-1.4 transition-colors duration-200 ${
            tab === key ? 'bg-surface-card text-ink' : 'text-ink-muted'
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  )
}
