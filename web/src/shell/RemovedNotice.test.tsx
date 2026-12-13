// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import { useState, type ReactNode } from 'react';
import { resolveHash } from './route';

let current: { notices: string[]; dismissNotices: () => void } = { notices: [], dismissNotices: () => {} };
vi.mock('../state', () => ({ useApp: () => current }));
import { RemovedNotice } from './RemovedNotice';

beforeAll(() => {
  window.matchMedia ??= ((q: string) => ({ matches: false, media: q, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false })) as never;
});
afterEach(cleanup);

function Harness({ children }: { children: ReactNode }) { return <MantineProvider>{children}</MantineProvider>; }

describe('RemovedNotice', () => {
  it('says nothing when the address had nothing removed', () => {
    current = { notices: resolveHash('#/battery?loc=HB_WEST&ws=70').dropped, dismissNotices: () => {} };
    render(<Harness><RemovedNotice /></Harness>);
    expect(screen.queryByTestId('removed-note')).toBeNull();
  });

  it('names the removed best-days option once and goes away when dismissed', () => {
    function Live() {
      const [n, setN] = useState(resolveHash('#/battery?loc=HB_WEST&wd=5').dropped);
      current = { notices: n, dismissNotices: () => setN([]) };
      return <RemovedNotice />;
    }
    render(<Harness><Live /></Harness>);
    expect(screen.getByTestId('removed-note').textContent).toContain('removed the best days');
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByTestId('removed-note')).toBeNull();
  });
});
