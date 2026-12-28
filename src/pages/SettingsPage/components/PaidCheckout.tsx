import { useId } from 'react'
import { InlineNotice } from '@/components/feedback'
import { Button, Field, Input } from '@/components/ui'
import { subscriptionCatalog } from '@/features/billing/catalog'
import type { CheckoutOptions } from '@/features/billing/usage'
import { runInBackground } from '@/lib/runInBackground'
import { usePaidCheckout } from './PaidCheckout.module'

const offers = {
  solo: subscriptionCatalog.solo,
  team: subscriptionCatalog.team,
}

export function PaidCheckout({
  userId,
  shopId,
  email,
  options,
  refresh,
}: {
  userId: string
  shopId: string
  email?: string
  options: CheckoutOptions
  refresh: () => Promise<unknown>
}) {
  const emailId = useId()
  const headingId = useId()
  const {
    billingEmail,
    setBillingEmail,
    busy,
    notice,
    error,
    open,
    checking,
    run,
  } = usePaidCheckout({ userId, shopId, email, options, refresh })

  if (!options.availablePlans.length && !open && !checking) return null
  return (
    <section
      aria-labelledby={headingId}
      className="rounded-card border border-hairline bg-surface-card px-4 py-3"
    >
      <h3 id={headingId} className="text-body font-semibold text-ink">
        {open || checking ? 'Your checkout' : 'Choose a paid plan'}
      </h3>
      {error && (
        <div role="alert" className="my-2">
          <InlineNotice tone="error">{error}</InlineNotice>
        </div>
      )}
      {(checking || notice) && (
        <div role="status" className="my-2">
          <InlineNotice tone="info">
            {checking
              ? 'Waiting for Paddle to confirm your payment. Your plan will update here.'
              : notice}
          </InlineNotice>
        </div>
      )}
      {open && options.availablePlans.includes(open.plan) && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {!checking && (
            <Button
              disabled={busy}
              onClick={() => {
                runInBackground(run(open.plan))
              }}
            >
              Resume {offers[open.plan].name} checkout
            </Button>
          )}
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() => {
              runInBackground(run(open.plan, open.id))
            }}
          >
            Cancel checkout
          </Button>
        </div>
      )}
      {!open && !checking && (
        <form
          className="mt-3 grid gap-3"
          onSubmit={(event) => {
            event.preventDefault()
            const nativeEvent = event.nativeEvent
            const submitter =
              nativeEvent instanceof SubmitEvent ? nativeEvent.submitter : null
            const plan = submitter?.getAttribute('value')
            if (plan === 'solo' || plan === 'team') runInBackground(run(plan))
          }}
        >
          <Field label="Billing email" htmlFor={emailId}>
            <Input
              id={emailId}
              value={billingEmail}
              onChange={(event) => {
                setBillingEmail(event.target.value)
              }}
              type="email"
              autoComplete="email"
              maxLength={254}
              disabled={busy}
              required
            />
          </Field>
          <ul className="grid gap-2 sm:grid-cols-2" aria-label="Paid plans">
            {options.availablePlans.map((plan) => (
              <li
                key={plan}
                className="flex flex-col gap-2 rounded-input border border-hairline p-3"
              >
                <h4 className="text-body font-semibold text-ink">
                  {offers[plan].name}
                </h4>
                <p className="text-body text-ink">
                  {offers[plan].price} USD / month
                </p>
                <p className="mb-1 text-label text-ink-muted">
                  {offers[plan].description}
                </p>
                <Button
                  className="mt-auto"
                  type="submit"
                  value={plan}
                  disabled={busy}
                >
                  Choose {offers[plan].name}
                </Button>
              </li>
            ))}
          </ul>
        </form>
      )}
    </section>
  )
}
