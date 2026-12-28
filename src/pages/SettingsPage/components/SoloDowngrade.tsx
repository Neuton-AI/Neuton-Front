import { useState } from 'react'
import { ConfirmDialog } from '@/components/ConfirmDialog/ConfirmDialog'
import { InlineNotice } from '@/components/feedback'
import { Button } from '@/components/ui'
import { subscriptionCatalog } from '@/features/billing/catalog'
import { useSoloDowngrade } from '@/features/billing/downgrade'
import {
  type DowngradeOptions,
  formatUsageReset,
} from '@/features/billing/usage'

export function SoloDowngrade({
  userId,
  shopId,
  timezone,
  options,
  refresh,
}: {
  userId: string
  shopId: string
  timezone?: string
  options: DowngradeOptions
  refresh: () => Promise<unknown>
}) {
  const [confirmedDate, setConfirmedDate] = useState<string | null>(null)
  const submit = useSoloDowngrade(userId, shopId, async () => {
    setConfirmedDate(null)
    await refresh()
  })
  const { status, effectiveAt } = options
  const date = formatUsageReset(effectiveAt, timezone)
  const maySchedule = status === 'available' || status === 'failed'
  const open = maySchedule && confirmedDate === effectiveAt
  const renewal = date ? `on ${date}` : 'at your next renewal'

  return (
    <section
      aria-labelledby="solo-downgrade-heading"
      className="grid gap-3 rounded-card border border-hairline bg-surface-card px-4 py-3"
    >
      <div>
        <h3
          id="solo-downgrade-heading"
          className="text-body font-semibold text-ink"
        >
          Switch to Solo
        </h3>
        <p className="text-body text-ink-muted">
          {subscriptionCatalog.solo.description}
        </p>
      </div>
      <div className="empty:hidden">
        {status === 'scheduled' && (
          <InlineNotice tone="info">
            Your shop switches to Solo {renewal}. Team limits apply through the
            paid period.
          </InlineNotice>
        )}
        {status === 'confirming' && (
          <InlineNotice tone="info">
            Checking the next renewal with Paddle.
          </InlineNotice>
        )}
        {status === 'renewing' && (
          <InlineNotice tone="info">
            Waiting for Paddle to confirm the Solo renewal.
          </InlineNotice>
        )}
        {status === 'failed' && (
          <InlineNotice tone="error">
            Paddle did not confirm the switch. Check Billing or try again.
          </InlineNotice>
        )}
        {status === 'conflict' && (
          <InlineNotice tone="info">
            Your cancellation takes precedence over the switch to Solo. Manage
            your subscription in Billing.
          </InlineNotice>
        )}
        {status === 'locked' && (
          <InlineNotice tone="info">
            Renewal is in progress. You can request a switch after the new
            period begins.
          </InlineNotice>
        )}
        {submit.errorMessage && status === 'available' && (
          <InlineNotice tone="error">{submit.errorMessage}</InlineNotice>
        )}
      </div>
      {maySchedule && (
        <Button
          variant="secondary"
          className="justify-self-start"
          loading={submit.isPending}
          onClick={() => {
            submit.reset()
            setConfirmedDate(effectiveAt)
          }}
        >
          Switch to Solo
        </Button>
      )}
      {open && (
        <ConfirmDialog
          open
          variant="standard"
          title="Switch to Solo?"
          confirmLabel="Schedule switch"
          description={`Solo starts ${renewal}. There’s no charge today. Your existing recipes stay accessible. If you’re over the Solo limit, you can add recipes once there’s room.`}
          pending={submit.isPending}
          onCancel={() => {
            setConfirmedDate(null)
          }}
          onConfirm={() => {
            submit.mutate(effectiveAt)
          }}
        />
      )}
    </section>
  )
}
