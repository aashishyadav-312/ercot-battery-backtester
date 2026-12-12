// Placeholder (v7 Step 3). Step 6 replaces the body with the range simulator and keeps these props, which the report page passes in.
import { Paper, Text } from '@mantine/core';

export interface RangeCardProps { code: string; dur: 1 | 2 | 4 }

export function RangeCard({ code, dur }: RangeCardProps) {
  return (
    <Paper withBorder p="lg" data-testid="range-card" data-code={code} data-dur={dur}>
      <Text c="dimmed" size="sm">The P90, P50 and P10 range for {code} is on its way.</Text>
    </Paper>
  );
}
