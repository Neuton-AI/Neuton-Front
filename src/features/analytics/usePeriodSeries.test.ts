import { bucketSeries, type ChartPoint } from '@/features/analytics/usePeriodSeries';
import { describe, expect, it } from 'vitest';


const graph = (...points: [string, number][]): ChartPoint[] =>
  points.map(([date, netProfit]) => ({ date, netProfit }));

const PERIOD_AXIS =
  'the trailing axis must be labelled with the same stride the data was bucketed at';

describe('bucketSeries', () => {
  it('returns nothing to plot for an empty response', () => {
    expect(bucketSeries([], '7d')).toEqual([]);
  });

  it('buckets by calendar month for the 12m period', () => {
    const series = bucketSeries(
      graph(['2026-01-15', 100], ['2026-02-02', 50], ['2026-02-20', 25]),
      '12m',
    );

    expect(series).toHaveLength(12);
    expect(series.at(-2)).toEqual({ date: '2026-01', netProfit: 100 });
    expect(series.at(-1)).toEqual({ date: '2026-02', netProfit: 75 });
  });

  it('rounds to cents so float noise never reaches the chart', () => {
    const series = bucketSeries(graph(['2026-01-15', 0.1], ['2026-01-20', 0.2]), '12m');

    expect(series.at(-1)?.netProfit).toBe(0.3);
  });

  it('treats a missing netProfit as zero rather than NaN', () => {
    const series = bucketSeries([{ date: '2026-01-15' } as ChartPoint], '12m');

    expect(series.at(-1)?.netProfit).toBe(0);
  });

  it(`labels every daily point with a real, consecutive date — ${PERIOD_AXIS}`, () => {
    const series = bucketSeries(graph(['2026-03-01', 10], ['2026-03-02', 20]), '7d');

    expect(series).toHaveLength(7);
    expect(series.slice(-2)).toEqual([
      { date: '2026-03-01', netProfit: 10 },
      { date: '2026-03-02', netProfit: 20 },
    ]);
  });

  it(`zero-fills the days with no orders — ${PERIOD_AXIS}`, () => {
    const series = bucketSeries(graph(['2026-03-01', 10]), '7d');

    expect(series).toHaveLength(7);
    expect(series[0]).toEqual({ date: '2026-02-23', netProfit: 0 });
    expect(series.at(-1)).toEqual({ date: '2026-03-01', netProfit: 10 });
  });

  it(`spans 30 consecutive days for the 30d period — ${PERIOD_AXIS}`, () => {
    const series = bucketSeries(graph(['2026-03-01', 5]), '30d');

    expect(series).toHaveLength(30);
    expect(series[0]?.date).toBe('2026-01-31');
    expect(series.at(-1)?.date).toBe('2026-03-01');
  });

  it(`sums each ISO week into its Monday — ${PERIOD_AXIS}`, () => {
    const series = bucketSeries(
      graph(['2026-02-23', 10], ['2026-03-01', 5], ['2026-03-02', 7]),
      '90d',
    );

    expect(series).toHaveLength(13);
    expect(series.at(-2)).toEqual({ date: '2026-02-23', netProfit: 15 });
    expect(series.at(-1)).toEqual({ date: '2026-03-02', netProfit: 7 });
  });

  it(`carries losses through on the daily periods — ${PERIOD_AXIS}`, () => {
    const series = bucketSeries(graph(['2026-03-02', -42.5]), '7d');

    expect(series.at(-1)).toEqual({ date: '2026-03-02', netProfit: -42.5 });
  });

  it(`anchors the axis to the last day the backend returned — ${PERIOD_AXIS}`, () => {
    const series = bucketSeries(graph(['2026-01-10', 7]), '7d');

    expect(series.at(-1)?.date).toBe('2026-01-10');
    expect(series[0]?.date).toBe('2026-01-04');
  });
});
