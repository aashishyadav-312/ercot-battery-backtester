// Learn after v7 has three views: Guide (pages/Guide.tsx, which ends with the Site guide and About sections below), Method (pages/Method.tsx,
// which ends with Limits) and Glossary. This file holds those sections and the Glossary page.
import type { ReactNode } from 'react';
import { Anchor, Button, Group, List, Paper, SimpleGrid, Stack, Text, Title } from '@mantine/core';
import { PageHeader } from './RunHeader';
import { Section } from '../components/Section';
import { buildHash, useApp } from '../state';
import type { Page } from '../shell/route';
import { glossaryEntries, SITE } from '../data/site';
import { START_DEFAULTS } from '../data/start';
import { yearLabel } from '../data/format';
import { TERMS } from '../copy/terms';
import { requestTour } from '../components/tour/steps';
import { SupportButton } from '../support/Support';
import { BookCall } from '../v6/contact/BookCall';

const ext = { target: '_blank', rel: 'noopener noreferrer' } as const;

const Lede = ({ children }: { children: ReactNode }) => <Text size="lg" c="dimmed" maw={700} lh={1.5}>{children}</Text>;

// ------------------------------------------------------------ Site guide

interface SiteCard { page: Page; title: string; answers: string; alt: string }

/** One card per page. The pictures in public/images/site-guide/ come from `npm run site-guide-images`, so they follow the UI. */
export const SITE_CARDS: SiteCard[] = [
  { page: 'home', title: 'Home', answers: 'Where do I start? Search a county, city or node and open its report.', alt: 'The top of Home: the headline answer and a map of Texas.' },
  { page: 'atlas', title: 'Nodes', answers: 'Where in Texas did the money come from? Every node with complete prices, on a map and in a table. Open any node as a report.', alt: 'The top of Nodes: a map of Texas with nodes coloured by revenue.' },
  { page: 'studio', title: 'Battery', answers: 'What would your own battery earn? Pick any node, then move the size, length, efficiency and year. Anything new solves again in your browser.', alt: 'The top of Battery: the battery settings and a preset run.' },
];

/** The common routes through the site, one line each, for a first visit. */
export const GUIDE_PATHS: { title: string; line: string }[] = [
  { title: 'I have a place in mind.', line: 'Search a county, city, node or latitude and longitude (press / on any page). A report shows what a battery there would have earned and who else is building nearby, then opens Battery or Market at the nearest node.' },
  { title: 'I want to see where the money was.', line: 'Open Nodes. Pick a year and a measure, click a node, then run a battery there or pin it to compare.' },
  { title: 'I want to see how real batteries did.', line: 'Open Fleet. Every operating battery, ranked by what it earned and how much of its node\'s opportunity it captured (an estimate from ERCOT\'s 60-day disclosure).' },
  { title: 'I want my own battery.', line: 'Open Battery. Choose a node and move the size, length, efficiency and year. Open Day to replay any one day, or Deal to set a toll offer against what the node earned on its own.' },
  { title: 'I want to read the prices.', line: 'Open Market. See prices by hour and month, and how they moved from year to year.' },
];

/** The views of the tabs that have more than one, one line each. */
export const SUB_TABS: { group: string; items: { label: string; page: Page; line: string }[] }[] = [
  {
    group: 'Nodes',
    items: [
      { label: 'Map', page: 'atlas', line: 'Every node on a map, with the screener beside it.' },
      { label: 'Report', page: 'report', line: 'One node on one page: its edge over its hub, how far it ranks and a range for the year.' },
    ],
  },
  {
    group: 'Battery',
    items: [
      { label: 'Run', page: 'studio', line: 'Your battery at any node: revenue, when it came in and how it charged.' },
      { label: 'Day', page: 'day', line: 'Replay one day: prices, charging and discharging, and state of charge.' },
      { label: 'Deal', page: 'deal', line: 'What the revenue means for a project: cost, financing and payback.' },
      { label: 'Large load', page: 'largeLoad', line: 'Size a battery against a big new load: what it takes to stay on.' },
    ],
  },
  {
    group: 'Market',
    items: [
      { label: 'Prices', page: 'prices', line: 'The prices themselves, by hour and month, and the spread a battery lives on.' },
      { label: 'Track record', page: 'track', line: 'How battery value moved from year to year, and a public record of next month\u2019s range from history, scored after the fact.' },
      { label: 'Constraints', page: 'constraints', line: 'Which transmission constraints bound each month, which nodes they were associated with, and the planned projects that may relieve them.' },
    ],
  },
  {
    group: 'Help',
    items: [
      { label: 'Method', page: 'method', line: 'The assumptions in plain words, what the model leaves out, and a check against real fleet revenue.' },
      { label: 'Glossary', page: 'glossary', line: 'Every term the site uses.' },
    ],
  },
];

function SiteCardView({ card }: { card: SiteCard }) {
  const { go } = useApp();
  const open = () => go(card.page, START_DEFAULTS);
  const href = buildHash(card.page, START_DEFAULTS);
  return (
    <Paper withBorder component="article" p={0} style={{ overflow: 'hidden' }}>
      <a href={href} tabIndex={-1} aria-hidden onClick={(e) => { e.preventDefault(); open(); }} style={{ display: 'block', borderBottom: '1px solid var(--app-hairline)', background: 'var(--app-canvas)' }}>
        <img src={`${import.meta.env.BASE_URL}images/site-guide/${card.page}.webp`} alt={card.alt} width={640} height={400} loading="lazy" style={{ display: 'block', width: '100%', height: 'auto' }} />
      </a>
      <Stack gap={8} p={{ base: 'md', sm: 'lg' }}>
        <Title order={3} fz={20} style={{ letterSpacing: '-0.014em' }}>{card.title}</Title>
        <Text size="sm" c="dimmed" lh={1.5}>{card.answers}</Text>
        <Anchor href={href} fw={600} size="sm" mt={4} onClick={(e) => { e.preventDefault(); open(); }}>Open {card.title} {'→'}</Anchor>
      </Stack>
    </Paper>
  );
}

/** The Site guide section of Learn > Guide: how the tabs fit together. No page header (the Guide page has one). */
export function SiteGuide() {
  const { go } = useApp();
  return (
    <Stack gap="xl" maw={1040}>
      <Lede>Each page answers one question. Links open the page for a 2-hour battery at Houston Hub in {yearLabel(START_DEFAULTS.year)}. On Battery, Day and Market you can change the place, the battery and the year, and the address always holds your choices, so a copied link opens the same view.</Lede>
      <div><Button variant="default" size="md" onClick={requestTour}>Take the tour</Button></div>
      <Section title="Four ways to start" order={3}>
        <List size="sm" spacing={8} listStyleType="none" data-testid="guide-paths">
          {GUIDE_PATHS.map((p) => (
            <List.Item key={p.title}>
              <Text span size="sm" fw={600}>{p.title}</Text>{' '}<Text span size="sm" c="dimmed">{p.line}</Text>
            </List.Item>
          ))}
        </List>
      </Section>
      <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="lg">
        {SITE_CARDS.map((c) => <SiteCardView key={c.page} card={c} />)}
      </SimpleGrid>
      <SimpleGrid cols={{ base: 1, md: 2 }} spacing="lg">
        {SUB_TABS.map((g) => (
          <Section key={g.group} title={`Inside ${g.group}`} order={3}>
            <List size="sm" spacing={8} listStyleType="none">
              {g.items.map((i) => (
                <List.Item key={i.page}>
                  <Anchor component="button" type="button" size="sm" fw={600} onClick={() => go(i.page, START_DEFAULTS)}>{i.label}</Anchor>
                  {' '}<Text span size="sm" c="dimmed">{i.line}</Text>
                </List.Item>
              ))}
            </List>
          </Section>
        ))}
      </SimpleGrid>
    </Stack>
  );
}

// ------------------------------------------------------------ Limits

/** The five points of Method's "What it leaves out", for a newcomer. */
export const LIMITS: { title: string; body: string }[] = [
  { title: 'Forecast error', body: 'Nobody knows tomorrow’s prices. The day-ahead plan uses day-ahead prices as its forecast, and a real forecast misses by more than that.' },
  { title: 'Ancillary services', body: 'Batteries are also paid to stand ready for the grid, not only to trade. The base results leave that income out. The revenue stack on Battery, Run adds it.' },
  { title: 'Grid and interconnection costs', body: 'Connecting to the grid costs money and takes time. Neither is counted, so every figure is revenue, not profit.' },
  { title: 'Battery wear', body: 'Real batteries lose capacity as they cycle. The model charges a flat degradation cost for each MWh discharged and keeps the battery at full capacity.' },
  { title: 'Market impact', body: 'The model assumes the battery does not move prices. A real fleet does, so this overstates what any one battery would see.' },
];

/** What a what-if is and is not. One paragraph on Limits, beside the five points above. */
export const WHAT_IF_NOTE = 'A what-if re-runs the same backtest on past prices after one change, such as smaller spreads, the best days removed or your own price curve. It shows how much a result leans on the conditions of that year. It is not a forecast: nothing in it says prices will look like that, and the answer is always shown beside the unchanged result so you can see the difference.';

/** The Limits section at the end of Learn > Method (`#/learn/method?s=limits`). */
export function Limits() {
  return (
    <Stack gap="lg" maw={880} id="limits" tabIndex={-1} component="section" aria-labelledby="limits-title" style={{ scrollMarginTop: 'calc(var(--app-header-h) + 16px)', outline: 'none' }}>
      <Stack gap={4}>
        <Title order={2} id="limits-title" fz={{ base: 24, sm: 30 }} style={{ letterSpacing: '-0.02em' }}>Limits</Title>
        <Lede>
          The numbers here are a ceiling for one kind of income, not a forecast. {TERMS.perfectForesight.label} is an upper bound: {TERMS.perfectForesight.definition}
          {' '}These are the other gaps.
        </Lede>
      </Stack>
      <Stack gap="sm">
        {LIMITS.map((l) => (
          <Paper key={l.title} withBorder p={{ base: 'md', sm: 'lg' }}>
            <Title order={3} fz={17} mb={4} style={{ letterSpacing: '-0.01em' }}>{l.title}</Title>
            <Text size="md" c="dimmed" lh={1.55} maw={760}>{l.body}</Text>
          </Paper>
        ))}
      </Stack>
      <Paper withBorder p={{ base: 'md', sm: 'lg' }}>
        <Title order={3} fz={17} mb={4} style={{ letterSpacing: '-0.01em' }} component="h3">What a what-if is</Title>
        <Text size="md" c="dimmed" lh={1.55} maw={760} data-testid="what-if-note">{WHAT_IF_NOTE}</Text>
      </Paper>
    </Stack>
  );
}

// ------------------------------------------------------------ Glossary

export function Glossary() {
  return (
    <Stack gap="lg" maw={1040}>
      <PageHeader title="Glossary">
        <Lede>Every term the site uses, in plain words, from A to Z. The info icons beside the numbers carry the same terms.</Lede>
      </PageHeader>
      <Paper withBorder p={{ base: 'md', sm: 'lg' }}>
        <SimpleGrid component="dl" cols={{ base: 1, md: 2 }} spacing="xl" verticalSpacing="md" my={0}>
          {glossaryEntries().map((g) => (
            <div key={g.id} id={`term-${g.id}`}>
              <Text component="dt" size="sm" fw={620} c="bright">{g.term}</Text>
              <Text component="dd" size="sm" c="dimmed" ml={0} lh={1.5}>
                {g.definition}
                {g.source && <> <Anchor size="sm" href={g.source} {...ext}>{g.citation ?? 'Source'}</Anchor>, as of {g.asOf}.</>}
              </Text>
            </div>
          ))}
        </SimpleGrid>
      </Paper>
    </Stack>
  );
}

// ------------------------------------------------------------ About

/** The About section at the end of Learn > Guide (`#/learn?s=about`). */
export function About() {
  const base = import.meta.env.BASE_URL;
  return (
    <Stack gap="lg" maw={880}>
      <Group align="flex-start" gap="xl" wrap="wrap">
        <picture>
          <source srcSet={`${base}images/aashish-yadav.webp`} type="image/webp" />
          <img
            src={`${base}images/aashish-yadav.jpg`} alt="Aashish Yadav" width={160} height={200} loading="lazy"
            style={{ display: 'block', width: 160, height: 200, objectFit: 'cover', borderRadius: 20 }}
          />
        </picture>
        <Stack gap="sm" style={{ flex: '1 1 320px', minWidth: 0 }}>
          <Text size="md" lh={1.6}>
            <b>{SITE.author}</b> is a final-year graduate student at Duke University studying energy economics and policy. His work and coursework focus on getting power onto the grid faster: utilities, independent power producers, project development and the grid itself.
          </Text>
          <Text size="md" lh={1.6}>
            Chargeline is an experiment he built for fun over Halloween 2026. It is an independent project, not affiliated with ERCOT or any company. Suggestions are welcome.
          </Text>
          <Group gap="xs" mt={4}>
            <Button component="a" href={SITE.linkedin} {...ext} variant="light" size="sm">LinkedIn</Button>
            <Button component="a" href={`mailto:${SITE.email}`} variant="light" size="sm">{SITE.email}</Button>
          </Group>
          <Text size="md" lh={1.6} mt="xs">
            Working on a site in ERCOT, or have a question about a result? Book a call.
          </Text>
          <Group gap="xs">
            <BookCall />
          </Group>
          <SupportButton variant="link" label="Support the project" />
        </Stack>
      </Group>

      <Section title="Data sources" order={3}>
        <List size="sm" spacing={6}>
          <List.Item>
            <b>ERCOT public data.</b> Real-time 15-minute settlement point prices and day-ahead hourly prices for five hubs and the resource
            nodes, from ERCOT&rsquo;s public archives and public API (reports NP6-905-CD and NP4-190-CD). ERCOT publishes these for public use;
            this site is not endorsed by ERCOT.
          </List.Item>
          <List.Item>
            <b>Open-source tools.</b> Data access with gridstatus, optimization with PuLP and the HiGHS solver, and the site with React, Mantine and
            Apache ECharts.
          </List.Item>
          <List.Item>
            <b>Published benchmarks</b> used for the check on the <Anchor size="sm" href="#/learn/method">Method</Anchor> page are cited there.
          </List.Item>
        </List>
      </Section>

      <Section title="Privacy" order={3}>
        <Text size="sm">
          Page views are counted with GoatCounter, a privacy-friendly service that sets no cookies and stores no personal data. Your colour-scheme
          choice is saved in your browser only.
        </Text>
      </Section>
    </Stack>
  );
}
