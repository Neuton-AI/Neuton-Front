import { IconCheck, IconClose, IconPlus, IconStore } from "@/components/icons";
import type { CreateShopBody } from "@/features/shops/shopsApi";
import type { ShopMembership } from "@/features/shops/types";
import { CreateShopForm } from "./CreateShopForm/CreateShopForm";
import { buildShopSubtitle, useSwitchShopSheet } from "./SwitchShopSheet.module";

export interface SwitchShopSheetProps {
  open: boolean;
  memberships: ShopMembership[];
  activeShopId: string | null;
  activePlanLabel?: string | null;
  creating?: boolean;
  onSelectShop: (shopId: string, name: string) => void;
  onCreateShop: (body: CreateShopBody) => void;
  onClose: () => void;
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
    showCreateForm,
    openCreateForm,
    closeCreateForm,
    handleSelectShop,
  } = useSwitchShopSheet({
    open,
    activeShopId,
    onSelectShop,
    onClose,
  });

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center">
      <div
        data-testid="switch-shop-scrim"
        aria-hidden="true"
        onClick={onClose}
        className="absolute inset-0 bg-surface-dark/45 animate-fade-in"
      />
      <div
        ref={sheetRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="sheet relative flex max-h-[88dvh] w-full max-w-shell flex-col rounded-t-sheet bg-surface-canvas pb-[max(var(--safe-bottom),20px)] shadow-sheet animate-sheet-in focus:outline-none"
      >
        <div className="flex shrink-0 justify-center pb-2 pt-3" aria-hidden="true">
          <span className="h-1 w-10 rounded-full bg-hairline" />
        </div>

        <div className="flex shrink-0 items-center justify-between gap-3 px-5 pb-3">
          <h2 id={titleId} className="font-display text-24 font-semibold leading-tight text-ink">
            Switch shop
          </h2>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="pressable flex size-9 shrink-0 items-center justify-center rounded-pill bg-surface-card text-ink"
          >
            <IconClose className="size-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-2">
          <div className="flex flex-col gap-2">
            {memberships.map((membership) => {
              const { shopId, shops } = membership;
              const isActive = shopId === activeShopId;
              const subtitle = buildShopSubtitle(membership, isActive, activePlanLabel);
              const rowSurface = isActive
                ? "bg-surface-dark text-ink-on-dark"
                : "border border-hairline bg-surface-card text-ink";
              const iconSurface = isActive
                ? "bg-surface-dark-elevated text-brand-primary"
                : "bg-surface-cream-strong text-brand-primary-active";
              const subtitleTone = isActive ? "text-ink-on-dark-soft" : "text-ink-muted";

              return (
                <button
                  key={shopId}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => handleSelectShop(shopId, shops.name)}
                  className={`pressable flex w-full items-center gap-3 rounded-card p-3.5 text-left ${rowSurface}`}
                >
                  <span
                    aria-hidden="true"
                    className={`grid size-10 shrink-0 place-items-center rounded-input ${iconSurface}`}
                  >
                    <IconStore className="size-5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-body font-semibold">{shops.name}</span>
                    <span className={`block truncate text-label ${subtitleTone}`}>{subtitle}</span>
                  </span>
                  {isActive ? (
                    <span
                      aria-hidden="true"
                      className="grid size-6 shrink-0 place-items-center rounded-pill bg-brand-primary/20 text-brand-primary"
                    >
                      <IconCheck className="size-4" />
                    </span>
                  ) : null}
                </button>
              );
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
              className="pressable mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-card border border-dashed border-neutral-line-strong bg-transparent px-4 py-3 text-body font-medium text-ink transition-colors hover:bg-surface-soft"
            >
              <IconPlus className="size-4.5 text-brand-primary-active" />
              <span>Create a new shop</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
