import { InlineNotice } from '@/components/feedback'
import { Button } from '@/components/ui'
import { useBillingPortal } from '@/features/billing/portal'
import { formatUsageReset, type PortalOptions } from '@/features/billing/usage'
import { runInBackground } from '@/lib/runInBackground'

export function BillingPortal({
  userId,
  shopId,
  timezone,
  paid,
  options,
}: {
  userId: string
  shopId: string
  timezone?: string
  paid: boolean
  options: PortalOptions
}) {
  const { open, pending, failed } = useBillingPortal(userId, shopId)
  const cancellation =
    options.cancellationAt && formatUsageReset(options.cancellationAt, timezone)
  const paymentDeadline =
    options.paymentReviewAt &&
    formatUsageReset(options.paymentReviewAt, timezone)

  return (
    <section
      aria-labelledby="billing-portal-heading"
      className="grid gap-3 rounded-card border border-hairline bg-surface-card px-4 py-3"
    >
      <div>
        <h3
          id="billing-portal-heading"
          className="text-body font-semibold text-ink"
        >
          Billing
        </h3>
        <p className="text-body text-ink-muted">
          View invoices, update payment details, or cancel your subscription in
          Paddle.
        </p>
      </div>
      {paid && cancellation && (
        <InlineNotice tone="info">
          Your paid plan ends {cancellation}.
        </InlineNotice>
      )}
      {paymentDeadline && (
        <InlineNotice tone="error">
          {paid
            ? `Your renewal payment failed. Update your payment method by ${paymentDeadline} to resolve the overdue renewal.`
            : `Your grace period ended ${paymentDeadline}. Your shop is on Free until Paddle confirms payment.`}
        </InlineNotice>
      )}
      {failed && (
        <div role="alert">
          <InlineNotice tone="error">
            Could not open the Paddle billing portal. Try again.
          </InlineNotice>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          variant="secondary"
          disabled={Boolean(pending)}
          loading={pending === 'overview'}
          onClick={() => {
            runInBackground(open('overview'))
          }}
        >
          Open Paddle billing portal
        </Button>
        {paymentDeadline && (
          <Button
            disabled={Boolean(pending)}
            loading={pending === 'payment'}
            onClick={() => {
              runInBackground(open('payment'))
            }}
          >
            Update payment method
          </Button>
        )}
      </div>
    </section>
  )
}
