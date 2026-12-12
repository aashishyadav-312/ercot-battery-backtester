// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { DATA_URL, liveUrl, loadLive, loadMeta, resetLiveForTests, useLive, useMeta } from './live';

const META = { generated: '2026-12-12', through: { prices: '2026-12-05' } };

function stub(files: Record<string, unknown>) {
  const fetchMock = vi.fn(async (url: string) => {
    const path = String(url).replace(DATA_URL, '').replace(/\?.*$/, '');
    return path in files ? new Response(JSON.stringify(files[path])) : new Response('not found', { status: 404 });
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

beforeEach(() => resetLiveForTests());
afterEach(() => vi.unstubAllGlobals());

describe('liveUrl', () => {
  it('joins the data base and the path, with no double slash', () => {
    expect(DATA_URL.endsWith('/')).toBe(true);
    expect(liveUrl('prices/nodes/index.json')).toBe(`${DATA_URL}prices/nodes/index.json`);
    expect(liveUrl('/meta.json')).toBe(`${DATA_URL}meta.json`);
  });

  it('adds ?v=<generated> once meta.json has been read', async () => {
    stub({ 'meta.json': META });
    await loadMeta();
    expect(liveUrl('runs/index.json')).toBe(`${DATA_URL}runs/index.json?v=2026-12-12`);
    expect(liveUrl('a.json?x=1')).toBe(`${DATA_URL}a.json?x=1&v=2026-12-12`);
  });
});

describe('loadMeta', () => {
  it('reads meta.json once', async () => {
    const f = stub({ 'meta.json': META });
    expect(await loadMeta()).toEqual(META);
    await loadMeta();
    expect(f).toHaveBeenCalledTimes(1);
  });

  it('is undefined, not an error, when the file is missing or unreadable', async () => {
    stub({});
    expect(await loadMeta()).toBeUndefined();
    resetLiveForTests();
    stub({ 'meta.json': { nonsense: true } });
    expect(await loadMeta()).toBeUndefined();
    expect(liveUrl('x.json')).toBe(`${DATA_URL}x.json`);
  });
});

describe('loadLive', () => {
  it('caches per path and sends the version', async () => {
    const f = stub({ 'meta.json': META, 'runs/index.json': { files: [] } });
    expect(await loadLive('runs/index.json')).toEqual({ files: [] });
    expect(await loadLive('runs/index.json')).toEqual({ files: [] });
    const urls = f.mock.calls.map(([u]) => String(u));
    expect(urls.filter((u) => u.includes('runs/index.json'))).toEqual([`${DATA_URL}runs/index.json?v=2026-12-12`]);
  });

  it('rejects on 404 and retries on the next call', async () => {
    stub({ 'meta.json': META });
    await expect(loadLive('missing.json')).rejects.toThrow('HTTP 404');
    stub({ 'meta.json': META, 'missing.json': { ok: 1 } });
    expect(await loadLive('missing.json')).toEqual({ ok: 1 });
  });
});

describe('hooks', () => {
  it('useLive loads, and waits on null', async () => {
    stub({ 'meta.json': META, 'a.json': { n: 1 } });
    const idle = renderHook(() => useLive(null));
    expect(idle.result.current).toEqual({ loading: false });
    const r = renderHook(() => useLive<{ n: number }>('a.json'));
    expect(r.result.current.loading).toBe(true);
    await waitFor(() => expect(r.result.current.data).toEqual({ n: 1 }));
    const bad = renderHook(() => useLive('nope.json'));
    await waitFor(() => expect(bad.result.current.error).toContain('HTTP 404'));
  });

  it('useMeta returns meta.json', async () => {
    stub({ 'meta.json': META });
    const r = renderHook(() => useMeta());
    expect(r.result.current).toBeUndefined();
    await waitFor(() => expect(r.result.current).toEqual(META));
  });
});
