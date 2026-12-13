// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import { resetLiveForTests } from '../../v7/data/live';
import { CONSTRAINTS_2026, INDEX, NODES_2026, PROJECTS } from './fixture';

vi.mock('../../components/Chart', () => ({ Chart: ({ label }: { label: string }) => <div role="img" aria-label={label} />, axisBase: () => ({ axisLabel: {} }), tooltipBase: () => ({}), legendBase: () => ({}) }));
import { ConstraintsView } from './ConstraintsView';
import { WhatDrives } from './WhatDrives';

window.matchMedia ??= ((q: string) => ({ matches: false, media: q, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false })) as never;
(globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };

const FILES: Record<string, unknown> = {};
const json = (body: unknown, status = 200) => Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(body) } as Response);
const NODE_INDEX = {
  COYOTE_ESS1: { lat: 31.84, lon: -102.33, county: 'Ector', nearestCity: 'Odessa', cityKm: 5, kind: 'node', precision: 'plant', hub: 'HB_WEST' },
  OTHER_NODE: { lat: 32.2, lon: -101.9, county: 'Howard', nearestCity: 'Big Spring', cityKm: 5, kind: 'node', precision: 'plant', hub: 'HB_WEST' },
  SOUTH_NODE: { lat: 26.2, lon: -98.2, county: 'Hidalgo', nearestCity: 'McAllen', cityKm: 5, kind: 'node', precision: 'plant', hub: 'HB_SOUTH' },
};

beforeEach(() => {
  resetLiveForTests();
  for (const k of Object.keys(FILES)) delete FILES[k];
  FILES['meta.json'] = { generated: '2026-12-12', through: { prices: '2026-12-10' } };
  FILES['congestion/index.json'] = INDEX;
  FILES['congestion/constraints_2026.json'] = CONSTRAINTS_2026;
  FILES['congestion/nodes_2026.json'] = NODES_2026;
  FILES['congestion/projects.json'] = PROJECTS;
  vi.stubGlobal('fetch', vi.fn((url: string) => {
    const u = String(url);
    if (u.includes('node_index.json')) return json(NODE_INDEX);
    const path = u.split('/data/live/')[1]?.split('?')[0];
    return path && path in FILES ? json(FILES[path]) : json({}, 404);
  }));
  window.location.hash = '#/market/constraints';
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); window.location.hash = ''; });

const wrap = (ui: React.ReactNode) => render(<MantineProvider env="test">{ui}</MantineProvider>);

describe('ConstraintsView', () => {
  it('opens on the latest month with the most binding constraint chosen', async () => {
    wrap(<ConstraintsView year={2026} />);
    expect(await screen.findByTestId('constraints-view')).toBeTruthy();
    expect(screen.getByTestId('congestion-month').textContent).toBe('Dec 2026');
    const rows = screen.getAllByTestId('constraint-row');
    expect(rows[0].textContent).toContain('NELRIO');
    expect(rows[0].getAttribute('data-selected')).toBe('true');
    // the year tiles come from the file
    expect(screen.getByText('1,860 hours in 2026. NELRIO to RIOHONDO, 138 kV')).toBeTruthy();
    expect(screen.getByTestId('partial-month').textContent).toContain('Dec 2026 is a part month');
  });

  it('dates the constraint files apart from the prices', async () => {
    wrap(<ConstraintsView year={2026} />);
    expect((await screen.findByTestId('constraints-through')).textContent).toBe('Constraints through Dec 12, 2026');
  });

  it('says "associated with" and never "caused by"', async () => {
    wrap(<ConstraintsView year={2026} />);
    const view = await screen.findByTestId('constraints-view');
    expect(view.textContent).toContain('associated with');
    expect(view.textContent?.toLowerCase()).not.toMatch(/caused by|causes|because of/);
  });

  it('lights the nodes tied to the chosen constraint and names them', async () => {
    window.location.hash = '#/market/constraints?m=2026-09';
    wrap(<ConstraintsView year={2026} />);
    const rows = await screen.findAllByTestId('constraint-row');
    fireEvent.click(within(rows.find((r) => r.textContent?.includes('WESTEX'))!).getByRole('button'));
    await waitFor(() => expect(screen.getAllByTestId('map-node').map((n) => n.getAttribute('data-code'))).toEqual(['COYOTE_ESS1', 'OTHER_NODE']));
    const list = screen.getByTestId('map-list');
    expect(list.textContent).toContain('COYOTE_ESS1');
    expect(list.textContent).toContain('+$3.40/MWh');
    expect(window.location.hash).toContain('c=WESTEX');
  });

  it('changes the month with the slider and keeps the chosen constraint in the table when it did not bind', async () => {
    window.location.hash = '#/market/constraints?m=2026-09';
    wrap(<ConstraintsView year={2026} />);
    await screen.findByTestId('constraints-view');
    const rows = screen.getAllByTestId('constraint-row');
    fireEvent.click(within(rows.find((r) => r.textContent?.includes('WESTEX'))!).getByRole('button'));
    const slider = screen.getByRole('slider', { name: 'Month' });
    slider.focus();
    fireEvent.keyDown(slider, { key: 'Home' });
    await waitFor(() => expect(screen.getByTestId('congestion-month').textContent).toBe('Jan 2026'));
    expect(window.location.hash).toContain('m=2026-01');
    fireEvent.keyDown(slider, { key: 'ArrowRight' });
    await waitFor(() => expect(screen.getByTestId('congestion-month').textContent).toBe('Feb 2026'));
    // WESTEX did not bind in February, but it is still the chosen row
    const idle = screen.getAllByTestId('constraint-row').find((r) => r.textContent?.includes('WESTEX'))!;
    expect(idle.getAttribute('data-selected')).toBe('true');
    expect(idle.getAttribute('data-idle')).toBe('true');
  });

  it('lists the projects that may relieve the constraint, with passed dates flagged', async () => {
    wrap(<ConstraintsView year={2026} />);
    await screen.findByTestId('constraints-view');
    const dates = (await screen.findAllByTestId('project-date')).map((d) => d.textContent);
    expect(dates).toEqual(['Expected May 2027', 'In service Jan 2026', 'Mar 2026, date passed, not confirmed']);
    expect(screen.getAllByTestId('project-kind').map((k) => k.textContent)).toEqual(['Named in the project', 'Same county', 'Same county']);
    fireEvent.click(screen.getByRole('button', { name: 'Show all 4' }));
    expect(screen.getAllByTestId('project')).toHaveLength(4);
  });

  it('says so when node associations or projects are not published yet', async () => {
    delete FILES['congestion/nodes_2026.json'];
    delete FILES['congestion/projects.json'];
    wrap(<ConstraintsView year={2026} />);
    expect(await screen.findByTestId('nodes-missing')).toBeTruthy();
    expect(await screen.findByTestId('projects-missing')).toBeTruthy();
    expect(screen.getAllByTestId('constraint-row').length).toBeGreaterThan(0);
  });

  it('shows an honest empty state when no congestion data exists', async () => {
    delete FILES['congestion/index.json'];
    wrap(<ConstraintsView year={2026} />);
    expect(await screen.findByTestId('congestion-missing')).toBeTruthy();
    expect(screen.queryByTestId('constraints-table')).toBeNull();
  });

  it('falls back to the latest year with data and says so', async () => {
    wrap(<ConstraintsView year={2024} />);
    expect((await screen.findByTestId('year-note')).textContent).toContain('No constraint data for 2024; showing 2026.');
  });
});

describe('WhatDrives', () => {
  it('lists the top constraints for a node with contribution, binding hours and projects', async () => {
    wrap(<WhatDrives code="COYOTE_ESS1" kind="node" hub="HB_WEST" />);
    const rows = await screen.findAllByTestId('drive');
    expect(rows).toHaveLength(2);
    expect(within(rows[0]).getByTestId('drive-name').textContent).toBe('WESTEX');
    expect(rows[0].textContent).toContain('Associated with +$3.40/MWh of average basis in 2026');
    expect(rows[0].textContent).toContain('115 binding hours in 2026');
    expect(rows[0].textContent).toContain('West Texas export 765 kV');
    expect(rows[1].textContent).toContain('-$0.80/MWh');
    // the few-hours check: only the flagged row says most of it comes from a few extreme hours
    expect(within(rows[0]).queryByTestId('drive-few-hours')).toBeNull();
    expect(within(rows[1]).getByTestId('drive-few-hours').textContent).toContain('without the node\'s most extreme 0.5% of intervals it is -$0.10/MWh');
    expect(within(rows[0]).getByTestId('drive-name').getAttribute('href')).toBe('#/market/constraints?loc=COYOTE_ESS1&year=2026&c=WESTEX');
    // two projects at most per row until "Show all"
    expect(within(rows[1]).getAllByTestId('project')).toHaveLength(2);
  });

  it('switches year and says why when a node has no association', async () => {
    FILES['congestion/constraints_2025.json'] = { ...CONSTRAINTS_2026, year: 2025 };
    FILES['congestion/nodes_2025.json'] = { year: 2025, nodes: {} };
    wrap(<WhatDrives code="COYOTE_ESS1" kind="node" hub="HB_WEST" />);
    await screen.findAllByTestId('drive');
    fireEvent.click(screen.getByRole('button', { name: '2025' }));
    const none = await screen.findByTestId('drives-none');
    expect(none.textContent).toContain('No constraint is associated with COYOTE_ESS1');
  });

  it('says an interface cannot be matched to a project, instead of saying nothing is planned', async () => {
    FILES['congestion/projects.json'] = { ...PROJECTS, projects: PROJECTS.projects.filter((p) => p.id !== '4') };
    wrap(<WhatDrives code="COYOTE_ESS1" kind="node" hub="HB_WEST" />);
    const rows = await screen.findAllByTestId('drive');
    await waitFor(() => expect(within(rows[0]).getByTestId('projects-interface').textContent).toContain('does not list the lines inside an interface'));
  });

  it('says a hub has no premium of its own to explain', async () => {
    wrap(<WhatDrives code="HB_WEST" kind="hub" hub={null} />);
    expect((await screen.findByTestId('drives-hub')).textContent).toContain('HB_WEST is the price a node');
  });

  it('says so when the congestion files are not published', async () => {
    delete FILES['congestion/index.json'];
    wrap(<WhatDrives code="COYOTE_ESS1" kind="node" hub="HB_WEST" />);
    expect((await screen.findByTestId('drives-missing')).textContent).toContain('not published yet');
  });
});
