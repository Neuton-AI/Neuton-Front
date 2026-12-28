import { ConfirmDialog } from '@/components/ConfirmDialog/ConfirmDialog'
import { InlineNotice } from '@/components/feedback'
import { Button } from '@/components/ui'
import { subscriptionCatalog } from '@/features/billing/catalog'
import { useTeamUpgrade } from '@/features/billing/upgrade'
import { formatUsageReset, type UpgradeOptions } from '@/features/billing/usage'
import { runInBackground } from '@/lib/runInBackground'

const dollars = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
})

export function TeamUpgrade({
  userId,
  shopId,
  timezone,
  options,
  refresh,
}: {
  userId: string
  shopId: string
  timezone?: string
  options: UpgradeOptions
  refresh: () => Promise<unknown>
}) {
  const { quote, busy, notice, run, dismiss } = useTeamUpgrade(
    userId,
    shopId,
    refresh,
  )
  const renewal = quote && formatUsageReset(quote.renewsAt, timezone)
  const pending = options.status === 'confirming'

  return (
    <section
      aria-labelledby="team-upgrade-heading"
      className="grid gap-3 rounded-card border border-hairline bg-surface-card px-4 py-3"
    >
      <div>
        <h3
          id="team-upgrade-heading"
          className="text-body font-semibold text-ink"
        >
          Upgrade to Team
        </h3>
        <p className="text-body text-ink-muted">
          {subscriptionCatalog.team.description}
        </p>
      </div>
      {pending && (
        <InlineNotice tone="info">
          Verifying your upgrade payment with Paddle.
        </InlineNotice>
      )}
      {options.status === 'declined' && (
        <InlineNotice tone="error">
          Paddle declined the upgrade payment. Your shop is still on Solo.
          Update your payment method in Billing before trying again.
        </InlineNotice>
      )}
      {notice && (
        <div role="alert">
          <InlineNotice tone="error">{notice}</InlineNotice>
        </div>
      )}
      {options.available && (
        <Button
          variant="secondary"
          loading={busy && !quote}
          className="justify-self-start"
          onClick={() => {
            runInBackground(run())
          }}
        >
          Preview Team upgrade
        </Button>
      )}
      {quote && (
        <ConfirmDialog
          open={!pending}
          variant="standard"
          title="Upgrade to Team?"
          confirmLabel="Confirm upgrade"
          description="Paddle will charge your saved payment method. Team limits apply once the payment is confirmed."
          pending={busy}
          onCancel={dismiss}
          onConfirm={() => {
            runInBackground(run(quote.id))
          }}
          feedback={
            <dl className="grid gap-2 rounded-card border border-hairline bg-surface-card p-3 text-body text-ink">
              <div className="flex justify-between gap-3">
                <dt>Prorated charge today</dt>
                <dd className="font-semibold">
                  {dollars.format(quote.dueNow / 100)}
                </dd>
              </div>
              {quote.nextTotal !== quote.recurringTotal && (
                <div className="flex justify-between gap-3">
                  <dt>Next renewal</dt>
                  <dd className="font-semibold">
                    {dollars.format(quote.nextTotal / 100)}
                  </dd>
                </div>
              )}
              <div className="flex justify-between gap-3">
                <dt>Monthly total</dt>
                <dd className="font-semibold">
                  {dollars.format(quote.recurringTotal / 100)}
                </dd>
              </div>
              <div className="text-label text-ink-muted">
                <dt className="sr-only">Currency, taxes and renewal</dt>
                <dd>
                  USD, including applicable tax.{' '}
                  {renewal && `Next renewal ${renewal}.`}
                </dd>
              </div>
            </dl>
          }
        />
      )}
    </section>
  )
}
