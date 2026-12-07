import { Paper, Stack, Text } from '@mantine/core';
import { PageHeader } from '../../pages/RunHeader';

interface Props {
  title: string;
  /** One line: what this page will answer. */
  description: string;
}

/** The card a page shows until a later step fills it. Said plainly, so nobody mistakes it for a broken page. */
export function Placeholder({ title, description }: Props) {
  return (
    <Stack gap="lg" maw={760}>
      <PageHeader title={title} />
      <Paper withBorder p={{ base: 'md', sm: 'lg' }} role="status" data-placeholder>
        <Text fw={600} c="bright">Coming in this release</Text>
        <Text size="sm" c="dimmed" mt={4} lh={1.5}>{description}</Text>
      </Paper>
    </Stack>
  );
}
