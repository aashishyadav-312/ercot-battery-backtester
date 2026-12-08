import type { Chip } from './delta';
import mine from './WhatIf.module.css';

/** The small "-31% vs base" pill under a KPI value. Nothing when there is no base to compare with. */
export function ChipView({ chip, id }: { chip: Chip | null | undefined; id: string }) {
  if (!chip) return null;
  return <span className={mine.chip} data-dir={chip.dir} data-testid={`chip-${id}`}>{chip.text}</span>;
}
