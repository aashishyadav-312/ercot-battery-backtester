import { describe, expect, it } from 'vitest';
import { STALE_DAYS, dataThroughView } from './dataThrough';

const at = (iso: string) => new Date(`${iso}T15:00:00Z`);

describe('Data through', () => {
  it('names the date and is not stale on the day, or a month later', () => {
    const v = dataThroughView('2026-12-10', at('2026-12-12'))!;
    expect([v.label, v.ageDays, v.stale, v.note]).toEqual(['Data through Dec 10, 2026', 2, false, null]);
    expect(dataThroughView('2026-11-12', at('2026-12-12'))!.stale).toBe(false);
  });

  it('turns yellow after 45 days, not on the 45th', () => {
    expect(STALE_DAYS).toBe(45);
    expect(dataThroughView('2026-10-28', at('2026-12-12'))!.ageDays).toBe(45);
    expect(dataThroughView('2026-10-28', at('2026-12-12'))!.stale).toBe(false);
    const late = dataThroughView('2026-10-27', at('2026-12-12'))!;
    expect([late.ageDays, late.stale]).toEqual([46, true]);
    expect(late.note).toContain('46 days old');
  });

  it('never shows a future date as negative age, and shows nothing for a missing or malformed date', () => {
    expect(dataThroughView('2026-12-20', at('2026-12-12'))!.ageDays).toBe(0);
    for (const bad of [undefined, null, '', 'Dec 10', '2026-13-45', '2026/12/10']) expect(dataThroughView(bad, at('2026-12-12')), String(bad)).toBeNull();
  });
});
