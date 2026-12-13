import type React from "react";
import { BottomNav } from "@/components/BottomNav/BottomNav";
import { ErrorState, InlineNotice, Skeleton } from "@/components/feedback";
import { Layout } from "@/components/Layout/Layout";
import { Button, Field, Input } from "@/components/ui";
import { DeleteShopDialog } from "./DeleteShopDialog";
import { SettingsSubpageHeader } from "./SettingsSubpageHeader";
import { useShopSettingsPage } from "./ShopSettingsPage.module";

const AFFIX_WRAPPER =
  "flex h-10 items-center rounded-input border border-hairline bg-surface-canvas px-3 transition-colors duration-200 focus-within:border-brand-primary has-[:disabled]:opacity-50";

const AFFIX_INPUT =
  "min-w-0 flex-1 bg-transparent text-body text-ink placeholder:text-ink-muted-soft disabled:cursor-not-allowed";

const AFFIX_TEXT = "shrink-0 text-label font-medium text-ink-muted";

export const ShopSettingsPage: React.FC = () => {
  const {
    activeShopId,
    headingRef,
    subtitle,
    shop,
    shopName,
    currency,
    currencySymbol,
    canEditSettings,
    canDelete,
    formValues,
    handleFieldChange,
    notice,
    save,
    updateShopPending,
    shopQueryError,
    errorMessage,
    handleRetry,
    shopQueryIsLoading,
    deleteOpen,
    typedName,
    setTypedName,
    deleteMessage,
    confirmDeleteDisabled,
    deletePending,
    openDelete,
    closeDelete,
    confirmDelete,
  } = useShopSettingsPage();

  let content: React.ReactNode;

  if (!activeShopId) {
    content = (
      <p className="rounded-card border border-hairline bg-surface-card p-4 text-body text-ink-muted">
        Create a shop to configure its settings.
      </p>
    );
  } else if (shopQueryError && !shop) {
    content = (
      <ErrorState
        message={errorMessage ?? "Could not load shop settings."}
        onRetry={handleRetry}
      />
    );
  } else if (shopQueryIsLoading && !shop) {
    content = (
      <div role="status" className="flex flex-col gap-4">
        <span className="sr-only">Loading shop settings…</span>
        <Skeleton className="h-30" />
        <Skeleton className="h-50" />
      </div>
    );
  } else {
    content = (
      <div className="flex flex-col gap-6">
        <form onSubmit={save} noValidate className="flex flex-col gap-5">
          {shopQueryError ? (
            <ErrorState
              message={errorMessage ?? "Could not load shop settings."}
              onRetry={handleRetry}
            />
          ) : null}

          {!canEditSettings ? (
            <InlineNotice tone="info">
              Only the shop owner can change these settings.
            </InlineNotice>
          ) : null}

          <section
            aria-labelledby="store-identity-heading"
            className="flex flex-col gap-2"
          >
            <h2 id="store-identity-heading" className="eyebrow">
              STORE IDENTITY
            </h2>
            <div className="rounded-card border border-hairline bg-surface-card p-4">
              <Field
                label="Store address"
                htmlFor="shop-address"
                hint="Origin point for delivery distance calculations."
              >
                <Input
                  id="shop-address"
                  dense
                  maxLength={300}
                  placeholder="18 Market Street, Riverside"
                  value={formValues.storeAddress}
                  disabled={!canEditSettings}
                  onChange={(event) =>
                    handleFieldChange("storeAddress", event.target.value)
                  }
                />
              </Field>
            </div>
          </section>

          <section
            aria-labelledby="pricing-costing-heading"
            className="flex flex-col gap-2"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 id="pricing-costing-heading" className="eyebrow">
                PRICING &amp; COSTING
              </h2>
              <span className="text-label font-medium text-ink-muted">
                {currency}
              </span>
            </div>
            <div className="flex flex-col gap-4 rounded-card border border-hairline bg-surface-card p-4">
              <Field
                label="Target profit margin"
                htmlFor="shop-margin"
                hint="Default margin used to auto-calculate retail prices."
              >
                <div className={AFFIX_WRAPPER}>
                  <input
                    id="shop-margin"
                    type="number"
                    inputMode="decimal"
                    min={0}
                    max={999}
                    step={0.5}
                    value={formValues.targetProfitMargin}
                    disabled={!canEditSettings}
                    onChange={(event) =>
                      handleFieldChange("targetProfitMargin", event.target.value)
                    }
                    className={AFFIX_INPUT}
                  />
                  <span aria-hidden="true" className={`${AFFIX_TEXT} pl-1.5`}>
                    %
                  </span>
                </div>
              </Field>

              <div className="grid grid-cols-1 gap-3 xs:grid-cols-2">
                <Field
                  label="Hourly labor cost"
                  htmlFor="shop-labor"
                  hint="Prep time cost."
                >
                  <div className={AFFIX_WRAPPER}>
                    <span aria-hidden="true" className={`${AFFIX_TEXT} pr-1`}>
                      {currencySymbol}
                    </span>
                    <input
                      id="shop-labor"
                      type="number"
                      inputMode="decimal"
                      min={0}
                      step={0.25}
                      value={formValues.hourlyLaborCost}
                      disabled={!canEditSettings}
                      onChange={(event) =>
                        handleFieldChange("hourlyLaborCost", event.target.value)
                      }
                      className={AFFIX_INPUT}
                    />
                    <span aria-hidden="true" className={`${AFFIX_TEXT} pl-1`}>
                      /hr
                    </span>
                  </div>
                </Field>

                <Field
                  label="Default delivery fee"
                  htmlFor="shop-base-fee"
                  hint="Editable per order."
                >
                  <div className={AFFIX_WRAPPER}>
                    <span aria-hidden="true" className={`${AFFIX_TEXT} pr-1`}>
                      {currencySymbol}
                    </span>
                    <input
                      id="shop-base-fee"
                      type="number"
                      inputMode="decimal"
                      required
                      min={0}
                      max={100_000}
                      step={0.01}
                      value={formValues.deliveryBaseFee}
                      disabled={!canEditSettings}
                      onChange={(event) =>
                        handleFieldChange("deliveryBaseFee", event.target.value)
                      }
                      className={AFFIX_INPUT}
                    />
                    <span aria-hidden="true" className={`${AFFIX_TEXT} pl-1`}>
                      flat
                    </span>
                  </div>
                </Field>
              </div>
            </div>
          </section>

          {notice ? (
            <InlineNotice tone={notice.tone}>{notice.message}</InlineNotice>
          ) : null}

          {canEditSettings ? (
            <Button
              type="submit"
              size="md"
              radius="input"
              block
              loading={updateShopPending}
            >
              Save changes
            </Button>
          ) : null}
        </form>

        {canDelete ? (
          <section
            aria-labelledby="danger-zone-heading"
            className="flex items-center justify-between gap-4 border-t border-hairline pt-6"
          >
            <div className="flex min-w-0 flex-col gap-0.5">
              <h2
                id="danger-zone-heading"
                className="text-body font-semibold text-ink"
              >
                Delete shop
              </h2>
              <p className="text-label text-ink-muted">
                Permanently remove this shop and data
              </p>
            </div>
            <Button
              type="button"
              variant="danger"
              size="sm"
              radius="input"
              className="shrink-0"
              onClick={openDelete}
            >
              Delete
            </Button>
          </section>
        ) : null}

        <DeleteShopDialog
          open={deleteOpen}
          shopName={shopName}
          typedName={typedName}
          message={deleteMessage}
          pending={deletePending}
          confirmDisabled={confirmDeleteDisabled}
          onTypedName={setTypedName}
          onConfirm={() => void confirmDelete()}
          onCancel={closeDelete}
        />
      </div>
    );
  }

  return (
    <Layout
      className="shell"
      mainContent={
        <main className="flex flex-1 flex-col gap-5 px-4 pb-32 pt-[calc(var(--safe-top)+26px)]">
          <SettingsSubpageHeader
            title="Shop & pricing"
            subtitle={subtitle}
            headingRef={headingRef}
          />
          {content}
        </main>
      }
      footer={<BottomNav />}
    />
  );
};
