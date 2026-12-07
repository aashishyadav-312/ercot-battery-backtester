// What a ChartCard downloads. Pure, so the output is testable without a browser.
import { csvText } from '../../data/format';

type CsvCell = string | number | null;

export type CsvRow = Record<string, string | number | null>;

/** A file name made from a card title: "Revenue by month" gives "revenue-by-month.csv". */
export function csvFilename(title: string): string {
  const slug = title.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return `${slug || 'chart'}.csv`;
}

/** Column names are the keys of the first row; a later row that lacks one gets an empty cell. */
export function rowsToTable(rows: CsvRow[]): { headers: string[]; rows: CsvCell[][] } {
  const headers = rows.length ? Object.keys(rows[0]) : [];
  return { headers, rows: rows.map((r) => headers.map((h) => r[h] ?? null)) };
}

/** The whole CSV file as text. */
export function rowsToCsv(rows: CsvRow[]): string {
  const t = rowsToTable(rows);
  return csvText(t.headers, t.rows);
}
