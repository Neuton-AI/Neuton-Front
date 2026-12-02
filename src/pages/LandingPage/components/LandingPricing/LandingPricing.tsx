import type React from "react";
import { Link } from "react-router-dom";
import { billingTerms, paddleRefundPolicyUrl, subscriptionCatalog, type CatalogPlan } from "@/features/billing/catalog";

const TIERS: CatalogPlan[] = ["free", "solo", "team"];

export const LandingPricing: React.FC = () => {
  return (
    <section
      id="pricing"
      className="flex flex-col gap-7 bg-surface-soft px-6 py-14"
    >
      <div className="flex flex-col gap-3">
        <span className="font-sans text-[12px] font-medium uppercase tracking-[0.12em] text-brand-primary-active">
          Pricing
        </span>
        <h2 className="font-display text-[38px] leading-[40px] tracking-[-0.02em] text-ink">
          Start free. Upgrade when you need more.
        </h2>
      </div>
      <div className="flex flex-col gap-2.5">
        {TIERS.map((plan) => {
          const tier = subscriptionCatalog[plan];
          const popular = tier.popular;
          return (
          <article
            key={tier.name}
            className={`flex flex-col gap-2.5 rounded-[12px] px-6 py-[22px] ${popular ? "bg-surface-dark text-surface-canvas" : "border border-hairline bg-surface-canvas"}`}
          >
            <div
              className={`flex ${popular ? "items-center" : "items-baseline"} justify-between`}
            >
              <div className="flex items-center gap-2.5">
                <span
                  className={`font-sans text-[18px] font-medium leading-[24px] ${popular ? "text-ink-on-dark" : "text-ink"}`}
                >
                  {tier.name}
                </span>
                {popular ? (
                  <span className="rounded-full bg-brand-primary px-2.5 py-[3px] font-sans text-[11px] font-medium tracking-[0.08em] text-white">
                    MOST POPULAR
                  </span>
                ) : null}
              </div>
              <div className="flex items-baseline gap-1.5">
                <span
                  className={`font-display text-[36px] leading-[36px] ${popular ? "text-ink-on-dark" : "text-ink"}`}
                >
                  {tier.price}
                </span>
                <span
                  className={`font-sans text-[13px] leading-[18px] ${popular ? "text-ink-on-dark-soft" : "text-ink-muted"}`}
                >
                  {tier.period}
                </span>
              </div>
            </div>
            <p
              className={`font-sans text-[14px] leading-[21px] ${popular ? "text-ink-on-dark-muted" : "text-ink-body"}`}
            >
              {tier.description}
            </p>
          </article>
          );
        })}
      </div>
      <div className="flex flex-col gap-3 font-sans text-[14px] leading-[21px] text-ink-body">
        <ul className="flex flex-col gap-2" aria-label="Tax treatment">
          <li>{billingTerms.exclusive}</li>
          <li>{billingTerms.inclusive}</li>
          <li>{billingTerms.total}</li>
        </ul>
        <a href={paddleRefundPolicyUrl} target="_blank" rel="noreferrer" className="w-fit font-medium text-brand-primary-active underline">
          Paddle refund policy
        </a>
      </div>
    </section>
  );
};

export const LandingFooter: React.FC<{ returnTo?: string }> = ({ returnTo }) => {
  return (
    <footer className="flex flex-col gap-6 bg-surface-dark px-6 py-10">
      <div className="flex items-center gap-2.5">
        <div className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-[8px] bg-brand-primary">
          <span className="font-display text-[20px] font-medium leading-none text-white">
            N
          </span>
        </div>
        <span className="font-display text-[28px] leading-none text-ink-on-dark">
          Neuton
        </span>
      </div>
      <nav className="flex w-[240px] flex-wrap gap-x-7 gap-y-3 font-sans text-[14px] leading-[20px] text-ink-on-dark-muted">
        <a href="#features" className="transition-colors hover:text-white">
          Features
        </a>
        <a href="#pricing" className="transition-colors hover:text-white">
          Pricing
        </a>
        <Link to="/signin" state={{ from: returnTo }} className="transition-colors hover:text-white">
          Log in
        </Link>
        <a
          href="mailto:support@neuton.app"
          className="transition-colors hover:text-white"
        >
          Contact
        </a>
        <a href="#privacy" className="transition-colors hover:text-white">
          Privacy
        </a>
        <a href="#terms" className="transition-colors hover:text-white">
          Terms
        </a>
      </nav>
      <div className="h-[1px] w-full bg-surface-dark-elevated" />
      <p className="font-sans text-[13px] leading-[18px] text-ink-on-dark-soft">
        © 2026 Neuton. All rights reserved.
      </p>
    </footer>
  );
};
