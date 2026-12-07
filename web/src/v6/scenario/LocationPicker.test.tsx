// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import { LocationPicker } from './LocationPicker';
import { describeLocation, matchesLocation, type CatalogLocation } from './catalog';

const LOCS: CatalogLocation[] = [
  { code: 'HB_HOUSTON', kind: 'hub', years: [2025], builtIn: true },
  { code: 'LZ_WEST', kind: 'zone', years: [2025], builtIn: false },
  { code: 'KEECHI_U1', kind: 'node', zone: 'LZ_SOUTH', county: 'Hays', years: [2025], builtIn: false },
  { code: 'RUSSEKST_RN', kind: 'node', zone: 'LZ_NORTH', years: [2025], builtIn: false },
];

beforeAll(() => {
  window.matchMedia ??= ((q: string) => ({ matches: false, media: q, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false })) as never;
  window.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as never;
  Element.prototype.scrollIntoView ??= () => {};
});
afterEach(cleanup);

describe('location rows', () => {
  it('describes a row with its kind or load zone, and county where known', () => {
    expect(describeLocation(LOCS[0])).toBe('Trading hub');
    expect(describeLocation(LOCS[1])).toBe('Load zone');
    expect(describeLocation(LOCS[2])).toBe('LZ_SOUTH · Hays County');
    expect(describeLocation(LOCS[3])).toBe('LZ_NORTH');
  });
  it('matches the code (case, spaces and underscores ignored), the zone and the county', () => {
    expect(matchesLocation(LOCS[2], 'keechi u1')).toBe(true);
    expect(matchesLocation(LOCS[2], 'lz south')).toBe(true);
    expect(matchesLocation(LOCS[2], 'hays')).toBe(true);
    expect(matchesLocation(LOCS[2], 'travis')).toBe(false);
    expect(matchesLocation(LOCS[2], '')).toBe(true);
  });
});

describe('LocationPicker', () => {
  const mount = (onChange = vi.fn(), value = 'HB_HOUSTON') => {
    render(<MantineProvider env="test"><LocationPicker value={value} onChange={onChange} locations={LOCS} /></MantineProvider>);
    return onChange;
  };

  it('groups every location under Hubs, Load zones and Nodes, with zone and county beside the code', () => {
    mount();
    fireEvent.click(screen.getByRole('combobox', { name: 'Location' }));
    const list = screen.getByRole('listbox');
    const text = list.textContent!;
    expect(text.indexOf('HB_HOUSTON')).toBeLessThan(text.indexOf('LZ_WEST'));
    expect(text.indexOf('LZ_WEST')).toBeLessThan(text.indexOf('KEECHI_U1'));
    expect(text).toContain('LZ_SOUTH · Hays County');
    for (const g of ['Hubs', 'Load zones', 'Nodes']) expect(text).toContain(g);
  });

  it('filters by what is typed and reports the code that is picked', () => {
    const onChange = mount();
    const box = screen.getByRole('combobox', { name: 'Location' });
    box.focus(); // Mantine ignores a change on an input that does not have focus (browser autofill)
    fireEvent.click(box);
    fireEvent.change(box, { target: { value: 'hays' } });
    const options = screen.getAllByRole('option');
    expect(options.map((o) => o.textContent)).toEqual(['KEECHI_U1LZ_SOUTH · Hays County']);
    fireEvent.click(options[0]);
    expect(onChange).toHaveBeenCalledWith('KEECHI_U1');
  });
});
