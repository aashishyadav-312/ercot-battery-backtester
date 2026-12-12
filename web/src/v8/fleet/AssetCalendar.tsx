// A calendar of one battery's estimated daily revenue, one block per published month. Days in the window that still has 15-minute
// output open the Day replay (actual against optimal); older days are shown but not linked, and days ERCOT has not posted are hatched.
import { useMemo } from 'react';
import { Card } from '../../components/Card';
import { fmtDate, usd } from '../../data/format';
import { assetDayHash, calendarMonths, cellLevel, monthLabel } from './assetModel';
import type { AssetFile } from './assetData';
import classes from './Asset.module.css';

const DOW = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

interface Props { asset: AssetFile; months: string[]; window: string[] }

export function AssetCalendar({ asset, months, window }: Props) {
  const blocks = useMemo(() => calendarMonths(asset, months, window), [asset, months, window]);
  const max = useMemo(() => blocks.reduce((m, b) => b.days.reduce((mm, d) => (d.total !== null && d.total > mm ? d.total : mm), m), 0), [blocks]);
  const canReplay = !!asset.node;
  return (
    <Card
      title="Day by day"
      subtitle="Estimated revenue of each day (energy plus ancillary services). Darker is more. Click a day in the last three months to replay it against the best the node allowed."
      csv={() => ({
        filename: `${asset.id.toLowerCase()}-daily.csv`,
        headers: ['date', 'energy_usd', 'ancillary_usd', 'total_usd', 'mwh_out', 'mwh_in'],
        rows: Object.keys(asset.daily).sort().map((d) => { const v = asset.daily[d]; return [d, v.energy, v.as, (v.energy ?? 0) + (v.as ?? 0), v.mwhOut, v.mwhIn]; }),
      })}
      footer={
        <ul className={classes.legend} aria-label="Key" style={{ marginTop: 14 }}>
          <li><span className={classes.swatch} style={{ background: 'color-mix(in srgb, var(--chart-green) 90%, var(--line))' }} />Higher revenue</li>
          <li><span className={classes.swatch} style={{ background: 'var(--line)' }} />Low or zero</li>
          <li><span className={classes.swatch} style={{ border: '1px solid var(--line-2)' }} />Loss (charging cost above sales)</li>
          <li><span className={classes.swatch} style={{ border: '1px dashed var(--line-2)' }} />Not posted by ERCOT</li>
        </ul>
      }
    >
      {() => (
        <div className={classes.months} data-testid="asset-calendar">
          {blocks.map((b) => (
            <div key={b.month} className={classes.month}>
              <p className={classes.monthName}>{monthLabel(b.month)}</p>
              <div className={classes.grid} role="group" aria-label={`${monthLabel(b.month)} by day`}>
                {DOW.map((d, i) => <span key={i} className={classes.dow} aria-hidden="true">{d}</span>)}
                {Array.from({ length: b.offset }, (_, i) => <span key={`o${i}`} aria-hidden="true" />)}
                {b.days.map((d) => {
                  const n = Number(d.date.slice(8));
                  const level = cellLevel(d.total, max);
                  const style = level > 0 ? { background: `color-mix(in srgb, var(--chart-green) ${Math.round(14 + 86 * level)}%, var(--line))` } : undefined;
                  const text = d.total === null ? `${fmtDate(d.date)}: not posted by ERCOT` : `${fmtDate(d.date)}: ${usd(d.total, 0)} (${usd(d.perKw, 2)}/kW)`;
                  const common = { className: classes.day, style, 'data-date': d.date, 'data-empty': d.total === null ? '' : undefined, 'data-loss': d.total !== null && d.total < 0 ? '' : undefined };
                  const href = d.replay && canReplay ? assetDayHash(asset, d.date) : null;
                  return href ? (
                    <a key={d.date} {...common} href={href} title={text} aria-label={`${text}. Replay this day.`}>{n}</a>
                  ) : (
                    <span key={d.date} {...common} data-locked={d.total !== null ? '' : undefined} title={d.total !== null && !d.replay ? `${text}. No 15-minute output kept for this month.` : text} role="img" aria-label={text}>{n}</span>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
