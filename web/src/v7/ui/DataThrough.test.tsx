// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { DataThrough } from './DataThrough';

let through: string | undefined;
vi.mock('../data/live', () => ({ useMeta: () => (through ? { generated: 'x', through: { prices: through } } : undefined) }));
afterEach(() => { cleanup(); through = undefined; });

describe('<DataThrough />', () => {
  it('reads the date from meta.json', () => {
    through = '2026-12-10';
    render(<DataThrough now={new Date('2026-12-12T12:00:00Z')} />);
    expect(screen.getByTestId('data-through').textContent).toBe('Data through Dec 10, 2026');
    expect(screen.getByTestId('data-through').hasAttribute('data-stale')).toBe(false);
    expect(screen.queryByRole('note')).toBeNull();
  });

  it('is marked stale with a note after 45 days', () => {
    through = '2026-10-01';
    render(<DataThrough now={new Date('2026-12-12T12:00:00Z')} />);
    expect(screen.getByTestId('data-through').getAttribute('data-stale')).toBe('true');
    expect(screen.getByRole('note').textContent).toContain('72 days old');
  });

  it('takes a date from the page when there is no meta, and renders nothing with no date at all', () => {
    const { container, rerender } = render(<DataThrough through="2026-12-01" now={new Date('2026-12-12T12:00:00Z')} />);
    expect(container.textContent).toBe('Data through Dec 1, 2026');
    rerender(<DataThrough />);
    expect(container.textContent).toBe('');
  });
});
