// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import { csvFilename, rowsToCsv, rowsToTable } from './chartCsv';

vi.mock('../../components/Chart', () => ({ Chart: ({ label }: { label: string }) => <div role="img" aria-label={label} /> }));
import { ChartCard } from './ChartCard';

window.matchMedia ??= ((q: string) => ({ matches: false, media: q, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false })) as never;
afterEach(cleanup);

describe('chart CSV', () => {
  it('writes the keys of the first row as the header and one line per row', () => {
    expect(rowsToCsv([{ month: 'Jan', revenue: 12.5 }, { month: 'Feb', revenue: 8 }])).toBe('month,revenue\nJan,12.5\nFeb,8\n');
  });
  it('quotes commas, quotes and line breaks, and leaves missing values empty', () => {
    expect(rowsToCsv([{ name: 'a, "b"', note: 'x\ny' }, { name: 'c', note: null }])).toBe('name,note\n"a, ""b""","x\ny"\nc,\n');
    expect(rowsToTable([{ a: 1, b: 2 }, { a: 3 } as never]).rows).toEqual([[1, 2], [3, null]]);
  });
  it('is just a header-less empty file for no rows', () => {
    expect(rowsToCsv([])).toBe('\n');
  });
  it('names the file after the card', () => {
    expect(csvFilename('Revenue by month')).toBe('revenue-by-month.csv');
    expect(csvFilename('  Prices — $/MWh  ')).toBe('prices-mwh.csv');
    expect(csvFilename('')).toBe('chart.csv');
  });
});

describe('ChartCard', () => {
  const wrap = (ui: React.ReactElement) => render(<MantineProvider env="test">{ui}</MantineProvider>);

  it('shows the title, the one-line what-this-shows, the caveat and the two downloads', () => {
    wrap(<ChartCard title="Revenue by month" subtitle="What the battery earned each month." note="What-if on past prices, not a forecast" option={{}} csv={() => [{ a: 1 }]} />);
    expect(screen.getByRole('heading', { name: 'Revenue by month' })).toBeTruthy();
    expect(screen.getByText('What the battery earned each month.')).toBeTruthy();
    expect(screen.getByText('What-if on past prices, not a forecast')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Download Revenue by month as CSV' }).hasAttribute('disabled')).toBe(false);
    expect(screen.getByRole('button', { name: 'Download Revenue by month as PNG' })).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Revenue by month. What the battery earned each month.' })).toBeTruthy();
  });

  it('downloads the rows as a CSV file named after the card', () => {
    let saved: { name?: string; blob?: Blob } = {};
    const url = vi.spyOn(URL, 'createObjectURL').mockImplementation((b) => { saved.blob = b as Blob; return 'blob:x'; });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { saved.name = this.download; });
    wrap(<ChartCard title="Revenue by month" subtitle="s" option={{}} csv={() => [{ month: 'Jan', revenue: 1 }, { month: 'Feb', revenue: 2 }]} />);
    screen.getByRole('button', { name: 'Download Revenue by month as CSV' }).click();
    expect(url).toHaveBeenCalled();
    expect(saved.name).toBe('revenue-by-month.csv');
    return saved.blob!.text().then((t) => expect(t).toBe('month,revenue\nJan,1\nFeb,2\n'));
  });

  it('turns the CSV button off while there is nothing to download yet', () => {
    wrap(<ChartCard title="T" subtitle="s" option={{}} />);
    expect(screen.getByRole('button', { name: 'Download T as CSV' }).hasAttribute('disabled')).toBe(true);
  });
});
