import { latestYear } from '../v7/config/latestYear';
/** Dollars with the minus (U+2212) before the sign: −$1.87, never $-1.87. A value that rounds to zero has no minus. */
export function usd(v: number | null | undefined, d = 1) {
  if (v == null || Number.isNaN(v)) return '–';
  const s = Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  return `${v < 0 && /[1-9]/.test(s) ? '−' : ''}$${s}`;
}
export const pct = (v: number | null | undefined, d = 0) =>
  v == null || Number.isNaN(v) ? '–' : `${(v * 100).toFixed(d)}%`;
export const num = (v: number | null | undefined, d = 0) =>
  v == null || Number.isNaN(v) ? '–' : v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });

export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function fmtDate(iso: string) {
  const [y, m, d] = iso.split('-').map(Number);
  return `${MONTHS[m - 1]} ${d}, ${y}`;
}

export function yearLabel(y: number) {
  return y === latestYear() ? `${y} YTD` : String(y); // the latest year on file is always a year to date
}

export const durLabel = (h: number) => `${h}h`;
export const degLabel = (d: number) => (d === 0 ? '$0/MWh' : `$${d}/MWh`);

/** A table as CSV text (RFC 4180 quoting). */
export function csvText(headers: string[], rows: (string | number | null)[][]): string {
  const esc = (v: string | number | null) => {
    const s = v == null ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [headers, ...rows].map((r) => r.map(esc).join(',')).join('\n') + '\n';
}

/** Download a table as CSV (RFC 4180 quoting). */
export function downloadCsv(filename: string, headers: string[], rows: (string | number | null)[][]) {
  const text = csvText(headers, rows);
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
