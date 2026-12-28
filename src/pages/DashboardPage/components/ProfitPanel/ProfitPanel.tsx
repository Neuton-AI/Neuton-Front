import type React from 'react'
import { formatMoney, formatPercent } from '@/lib/format'
import {
  DASHBOARD_PERIODS,
  type DashboardPageModel,
} from '../../DashboardPage.module'
import { ProfitChart } from '../ProfitChart/ProfitChart'

interface IProfitPanel
  extends Pick<
    DashboardPageModel,
    | 'summary'
    | 'isLoading'
    | 'data'
    | 'currency'
    | 'trend'
    | 'series'
    | 'period'
    | 'setPeriod'
  > {
  data: Pick<
    DashboardPageModel,
    | 'summary'
    | 'isLoading'
    | 'data'
    | 'currency'
    | 'trend'
    | 'series'
    | 'period'
    | 'setPeriod'
  >['data']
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
          <p className="text-eyebrow font-medium uppercase text-ink-on-dark-soft">
            Net profit
          </p>
          <p className="font-display text-title text-ink-on-dark">
            {isLoading && !data
              ? '—'
              : formatMoney(summary?.netProfit, currency)}
          </p>
        </div>
        {trend ? (
          <span className="shrink-0 rounded-full bg-brand-teal px-2.5 py-1 text-13 font-medium leading-18 text-ink">
            {formatPercent(trend.profitPercent)}
          </span>
        ) : null}
      </div>
      <div className="h-26 w-full">
        <ProfitChart points={series} currency={currency} />
      </div>
      <fieldset aria-label="Period" className="mt-0.5 flex gap-1.5">
        {DASHBOARD_PERIODS.map(({ key, label }) => (
          <button
            key={key}
            type="button"
            aria-pressed={period === key}
            onClick={() => {
              setPeriod(key)
            }}
            className={`rounded-full px-3 py-1.5 text-13 font-medium leading-18 transition-colors duration-200 ${
              period === key
                ? 'bg-surface-dark-elevated text-ink-on-dark'
                : 'text-ink-on-dark-soft'
            }`}
          >
            {label}
          </button>
        ))}
      </fieldset>
    </section>
  )
}
