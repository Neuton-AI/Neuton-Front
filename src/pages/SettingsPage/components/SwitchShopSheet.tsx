import { IconCheck, IconClose, IconPlus, IconStore } from '@/components/icons'
import type { CreateShopBody } from '@/features/shops/shopsApi'
import type { ShopMembership } from '@/features/shops/types'
import { CreateShopForm } from './CreateShopForm/CreateShopForm'
import { buildShopSubtitle, useSwitchShopSheet } from './SwitchShopSheet.module'

export interface SwitchShopSheetProps {
  open: boolean
  memberships: ShopMembership[]
  activeShopId: string | null
  activePlanLabel?: string | null
  creating?: boolean
  onSelectShop: (shopId: string, name: string) => void
  onCreateShop: (body: CreateShopBody) => void
  onClose: () => void
}

export function SwitchShopSheet({
  open,
  memberships,
  activeShopId,
  activePlanLabel,
  creating = false,
  onSelectShop,
  onCreateShop,
  onClose,
}: SwitchShopSheetProps) {
  const {
    sheetRef,
    titleId,
    rendered,
    exiting,
    requestClose,
    finishExit,
    showCreateForm,
    openCreateForm,
    closeCreateForm,
    handleSelectShop,
  } = useSwitchShopSheet({
    open,
    activeShopId,
    onSelectShop,
    onClose,
  })

  if (!rendered) return null

  return (
    <div
      className={`fixed inset-0 z-50 flex items-end justify-center ${exiting ? 'pointer-events-none' : ''}`}
      aria-hidden={exiting || undefined}
    >
      <div
        data-testid="switch-shop-scrim"
        aria-hidden="true"
        onClick={() => {
          requestClose()
        }}
        data-exiting={exiting ? 'true' : undefined}
        className="overlay-scrim absolute inset-0 bg-surface-dark/45 animate-fade-in"
      />
      <div
        ref={sheetRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        data-exiting={exiting ? 'true' : undefined}
        onTransitionEnd={finishExit}
        className="sheet relative flex max-h-[88dvh] w-full max-w-shell flex-col rounded-t-sheet bg-surface-canvas pb-[max(var(--safe-bottom),20px)] shadow-sheet animate-sheet-in focus:outline-none"
      >
        <div
          className="flex shrink-0 justify-center pb-2 pt-3"
          aria-hidden="true"
        >
          <span className="h-1 w-10 rounded-full bg-hairline" />
        </div>

        <div className="flex shrink-0 items-center justify-between gap-3 px-4 pb-3">
          <div className="flex min-w-0 flex-col gap-0.5">
            <h2
              id={titleId}
              className="font-display text-26 font-semibold leading-30 text-surface-dark"
            >
              Switch shop
            </h2>
            <p className="text-12 leading-16 text-ink-muted">
              Choose an active workspace or create a new one
            </p>
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={() => {
              requestClose()
            }}
            className="pressable flex size-8 shrink-0 items-center justify-center rounded-pill bg-surface-card text-surface-dark"
          >
            <IconClose className="size-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-2">
          <div className="flex flex-col gap-2.5">
            {memberships.map((membership) => {
              const { shopId, shops } = membership
              const isActive = shopId === activeShopId
              const subtitle = buildShopSubtitle(
                membership,
                isActive,
                activePlanLabel,
              )
              const rowSurface = isActive
                ? 'bg-surface-dark text-ink-on-dark'
                : 'border border-hairline bg-ink-on-primary text-surface-dark'
              const iconSurface = isActive
                ? 'bg-surface-dark-elevated text-brand-primary'
                : 'bg-surface-soft text-ink-muted'
              const subtitleTone = isActive
                ? 'text-ink-on-dark-soft'
                : 'text-ink-muted'

              return (
                <button
                  key={shopId}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => {
                    handleSelectShop(shopId, shops.name)
                  }}
                  className={`pressable flex w-full items-center gap-3 rounded-panel px-3.5 py-3 text-left ${rowSurface}`}
                >
                  <span
                    aria-hidden="true"
                    className={`grid size-9 shrink-0 place-items-center rounded-control ${iconSurface}`}
                  >
                    <IconStore className="size-4.5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-display text-20 font-semibold leading-22">
                      {shops.name}
                    </span>
                    <span
                      className={`block truncate text-12 leading-16 ${subtitleTone}`}
                    >
                      {subtitle}
                    </span>
                  </span>
                  {isActive ? (
                    <span
                      aria-hidden="true"
                      className="grid size-6 shrink-0 place-items-center rounded-pill bg-brand-primary text-ink-on-primary"
                    >
                      <IconCheck className="size-3.5" />
                    </span>
                  ) : null}
                </button>
              )
            })}
          </div>

          {showCreateForm ? (
            <div className="mt-3 flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <p className="eyebrow">Create a new shop</p>
                <button
                  type="button"
                  disabled={creating}
                  onClick={closeCreateForm}
                  className="text-label font-medium text-ink-muted hover:text-ink disabled:opacity-50"
                >
                  Cancel
                </button>
              </div>
              <CreateShopForm
                busy={creating}
                description={null}
                onSubmit={onCreateShop}
              />
            </div>
          ) : (
            <button
              type="button"
              onClick={openCreateForm}
              className="pressable mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-control border border-dashed border-brand-primary bg-brand-primary/5 px-4 text-14 font-semibold text-brand-primary transition-colors hover:bg-brand-primary/10"
            >
              <IconPlus className="size-4 text-brand-primary" />
              <span>Create a new shop</span>
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
