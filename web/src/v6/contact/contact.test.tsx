// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { bookCallHref, CALL_MAILTO } from '../config/contact';
import { isPreviewBase } from '../config/preview';
import { BookCall } from './BookCall';

afterEach(() => { cleanup(); delete (window as unknown as { goatcounter?: unknown }).goatcounter; });

describe('bookCallHref', () => {
  it('uses the booking page when one is set', () => {
    expect(bookCallHref('https://calendar.app.google/abc')).toBe('https://calendar.app.google/abc');
  });
  it('falls back to an email when it is empty', () => {
    expect(bookCallHref('')).toBe(CALL_MAILTO);
    expect(bookCallHref('  ')).toBe(CALL_MAILTO);
    expect(CALL_MAILTO).toMatch(/^mailto:.+\?subject=Chargeline%20call$/);
  });
});

describe('isPreviewBase', () => {
  it('is true only for the /v6/ build', () => {
    expect(isPreviewBase('/ercot-battery-backtester/v6/')).toBe(true);
    expect(isPreviewBase('/ercot-battery-backtester/v7/')).toBe(true);
    expect(isPreviewBase('/ercot-battery-backtester/')).toBe(false);
    expect(isPreviewBase('/')).toBe(false);
  });
});

describe('BookCall', () => {
  it('counts a click as a GoatCounter event', () => {
    const count = vi.fn();
    (window as unknown as { goatcounter: unknown }).goatcounter = { count };
    render(<BookCall />);
    const a = screen.getByRole('link', { name: 'Book a call with Aashish' });
    a.addEventListener('click', (e) => e.preventDefault());
    fireEvent.click(a);
    expect(count).toHaveBeenCalledWith({ path: 'book-call', title: 'Book a call', event: true });
  });
  it('does not throw when GoatCounter is missing or fails', () => {
    (window as unknown as { goatcounter: unknown }).goatcounter = { count: () => { throw new Error('blocked'); } };
    render(<BookCall variant="text" />);
    const a = screen.getByRole('link', { name: 'Book a call' });
    a.addEventListener('click', (e) => e.preventDefault());
    expect(() => fireEvent.click(a)).not.toThrow();
  });
});
