import type React from 'react'
import type { ChartPoint } from '@/features/analytics/usePeriodSeries'
import { formatMoney } from '@/lib/format'
import { useProfitChart } from './ProfitChart.module'

interface IProfitChart {
  points: ChartPoint[]
  currency: string
}

export const ProfitChart: React.FC<IProfitChart> = ({ points, currency }) => {
  const { W, H, values, x, y, line, area, lastIndex } = useProfitChart({
    points,
    currency,
  })
  const latestProfit = values.at(-1)
  if (latestProfit === undefined) {
    return (
      <div className="flex h-full items-center justify-center">
        <p className="text-label text-ink-on-dark-soft">
          No orders in this period yet
        </p>
      </div>
    )
  }
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="h-full w-full text-brand-amber"
      preserveAspectRatio="none"
      role="img"
      aria-label={`Daily net profit, latest ${formatMoney(latestProfit, currency)}`}
    >
      <defs>
        <linearGradient id="profit-fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="currentColor" stopOpacity="0.28" />
          <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={area} fill="url(#profit-fill)" />
      <path
        d={line}
        fill="none"
        stroke="currentColor"
        strokeWidth={2.5}
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
      <circle
        cx={x(lastIndex)}
        cy={y(latestProfit)}
        r={4}
        fill="currentColor"
      />
    </svg>
  )
}
