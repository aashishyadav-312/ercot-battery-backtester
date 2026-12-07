import { useRef, type ReactNode } from 'react';
import { Button, Group, Text } from '@mantine/core';
import type { ECharts, EChartsCoreOption } from 'echarts/core';
import { Card } from '../../components/Card';
import { Chart, type ChartTheme } from '../../components/Chart';
import { IconDownload } from '../../components/Icons';
import { csvFilename, rowsToTable, type CsvRow } from './chartCsv';
import { chartToPng, downloadBlob } from './png';

interface Props {
  title: string;
  /** One line, "what this shows". Every chart has one. */
  subtitle: string;
  /** A caveat that belongs beside these numbers, shown under the chart. */
  note?: ReactNode;
  /** The chart, as an echarts option or a function of the chart theme. */
  option: EChartsCoreOption | ((t: ChartTheme) => EChartsCoreOption);
  /** The rows behind the chart. Return undefined while data is loading. Each row is one object; its keys are the column names. */
  csv?: () => CsvRow[] | undefined;
  height?: number;
  /** Small controls above the chart (a switch, a picker). Drawn again in the expanded view. */
  controls?: ReactNode;
  /** Text for screen readers; defaults to the title and subtitle. */
  label?: string;
  /** Called for a click on a chart element (echarts' event payload). */
  onClick?: (params: { componentType?: string; seriesType?: string; data?: unknown }) => void;
}

/**
 * A chart in a card: title, a one-line "what this shows", the chart, an optional caveat, and a small toolbar to take the numbers
 * (Download CSV) or the picture (Download PNG) away. Wraps the existing Card and Chart, so it looks and behaves like every other card.
 */
export function ChartCard({ title, subtitle, note, option, csv, height = 320, controls, label, onClick }: Props) {
  const chart = useRef<ECharts | null>(null);
  const build = typeof option === 'function' ? option : () => option;
  const toolbar = (
    <Group justify="space-between" align="center" gap="xs" mt="sm" wrap="wrap">
      <Text size="xs" c="dimmed" lh={1.45} style={{ flex: 1, minWidth: 180 }}>{note}</Text>
      <Button
        variant="subtle" color="gray" size="compact-sm" leftSection={<IconDownload />} aria-label={`Download ${title} as PNG`}
        onClick={() => { const c = chart.current; if (c) void chartToPng(c, getComputedStyle(document.documentElement).getPropertyValue('--panel').trim() || 'transparent').then((b) => downloadBlob(`${csvFilename(title).replace(/\.csv$/, '')}.png`, b)); }}
      >
        Download PNG
      </Button>
    </Group>
  );
  return (
    <Card
      title={title}
      subtitle={subtitle}
      csv={csv ? () => {
        const rows = csv();
        if (!rows) return undefined;
        const t = rowsToTable(rows);
        return { filename: csvFilename(title), headers: t.headers, rows: t.rows };
      } : undefined}
      footer={toolbar}
    >
      {(expanded) => (
        <>
          {controls && <Group gap="sm" mb="sm" wrap="wrap" align="flex-end">{controls}</Group>}
          <Chart build={build} height={expanded ? 560 : height} label={label ?? `${title}. ${subtitle}`} onClick={onClick} onChartReady={(c) => { chart.current = c; }} />
        </>
      )}
    </Card>
  );
}
