// "Fleet by month": batteries reporting (MW) and the median estimated $/kW-month, month by month since RTC+B. Replaces the Trends fleet chart.
// The month on screen is picked out, and a click on a bar chooses another.
import { useCallback, useMemo } from 'react';
import type { ChartTheme } from '../../components/Chart';
import { ChartCard } from '../../v6/ui/ChartCard';
import { byMonthOption } from './charts';
import { fleetByMonth, monthLabel } from './model';
import type { FleetMonth } from './types';

export function ByMonthCard({ months, files, month, onMonth }: { months: readonly string[]; files: ReadonlyMap<string, FleetMonth>; month: string; onMonth: (m: string) => void }) {
  const points = useMemo(() => fleetByMonth(months, files), [months, files]);
  const option = useCallback((t: ChartTheme) => byMonthOption(t, points, month), [points, month]);
  return (
    <ChartCard
      title="Fleet by month"
      subtitle="Megawatts of batteries reporting each month, and the median estimated $/kW-month across them."
      note="Batteries that came online during a month are counted in it. A month with missing disclosure days covers part of the month. Click a bar to look at that month."
      option={option}
      height={320}
      label={`Fleet size and median estimated $/kW-month for ${points.length} months, ${points.length ? `${monthLabel(points[0].month)} to ${monthLabel(points[points.length - 1].month)}` : 'none yet'}.`}
      csv={() => points.map((p) => ({ month: p.month, batteries: p.n, mw_reporting: Math.round(p.mw), median_estimated_usd_per_kw_month: p.medianPerKw == null ? null : Math.round(p.medianPerKw * 1000) / 1000 }))}
      onClick={(p) => {
        const i = (p as { dataIndex?: number }).dataIndex;
        if (typeof i === 'number' && points[i]) onMonth(points[i].month);
      }}
    />
  );
}
