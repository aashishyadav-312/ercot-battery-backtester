// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';

const catalogAsked = vi.hoisted(() => [] as boolean[]);
vi.mock('../scenario/catalog', async (orig) => ({
  ...(await orig<typeof import('../scenario/catalog')>()),
  useCatalog: (enabled = true) => {
    catalogAsked.push(enabled);
    return enabled ? [
      { code: 'HB_WEST', kind: 'hub', years: [2025], builtIn: true },
      { code: 'KEECHI_U1', kind: 'node', zone: 'LZ_SOUTH', county: 'Hays', years: [2025], builtIn: false },
    ] : null;
  },
}));
vi.mock('../../v4/geo/load', () => ({
  loadCountyIndex: () => Promise.resolve([{ name: 'Travis', lat: 30.33, lon: -97.78, fips: '48453' }]),
  loadPlaces: () => Promise.resolve([{ name: 'Austin', kind: 'city', county: 'Travis', pop: 960000, lat: 30.27, lon: -97.74 }]),
}));

import { GlobalSearch, isTypingTarget, opensSearch } from './GlobalSearch';
import { openSearch } from './events';

beforeAll(() => {
  window.matchMedia ??= ((q: string) => ({ matches: false, media: q, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false })) as never;
  window.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as never;
});
afterEach(() => { cleanup(); window.location.hash = ''; });

const mount = () => render(<MantineProvider env="test"><GlobalSearch /></MantineProvider>);
const press = (init: KeyboardEventInit, target: EventTarget = document.body) => act(() => { target.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })); });

describe('which key presses open the search', () => {
  const base = { ctrlKey: false, metaKey: false, altKey: false };
  it('"/" outside a text field, and Ctrl or Cmd + K anywhere', () => {
    expect(opensSearch({ ...base, key: '/', target: document.body })).toBe(true);
    expect(opensSearch({ ...base, key: 'k', ctrlKey: true, target: document.body })).toBe(true);
    expect(opensSearch({ ...base, key: 'K', metaKey: true, target: document.body })).toBe(true);
  });
  it('not "/" inside a field, and not other keys', () => {
    const input = document.createElement('input');
    expect(isTypingTarget(input)).toBe(true);
    expect(opensSearch({ ...base, key: '/', target: input })).toBe(false);
    expect(opensSearch({ ...base, key: 'k', ctrlKey: true, target: input })).toBe(true); // the shortcut works from a field too
    expect(opensSearch({ ...base, key: 'a', target: document.body })).toBe(false);
    expect(opensSearch({ ...base, key: '/', ctrlKey: true, target: document.body })).toBe(false);
  });
});

describe('GlobalSearch', () => {
  it('asks for the location list only once the panel opens, so a first load does not fetch it', async () => {
    catalogAsked.length = 0;
    mount();
    expect(catalogAsked.length).toBeGreaterThan(0);
    expect(catalogAsked.every((e) => !e)).toBe(true);
    press({ key: '/' });
    await screen.findByRole('combobox', { name: 'Search' });
    expect(catalogAsked.at(-1)).toBe(true);
  });

  it('opens with "/", lists the pages, and closes with Esc', async () => {
    mount();
    expect(screen.queryByRole('combobox')).toBeNull();
    press({ key: '/' });
    const box = await screen.findByRole('combobox', { name: 'Search' });
    expect(screen.getByRole('dialog', { name: 'Search places and pages' })).toBeTruthy();
    expect(screen.getAllByRole('option').map((o) => o.firstElementChild?.firstElementChild?.textContent)).toEqual(['Home', 'Nodes', 'Battery', 'Market', 'Learn']);
    fireEvent.keyDown(box, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('combobox')).toBeNull());
  });

  it('opens with Ctrl+K and from the header button event', async () => {
    mount();
    press({ key: 'k', ctrlKey: true });
    await screen.findByRole('combobox');
    cleanup();
    mount();
    act(() => openSearch());
    await screen.findByRole('combobox');
  });

  it('finds a node, and Enter runs a battery for it; the arrow keys move to the next result', async () => {
    window.location.hash = '#/market?loc=HB_WEST&dur=4&year=2025';
    mount();
    press({ key: '/' });
    const box = await screen.findByRole('combobox');
    fireEvent.change(box, { target: { value: 'keechi' } });
    expect(screen.getAllByRole('option')).toHaveLength(1);
    expect(screen.getByRole('link', { name: 'Show on map' }).getAttribute('href')).toBe('#/nodes?loc=KEECHI_U1');
    expect(screen.getByRole('link', { name: 'Prices' })).toBeTruthy();
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(window.location.hash).toMatch(/^#\/battery\?loc=KEECHI_U1&mw=100&dur=4&/);
    await waitFor(() => expect(screen.queryByRole('combobox')).toBeNull());
  });

  it('finds a county from the place files and a coordinate, and opens the site report', async () => {
    mount();
    press({ key: '/' });
    const box = await screen.findByRole('combobox');
    fireEvent.change(box, { target: { value: 'travis' } });
    await waitFor(() => expect(screen.getByText('Travis County')).toBeTruthy());
    fireEvent.change(box, { target: { value: '30.27, -97.74' } });
    expect(screen.getAllByRole('option')).toHaveLength(1);
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(window.location.hash).toBe('#/site?lat=30.2700&lon=-97.7400');
  });

  it('moves the choice with the arrow keys and goes to a page with Enter', async () => {
    mount();
    press({ key: '/' });
    const box = await screen.findByRole('combobox');
    fireEvent.keyDown(box, { key: 'ArrowDown' });
    fireEvent.keyDown(box, { key: 'ArrowDown' });
    expect(screen.getAllByRole('option')[2].getAttribute('aria-selected')).toBe('true');
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(window.location.hash).toBe('#/battery');
  });
});
