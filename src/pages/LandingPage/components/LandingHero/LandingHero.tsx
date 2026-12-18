import type React from "react";
import { Link } from "react-router-dom";
import { isInventoryEnabled } from "@/lib/featureFlags";

export const LandingHero: React.FC = () => {
  const subtitle = isInventoryEnabled()
    ? "Snap a receipt, drop in a recipe, log an order. Neuton turns them into unit costs, stock, and profit."
    : "Snap a receipt, drop in a recipe, log an order. Neuton turns them into unit costs, margins, and profit.";
  return (
    <section className="flex flex-col gap-5 px-6 pt-9">
      <span className="font-sans text-12 font-medium uppercase tracking-caps text-brand-primary-active">
        For small kitchens
      </span>
      <h1 className="font-display text-56 leading-54 tracking-display text-ink">
        Just upload. Neuton takes care of the numbers.
      </h1>
      <p className="font-sans text-16 leading-25 text-ink-body">
        {subtitle}
      </p>
      <div className="flex flex-col items-center gap-3 pt-1">
        <Link
          to="/signup"
          className="flex h-13 w-full items-center justify-center rounded-input bg-brand-primary font-sans text-15 font-medium text-white transition hover:bg-brand-primary-active active:scale-[0.98]"
        >
          Start free
        </Link>
        <span className="font-sans text-13 leading-18 text-ink-muted">
          Free to start · No credit card
        </span>
      </div>
    </section>
  );
};

export const LandingCta: React.FC = () => {
  return (
    <section className="px-4 py-14">
      <div className="flex flex-col gap-5 rounded-card bg-brand-primary px-6 py-10 shadow-sm">
        <h2 className="font-display text-40 leading-42 tracking-display-sm text-white">
          Upload your first receipt.
        </h2>
        <Link
          to="/signup"
          className="flex h-13 w-full items-center justify-center rounded-input bg-surface-canvas font-sans text-15 font-medium text-ink transition hover:bg-white active:scale-[0.98]"
        >
          Create free account
        </Link>
        <p className="text-center font-sans text-13 leading-18 text-ink-on-brand-muted">
          Free to start · No credit card
        </p>
      </div>
    </section>
  );
};
