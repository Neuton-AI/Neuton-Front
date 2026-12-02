import type React from "react";
import { formatMoney, formatPercent } from "@/lib/format";
import {
  DASHBOARD_PERIODS,
  type DashboardPageModel,
} from "../../DashboardPage.module";
import { ProfitChart } from "../ProfitChart/ProfitChart";

interface IProfitPanel extends Pick<
  DashboardPageModel,
  | "summary"
  | "isLoading"
  | "data"
  | "currency"
  | "trend"
  | "series"
  | "period"
  | "setPeriod"
> {
  data: Pick<
    DashboardPageModel,
    | "summary"
    | "isLoading"
    | "data"
    | "currency"
    | "trend"
    | "series"
    | "period"
    | "setPeriod"
  >["data"];
}

export const ProfitPanel: React.FC<IProfitPanel> = ({
  summary,
  isLoading,
  data,
  currency,
  trend,
  series,
  period,
  setPeriod,
}) => {
  return (
    <section
      aria-label="Net profit"
      className="flex flex-col gap-2.5 overflow-hidden rounded-xl bg-surface-dark p-4"
    >
      <div className="flex items-start justify-between">
        <div className="flex flex-col gap-1">
          <p className="text-[12px] font-medium uppercase leading-[17px] tracking-[1.5px] text-ink-on-dark-soft">
            Net profit
          </p>
          <p className="font-['Cormorant_Garamond',serif] text-[36px] leading-[43.6px] tracking-[-0.5px] text-ink-on-dark">
            {isLoading && !data
              ? "—"
              : formatMoney(summary?.netProfit, currency)}
          </p>
        </div>
        {trend ? (
          <span className="shrink-0 rounded-full bg-brand-teal px-2.5 py-1 text-[13px] font-medium leading-[18px] text-ink">
            {formatPercent(trend.profitPercent)}
          </span>
        ) : null}
      </div>
      <div className="h-[104px] w-full">
        <ProfitChart points={series} currency={currency} />
      </div>
      <div role="tablist" aria-label="Period" className="mt-0.5 flex gap-1.5">
        {DASHBOARD_PERIODS.map(({ key, label }) => (
          <button
            key={key}
            role="tab"
            aria-selected={period === key}
            type="button"
            onClick={() => setPeriod(key)}
            className={`rounded-full px-3 py-1.5 text-[13px] font-medium leading-[18px] transition-colors duration-200 ${
              period === key ? "bg-surface-dark-elevated text-ink-on-dark" : "text-ink-on-dark-soft"
            }`}
          >
            {label}
          </button>
        ))}
      </div>
    </section>
  );
};
