import type React from "react";
import { isInventoryEnabled } from "@/lib/featureFlags";
const CARDS = [
  {
    eyebrow: "Recipe costing",
    title: "True cost per recipe",
    body: "Ingredients, packaging, and prep time, updated as supplier prices change.",
    tone: "card",
  },
  {
    eyebrow: "Inventory",
    title: "Stock that updates itself",
    body: "Each receipt updates quantities and average costs, and flags low stock.",
    tone: "dark",
  },
  {
    eyebrow: "Orders",
    title: "Margin before you say yes",
    body: "Set your shop's default delivery fee. Neuton adds it to each order, and you can change it per order.",
    tone: "brand",
    example: "$0.00 shop default · editable per order",
  },
  {
    eyebrow: "Dashboard",
    title: "Revenue, expenses, profit",
    body: "Trends and your top seller, on the first screen you open.",
    tone: "card",
  },
] as const;

const toneClass = {
  card: "bg-surface-card",
  dark: "bg-surface-dark text-surface-canvas",
  brand: "bg-brand-primary-active p-6 text-white",
};

export const LandingFeatures: React.FC = () => {
  const visibleCards = isInventoryEnabled()
    ? CARDS
    : CARDS.filter((card) => card.eyebrow !== "Inventory");
  return (
    <section id="features" className="flex flex-col gap-7 px-6 py-14">
      <div className="flex flex-col gap-3">
        <span className="font-sans text-12 font-medium uppercase tracking-caps text-brand-primary-active">
          What you get
        </span>
        <h2 className="font-display text-38 leading-40 tracking-display-sm text-ink">
          Know what every recipe and order makes.
        </h2>
      </div>
      <div className="flex flex-col gap-2.5">
        {visibleCards.map((card) => (
          <article
            key={card.title}
            className={`flex flex-col gap-2 rounded-card p-6 ${toneClass[card.tone]}`}
          >
            <span
              className={`font-sans text-11 font-medium uppercase tracking-caps ${card.tone === "card" ? "text-ink-muted" : card.tone === "dark" ? "text-ink-on-dark-soft" : "text-ink-on-brand-muted"}`}
            >
              {card.eyebrow}
            </span>
            <h3
              className={`font-display text-28 leading-32 ${card.tone === "dark" ? "text-ink-on-dark" : card.tone === "brand" ? "text-white" : "text-ink"}`}
            >
              {card.title}
            </h3>
            <p
              className={`font-sans text-15 leading-23 ${card.tone === "dark" ? "text-ink-on-dark-muted" : card.tone === "brand" ? "text-ink-on-brand-soft" : "text-ink-body"}`}
            >
              {card.body}
            </p>
            {"example" in card ? (
              <div className="pt-1.5 font-display text-24 leading-30 text-white">
                {card.example}
              </div>
            ) : null}
          </article>
        ))}
      </div>
    </section>
  );
};
