import type React from 'react'
import { Link } from 'react-router-dom'
import {
  billingTerms,
  type CatalogPlan,
  paddleRefundPolicyUrl,
  subscriptionCatalog,
} from '@/features/billing/catalog'
import { legalInfo } from '@/features/legal/legalInfo'

const TIERS: CatalogPlan[] = ['free', 'solo', 'team']

export const LandingPricing: React.FC = () => {
  return (
    <section
      id="pricing"
      className="flex flex-col gap-7 bg-surface-soft px-6 py-14"
    >
      <div className="flex flex-col gap-3">
        <span className="font-sans text-12 font-medium uppercase tracking-caps text-brand-primary-active">
          Pricing
        </span>
        <h2 className="font-display text-38 leading-40 tracking-display-sm text-ink">
          Start free. Upgrade when you need more.
        </h2>
      </div>
      <div className="flex flex-col gap-2.5">
        {TIERS.map((plan) => {
          const tier = subscriptionCatalog[plan]
          const popular = tier.popular
          return (
            <article
              key={tier.name}
              className={`flex flex-col gap-2.5 rounded-card px-6 py-5.5 ${popular ? 'bg-surface-dark text-surface-canvas' : 'border border-hairline bg-surface-canvas'}`}
            >
              <div
                className={`flex ${popular ? 'items-center' : 'items-baseline'} justify-between`}
              >
                <div className="flex items-center gap-2.5">
                  <span
                    className={`font-sans text-18 font-medium leading-24 ${popular ? 'text-ink-on-dark' : 'text-ink'}`}
                  >
                    {tier.name}
                  </span>
                  {popular ? (
                    <span className="rounded-full bg-brand-primary px-2.5 py-0.75 font-sans text-11 font-medium tracking-caps-sm text-white">
                      MOST POPULAR
                    </span>
                  ) : null}
                </div>
                <div className="flex items-baseline gap-1.5">
                  <span
                    className={`font-display text-36 leading-36 ${popular ? 'text-ink-on-dark' : 'text-ink'}`}
                  >
                    {tier.price}
                  </span>
                  <span
                    className={`font-sans text-13 leading-18 ${popular ? 'text-ink-on-dark-soft' : 'text-ink-muted'}`}
                  >
                    {tier.period}
                  </span>
                </div>
              </div>
              <p
                className={`font-sans text-14 leading-21 ${popular ? 'text-ink-on-dark-muted' : 'text-ink-body'}`}
              >
                {tier.description}
              </p>
            </article>
          )
        })}
      </div>
      <div className="flex flex-col gap-3 font-sans text-14 leading-21 text-ink-body">
        <ul className="flex flex-col gap-2" aria-label="Tax treatment">
          <li>{billingTerms.exclusive}</li>
          <li>{billingTerms.inclusive}</li>
          <li>{billingTerms.total}</li>
        </ul>
        <div className="flex flex-wrap gap-4">
          <Link
            to="/refunds"
            className="w-fit font-medium text-brand-primary-active underline"
          >
            Refund &amp; cancellation policy
          </Link>
          <a
            href={paddleRefundPolicyUrl}
            target="_blank"
            rel="noreferrer"
            className="w-fit font-medium text-brand-primary-active underline"
          >
            Paddle refund policy
          </a>
        </div>
      </div>
    </section>
  )
}

export const LandingFooter: React.FC<{ returnTo?: string }> = ({
  returnTo,
}) => {
  return (
    <footer className="flex flex-col gap-6 bg-surface-dark px-6 py-10">
      <div className="flex items-center gap-2.5">
        <div className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-input bg-brand-primary">
          <span className="font-display text-20 font-medium leading-none text-white">
            N
          </span>
        </div>
        <span className="font-display text-28 leading-none text-ink-on-dark">
          Neuton
        </span>
      </div>
      <nav className="flex w-72 flex-wrap gap-x-7 gap-y-3 font-sans text-14 leading-20 text-ink-on-dark-muted">
        <a href="/#features" className="transition-colors hover:text-white">
          Features
        </a>
        <a href="/#pricing" className="transition-colors hover:text-white">
          Pricing
        </a>
        <Link
          to="/signin"
          state={{ from: returnTo }}
          className="transition-colors hover:text-white"
        >
          Log in
        </Link>
        <a
          href={`mailto:${legalInfo.supportEmail}`}
          className="transition-colors hover:text-white"
        >
          Contact
        </a>
        <Link to="/privacy" className="transition-colors hover:text-white">
          Privacy
        </Link>
        <Link to="/terms" className="transition-colors hover:text-white">
          Terms
        </Link>
        <Link to="/refunds" className="transition-colors hover:text-white">
          Refunds
        </Link>
      </nav>
      <div className="h-px w-full bg-surface-dark-elevated" />
      <p className="font-sans text-13 leading-18 text-ink-on-dark-soft">
        © 2026 Neuton. All rights reserved.
      </p>
    </footer>
  )
}
