import { useMemo } from 'react';
import { Group, Select, Text } from '@mantine/core';
import { HUBS_LABEL, NODES_LABEL } from '../../copy/terms';
import { describeLocation, matchesLocation, useCatalog, type CatalogLocation } from './catalog';

/** Section titles of the list, in order. */
export const LOCATION_GROUPS = { hub: HUBS_LABEL, zone: 'Load zones', node: NODES_LABEL } as const;

/** Most rows the open list draws at once. The full list is searchable; this keeps a 600-node list quick. */
const SHOWN = 80;

interface Props {
  value: string;
  onChange: (code: string) => void;
  /** Shown while no location is picked. */
  placeholder?: string;
  label?: string;
  size?: 'xs' | 'sm' | 'md';
  w?: number | string;
  /** Locations to offer instead of the full catalog (tests, or a page that wants only those with a given year). */
  locations?: CatalogLocation[];
}

/**
 * Searchable list of every location from `listLocations()`: Hubs, Load zones, Nodes. Each row shows the load zone and county where
 * they are known. Type a code, a zone or a county to filter.
 */
export function LocationPicker({ value, onChange, label = 'Location', size = 'sm', w, locations, placeholder }: Props) {
  const loaded = useCatalog();
  const list = locations ?? loaded;
  const byCode = useMemo(() => new Map((list ?? []).map((l) => [l.code, l])), [list]);
  const data = useMemo(() => {
    const groups = (['hub', 'zone', 'node'] as const).map((kind) => ({
      group: LOCATION_GROUPS[kind],
      items: (list ?? []).filter((l) => l.kind === kind).map((l) => ({ value: l.code, label: l.code })),
    }));
    // The scenario may name a place that is not in the list yet (the list is still loading); keep it selectable.
    const known = new Set((list ?? []).map((l) => l.code));
    return value && !known.has(value) ? [{ group: 'Current', items: [{ value, label: value }] }, ...groups.filter((g) => g.items.length)] : groups.filter((g) => g.items.length);
  }, [list, value]);

  return (
    <Select
      size={size} w={w} label={label} aria-label={label} placeholder={placeholder} searchable allowDeselect={false} limit={SHOWN}
      comboboxProps={{ withinPortal: true }}
      data={data} value={value || null} onChange={(v) => v && onChange(v)}
      nothingFoundMessage={list ? 'No location matches' : 'Loading locations'}
      filter={({ options, search }) =>
        options.map((o) => {
          if ('group' in o) return { ...o, items: o.items.filter((i) => { const l = byCode.get(i.value); return l ? matchesLocation(l, search) : i.value.toLowerCase().includes(search.trim().toLowerCase()); }) };
          return o;
        }).filter((o) => !('group' in o) || o.items.length > 0)
      }
      renderOption={({ option }) => {
        const l = byCode.get(option.value);
        return (
          <Group gap={8} justify="space-between" wrap="nowrap" style={{ width: '100%' }}>
            <Text size="sm" fw={600}>{option.value}</Text>
            {l && <Text size="xs" c="dimmed" truncate>{describeLocation(l)}</Text>}
          </Group>
        );
      }}
    />
  );
}
