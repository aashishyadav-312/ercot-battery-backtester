import { Paper, Stack, Title } from '@mantine/core';

/** A titled card used by the Method, Learn and V4 Method pages. */
/** `order` is the heading level; use 3 when the card sits under a page section's own h2. */
export function Section({ title, children, order = 2 }: { title: string; children: React.ReactNode; order?: 2 | 3 }) {
  return (
    <Paper withBorder p={{ base: 'md', sm: 'lg' }} component="section">
      <Title order={order} fz={20} mb="sm" style={{ letterSpacing: '-0.014em' }}>{title}</Title>
      <Stack gap="sm">{children}</Stack>
    </Paper>
  );
}
