import { Link } from 'react-router-dom'
import { ErrorState, InlineNotice, Skeleton } from '@/components/feedback'
import { Button } from '@/components/ui'
import {
  billingTerms,
  paddleRefundPolicyUrl,
  planPriceLabel,
  subscriptionCatalog,
} from '@/features/billing/catalog'
import {
  type Capacity,
  formatUsageReset,
  useShopUsage,
} from '@/features/billing/usage'
import { runInBackground } from '@/lib/runInBackground'
import { BillingPortal } from './BillingPortal'
import { PaidCheckout } from './PaidCheckout'
import { SoloDowngrade } from './SoloDowngrade'
import { TeamUpgrade } from './TeamUpgrade'

const planNames = { free: 'Free', solo: 'Solo', team: 'Team' } as const

function UsageRow({
  label,
  capacity,
  reset,
}: {
  label: string
  capacity: Capacity
  reset?: string | null
}) {
  const { used, reserved, limit } = capacity
  const occupied = used + reserved
  let limitLabel: string | null = null
  if (occupied > limit) {
    limitLabel = 'Over limit'
  } else if (occupied === limit) {
    limitLabel = 'At limit'
  }
  const description = `${used} of ${limit} used${reserved ? `, ${reserved} reserved` : ''}`

  return (
    <li className="flex flex-col gap-1.5 py-2.5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <span className="text-14 font-medium leading-18 text-ink">{label}</span>
        <span className="font-mono text-13 font-medium leading-18 text-ink">
          {used} / {limit}
        </span>
      </div>
      <meter
        className="sr-only"
        aria-label={label}
        aria-valuetext={description}
        max={limit}
        value={Math.min(occupied, limit)}
      />
      <div
        aria-hidden="true"
        className="h-1.75 overflow-hidden rounded-pill bg-surface-card"
      >
        <div
          className={`h-full rounded-pill ${limitLabel ? 'bg-ink' : 'bg-brand-primary'}`}
          style={{ width: `${Math.min(100, (occupied / limit) * 100)}%` }}
        />
      </div>
      <div className="flex flex-wrap gap-x-3 gap-y-1 text-12 leading-16 text-ink-muted">
        {reserved > 0 && <span>{reserved} reserved</span>}
        {limitLabel && (
          <span className="font-semibold text-ink">{limitLabel}</span>
        )}
        {reset && <span>Resets {reset}</span>}
      </div>
    </li>
  )
}

export function PlanUsage({
  userId,
  shopId,
  timezone,
  canArchive,
  email,
}: {
  userId: string
  shopId: string
  timezone: string | undefined
  canArchive: boolean
  email?: string
}) {
  const query = useShopUsage(userId, shopId)
  const usage = query.data

  return (
    <section
      aria-labelledby="plan-usage-heading"
      className="flex flex-col gap-3.5"
    >
      <div className="rounded-panel border border-hairline bg-surface-canvas p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-col gap-0.5">
            <h2
              id="plan-usage-heading"
              className="text-11 font-semibold uppercase tracking-caps text-ink-muted"
            >
              Current plan
            </h2>
            {usage && (
              <p className="font-display text-26 font-semibold leading-28 text-ink">
                {planNames[usage.plan]}
              </p>
            )}
          </div>
          {usage && (
            <span className="shrink-0 rounded-pill bg-surface-card px-2.5 py-1 font-mono text-13 font-semibold text-ink">
              {planPriceLabel(usage.plan)}
            </span>
          )}
        </div>
        {usage && (
          <p className="mt-1 text-12 leading-16 text-ink-muted">
            {subscriptionCatalog[usage.plan].description}
          </p>
        )}
        {!usage && query.isPending && (
          <div
            role="status"
            aria-busy="true"
            aria-label="Loading plan usage"
            className="mt-3 grid gap-3"
          >
            <Skeleton className="h-12" />
            <Skeleton className="h-12" />
          </div>
        )}
        {query.isError && (
          <ErrorState
            message={
              usage
                ? 'Could not refresh usage. Showing the last known totals.'
                : 'Could not load plan usage.'
            }
            onRetry={() => {
              runInBackground(query.refetch())
            }}
          />
        )}
        {usage && (
          <>
            <ul
              className="mt-2.5 divide-y divide-hairline-soft border-t border-hairline-soft"
              aria-label="Capacity limits"
            >
              <UsageRow label="Recipes" capacity={usage.recipes} />
              <UsageRow
                label="Receipts this month"
                capacity={usage.receipts}
                reset={formatUsageReset(usage.receipts.resetsAt, timezone)}
              />
            </ul>
            <div className="mt-2">
              <Button
                variant="secondary"
                size="sm"
                loading={query.isFetching}
                onClick={() => {
                  runInBackground(query.refetch())
                }}
              >
                Refresh usage
              </Button>
            </div>
          </>
        )}
      </div>
      {usage?.canManageBilling && usage.checkout && usage.plan === 'free' && (
        <PaidCheckout
          key={`checkout/${userId}/${shopId}`}
          userId={userId}
          shopId={shopId}
          email={email}
          options={usage.checkout}
          refresh={() => query.refetch()}
        />
      )}
      {usage?.canManageBilling && usage.upgrade && (
        <TeamUpgrade
          key={`upgrade/${userId}/${shopId}`}
          userId={userId}
          shopId={shopId}
          timezone={timezone}
          options={usage.upgrade}
          refresh={() => query.refetch()}
        />
      )}
      {usage?.canManageBilling && usage.downgrade && (
        <SoloDowngrade
          key={`downgrade/${userId}/${shopId}`}
          userId={userId}
          shopId={shopId}
          timezone={timezone}
          options={usage.downgrade}
          refresh={() => query.refetch()}
        />
      )}
      {usage?.canManageBilling && usage.portal && (
        <BillingPortal
          key={`portal/${userId}/${shopId}`}
          userId={userId}
          shopId={shopId}
          timezone={timezone}
          paid={usage.plan !== 'free'}
          options={usage.portal}
        />
      )}
      {usage?.canManageBilling && (
        <div className="grid gap-2 text-label text-ink-muted">
          <ul className="grid gap-1" aria-label="Tax treatment">
            <li>{billingTerms.exclusive}</li>
            <li>{billingTerms.inclusive}</li>
            <li>{billingTerms.total}</li>
          </ul>
          <a
            href={paddleRefundPolicyUrl}
            target="_blank"
            rel="noreferrer"
            className="w-fit font-semibold text-ink underline"
          >
            Paddle refund policy
          </a>
        </div>
      )}
      {usage && !usage.canManageBilling && (
        <InlineNotice tone="info">
          Ask the shop owner about plan changes.
        </InlineNotice>
      )}
      {usage &&
        canArchive &&
        usage.recipes.used + usage.recipes.reserved >= usage.recipes.limit && (
          <InlineNotice tone="info">
            Archive a recipe to free a slot.{' '}
            <Link to="/catalog" className="font-semibold underline">
              View recipes
            </Link>
          </InlineNotice>
        )}
    </section>
  )
}
