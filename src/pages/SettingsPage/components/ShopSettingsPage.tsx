import type React from 'react'
import { BottomNav } from '@/components/BottomNav/BottomNav'
import { ErrorState, InlineNotice, Skeleton } from '@/components/feedback'
import { Layout } from '@/components/Layout/Layout'
import { Button, Field, Input } from '@/components/ui'
import { runInBackground } from '@/lib/runInBackground'
import { DeleteShopDialog } from './DeleteShopDialog'
import { LeaveShopDialog } from './LeaveShopDialog'
import { SettingsSubpageHeader } from './SettingsSubpageHeader'
import { useShopSettingsPage } from './ShopSettingsPage.module'

const AFFIX_WRAPPER =
  'flex h-9.5 items-center rounded-chip border border-hairline bg-surface-canvas px-2.5 transition-colors duration-200 focus-within:border-brand-primary has-[:disabled]:opacity-50'

const AFFIX_INPUT =
  'min-w-0 flex-1 bg-transparent font-mono text-14 font-medium text-surface-dark placeholder:text-ink-muted-soft disabled:cursor-not-allowed'

const AFFIX_TEXT = 'shrink-0 font-mono text-12 font-medium text-ink-muted'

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
    canLeave,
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
    leaveOpen,
    leaveMessage,
    leavePending,
    openLeave,
    closeLeave,
    confirmLeave,
  } = useShopSettingsPage()

  let content: React.ReactNode

  if (!activeShopId) {
    content = (
      <p className="rounded-card border border-hairline bg-surface-card p-4 text-body text-ink-muted">
        Create a shop to configure its settings.
      </p>
    )
  } else if (shopQueryError && !shop) {
    content = (
      <ErrorState
        message={errorMessage ?? 'Could not load shop settings.'}
        onRetry={handleRetry}
      />
    )
  } else if (shopQueryIsLoading && !shop) {
    content = (
      <div role="status" className="flex flex-col gap-4">
        <span className="sr-only">Loading shop settings…</span>
        <Skeleton className="h-30" />
        <Skeleton className="h-50" />
      </div>
    )
  } else {
    content = (
      <div className="flex flex-col gap-6">
        <form
          onSubmit={(event) => {
            runInBackground(save(event))
          }}
          noValidate
          className="flex flex-col gap-5"
        >
          {shopQueryError ? (
            <ErrorState
              message={errorMessage ?? 'Could not load shop settings.'}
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
            className="flex flex-col gap-1.5"
          >
            <h2
              id="store-identity-heading"
              className="px-0.5 text-11 font-semibold uppercase tracking-caps-sm text-ink-muted"
            >
              STORE IDENTITY
            </h2>
            <div className="rounded-panel border border-hairline bg-ink-on-primary px-3.5 py-3">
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
                  onChange={(event) => {
                    handleFieldChange('storeAddress', event.target.value)
                  }}
                />
              </Field>
            </div>
          </section>

          <section
            aria-labelledby="pricing-costing-heading"
            className="flex flex-col gap-1.5"
          >
            <div className="flex items-center justify-between gap-2 px-0.5">
              <h2
                id="pricing-costing-heading"
                className="text-11 font-semibold uppercase tracking-caps-sm text-ink-muted"
              >
                PRICING &amp; COSTING
              </h2>
              <span className="font-mono text-11 font-medium text-ink-muted">
                {currency}
              </span>
            </div>
            <div className="flex flex-col gap-3 rounded-panel border border-hairline bg-ink-on-primary px-3.5 py-3">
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
                    onChange={(event) => {
                      handleFieldChange(
                        'targetProfitMargin',
                        event.target.value,
                      )
                    }}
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
                      onChange={(event) => {
                        handleFieldChange('hourlyLaborCost', event.target.value)
                      }}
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
                      onChange={(event) => {
                        handleFieldChange('deliveryBaseFee', event.target.value)
                      }}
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
            className="flex items-center justify-between gap-3 border-t border-hairline pt-3"
          >
            <div className="flex min-w-0 flex-col gap-0.5">
              <h2
                id="danger-zone-heading"
                className="text-14 font-semibold leading-18 text-surface-dark"
              >
                Delete shop
              </h2>
              <p className="text-12 leading-16 text-ink-muted">
                Permanently remove this shop and data
              </p>
            </div>
            <button
              type="button"
              onClick={openDelete}
              className="pressable flex h-8.5 shrink-0 items-center justify-center rounded-chip border border-semantic-error/30 bg-semantic-error-soft px-3.5 text-13 font-semibold text-semantic-error-strong"
            >
              Delete
            </button>
          </section>
        ) : null}

        {canLeave ? (
          <section
            aria-labelledby="leave-shop-heading"
            className="flex items-center justify-between gap-3 border-t border-hairline pt-3"
          >
            <div className="flex min-w-0 flex-col gap-0.5">
              <h2
                id="leave-shop-heading"
                className="text-14 font-semibold leading-18 text-surface-dark"
              >
                Leave shop
              </h2>
              <p className="text-12 leading-16 text-ink-muted">
                Remove yourself from this shop
              </p>
            </div>
            <button
              type="button"
              onClick={openLeave}
              className="pressable flex h-8.5 shrink-0 items-center justify-center rounded-chip border border-semantic-error/30 bg-semantic-error-soft px-3.5 text-13 font-semibold text-semantic-error-strong"
            >
              Leave
            </button>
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
          onConfirm={() => {
            runInBackground(confirmDelete())
          }}
          onCancel={closeDelete}
        />

        <LeaveShopDialog
          open={leaveOpen}
          shopName={shopName}
          message={leaveMessage}
          pending={leavePending}
          onConfirm={() => {
            runInBackground(confirmLeave())
          }}
          onCancel={closeLeave}
        />
      </div>
    )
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
  )
}
