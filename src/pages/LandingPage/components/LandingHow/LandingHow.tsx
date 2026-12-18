import type React from "react";
import { isInventoryEnabled } from "@/lib/featureFlags";

function buildSteps(inventoryEnabled: boolean): readonly [string, string, string][] {
  const step3Body = inventoryEnabled
    ? "Unit costs, stock, order margins, and profit in one place."
    : "Unit costs, order margins, and profit in one place.";
  return [
    ["1", "Upload", "A photo or PDF of a receipt, recipe, or order sheet."],
    [
      "2",
      "Neuton reads it",
      "Items, prices, and quantities are pulled out while you keep cooking.",
    ],
    ["3", "See the numbers", step3Body],
  ];
}

export const LandingHow: React.FC = () => {
  const steps = buildSteps(isInventoryEnabled());
  return (
    <section
      id="how-it-works"
      className="flex flex-col gap-7 bg-surface-soft px-6 py-14"
    >
      <div className="flex flex-col gap-3">
        <span className="font-sans text-12 font-medium uppercase tracking-caps text-brand-primary-active">
          How it works
        </span>
        <h2 className="font-display text-38 leading-40 tracking-display-sm text-ink">
          From receipt to real costs.
        </h2>
      </div>
      <div className="flex flex-col">
        {steps.map(([number, title, body], index) => (
          <div
            key={number}
            className={`flex gap-5 border-t border-hairline ${index === steps.length - 1 ? "pt-5.5" : "py-5.5"}`}
          >
            <span className="w-7 flex-shrink-0 font-display text-44 leading-40 text-brand-primary">
              {number}
            </span>
            <div className="flex flex-col gap-1">
              <h3 className="font-sans text-18 font-medium leading-25 text-ink">
                {title}
              </h3>
              <p className="font-sans text-15 leading-23 text-ink-body">
                {body}
              </p>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
};
