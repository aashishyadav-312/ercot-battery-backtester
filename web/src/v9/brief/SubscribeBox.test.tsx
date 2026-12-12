// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import { WATCH_KEY, resetWatchForTests } from '../watch/store';
import { BUTTONDOWN_USER, SUBSCRIBE_URL, WATCH_FIELD } from './config';
import { SubscribeBox, watchQuery } from './SubscribeBox';

window.matchMedia ??= ((q: string) => ({ matches: false, media: q, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false })) as never;

const open = (where: 'watch' | 'report' = 'watch') => render(<MantineProvider><SubscribeBox where={where} /></MantineProvider>);
const seed = (v: unknown) => { window.localStorage.setItem(WATCH_KEY, JSON.stringify(v)); resetWatchForTests(); };

beforeEach(() => { window.localStorage.clear(); resetWatchForTests(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('watchQuery', () => {
  it('is the address query of the watchlist, empty when nothing is watched', () => {
    expect(watchQuery({ nodes: ['HB_NORTH', 'OLMITO_RN'], assets: ['X1'] })).toBe('n=HB_NORTH,OLMITO_RN&a=X1');
    expect(watchQuery({ nodes: [], assets: ['X1'] })).toBe('a=X1');
    expect(watchQuery({ nodes: [], assets: [] })).toBe('');
  });
});

describe('SubscribeBox', () => {
  it('posts the address to Buttondown in a new tab, with the embed flag', () => {
    open();
    const form = screen.getByTestId('subscribe-form') as HTMLFormElement;
    expect(form.getAttribute('action')).toBe(SUBSCRIBE_URL);
    expect(SUBSCRIBE_URL).toContain(`/embed-subscribe/${BUTTONDOWN_USER}`);
    expect(form.method).toBe('post');
    expect(form.target).toBe('_blank');
    expect((form.querySelector('[name=embed]') as HTMLInputElement).value).toBe('1');
    const email = screen.getByTestId('subscribe-email') as HTMLInputElement;
    expect(email.type).toBe('email');
    expect(email.required).toBe(true);
    expect(screen.getByLabelText('Email address')).toBe(email);
  });

  it('says what they get, how often, how to stop and where the address goes', () => {
    open();
    const text = screen.getByTestId('subscribe-box').textContent ?? '';
    expect(text).toContain('every Monday');
    expect(text).toContain('One short email a week');
    expect(text).toContain('Stop any time');
    expect(text).toContain('Your address goes to Buttondown');
    expect(screen.getByRole('link', { name: /Atom feed/ }).getAttribute('href')).toMatch(/digest\/feed\.xml/);
  });

  it('sends no watchlist field when nothing is watched', () => {
    open();
    expect(screen.queryByTestId('subscribe-watch')).toBeNull();
    expect(screen.queryByTestId('subscribe-include')).toBeNull();
  });

  it('carries the watchlist as subscriber metadata, and leaves it out when the box is unticked', () => {
    seed({ nodes: ['HB_NORTH', 'OLMITO_RN'], assets: ['X1'], runs: [] });
    open('report');
    const hidden = screen.getByTestId('subscribe-watch') as HTMLInputElement;
    expect(hidden.name).toBe(WATCH_FIELD);
    expect(hidden.value).toBe('n=HB_NORTH,OLMITO_RN&a=X1');
    expect(screen.getByText(/Link my watchlist \(3 items\)/)).toBeTruthy();
    fireEvent.click(screen.getByTestId('subscribe-include'));
    expect(screen.queryByTestId('subscribe-watch')).toBeNull();
  });

  it('counts a sign-up attempt once, in GoatCounter when it is loaded', () => {
    const goat = vi.fn();
    (window as unknown as { goatcounter: unknown }).goatcounter = { count: goat };
    open();
    const form = screen.getByTestId('subscribe-form');
    const submit = vi.fn((e: Event) => e.preventDefault()); // jsdom has no navigation
    form.addEventListener('submit', submit);
    act(() => { fireEvent.submit(form); });
    expect(goat).toHaveBeenCalledTimes(1);
    expect(goat.mock.calls[0][0]).toMatchObject({ path: 'brief-subscribe', event: true });
    delete (window as unknown as { goatcounter?: unknown }).goatcounter;
  });
});
