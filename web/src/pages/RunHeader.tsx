// Page header shared by the pages that are not tools (Method, Day replay, Economics and others): the page name and an
// optional lede under it. The hero sentence, status line and KPI row of the retired one-run Research pages are gone (v6 Step 11).
import type { ReactNode } from 'react';
import { Stack, Title } from '@mantine/core';

/** Page header: the page name, then whatever the page puts under it. */
export function PageHeader({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <Stack gap="sm" mb="xs" pt={{ base: 'xs', md: 'md' }}>
      <Title order={1} fz={{ base: 32, md: 40 }}>{title}</Title>
      {children}
    </Stack>
  );
}
