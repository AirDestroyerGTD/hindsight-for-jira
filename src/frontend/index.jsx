import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Box, Button, DynamicTable, Heading, HorizontalBarChart, Inline, Lozenge, SectionMessage,
  Spinner, Stack, Tab, TabList, TabPanel, Tabs, Text, xcss,
} from '@forge/react';
import { invoke } from '@forge/bridge';

const KIND_LOZENGE = {
  created: { label: 'Created', appearance: 'new' },
  status: { label: 'Status', appearance: 'inprogress' },
  assignee: { label: 'Owner', appearance: 'default' },
  priority: { label: 'Priority', appearance: 'moved' },
  comment: { label: 'Comment', appearance: 'default' },
  resolved: { label: 'Resolved', appearance: 'success' },
  reopened: { label: 'Reopened', appearance: 'removed' },
  link: { label: 'Link', appearance: 'default' },
};

const statBox = xcss({
  padding: 'space.150',
  borderRadius: 'border.radius',
  backgroundColor: 'color.background.neutral',
  minWidth: '120px',
});

const formatWhen = iso => new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });

function duration(millis) {
  if (millis == null) return 'n/a';
  const m = Math.round(millis / 60000);
  if (m < 60) return `${Math.max(m, 1)}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ${m % 60}m`;
  return `${Math.floor(h / 24)}d ${h % 24}h`;
}

function Stat({ label, value }) {
  return (
    <Box xcss={statBox}>
      <Stack space="space.050">
        <Text size="small" color="color.text.subtle">{label}</Text>
        <Heading size="small">{value}</Heading>
      </Stack>
    </Box>
  );
}

function Timeline({ events }) {
  const rows = events.map((e, i) => ({
    key: `e${i}`,
    cells: [
      { key: 'when', content: <Text size="small">{formatWhen(e.at)}</Text> },
      { key: 'kind', content: <Lozenge appearance={(KIND_LOZENGE[e.kind] || KIND_LOZENGE.link).appearance}>{(KIND_LOZENGE[e.kind] || { label: e.kind }).label}</Lozenge> },
      { key: 'who', content: <Text size="small">{e.actor}</Text> },
      { key: 'what', content: <Text>{e.text}</Text> },
    ],
  }));
  return (
    <DynamicTable
      head={{ cells: [{ key: 'when', content: 'When' }, { key: 'kind', content: 'Event' }, { key: 'who', content: 'Who' }, { key: 'what', content: 'What happened' }] }}
      rows={rows}
      rowsPerPage={12}
    />
  );
}

function Similar({ matches }) {
  if (!matches?.length) {
    return <SectionMessage appearance="information"><Text>No resolved issue from the last year shares keywords, labels or components with this one.</Text></SectionMessage>;
  }
  return (
    <Stack space="space.200">
      {matches.map(m => (
        <Box key={m.key} xcss={statBox}>
          <Stack space="space.075">
            <Inline space="space.100" alignBlock="center">
              <Heading size="xsmall">{m.key}</Heading>
              {m.resolution && <Lozenge appearance="success">{m.resolution}</Lozenge>}
              {m.timeToResolve && <Text size="small" color="color.text.subtle">fixed in {m.timeToResolve}</Text>}
            </Inline>
            <Text>{m.summary}</Text>
            {m.howItEnded && <Text size="small" color="color.text.subtle">Last word: “{m.howItEnded}”</Text>}
          </Stack>
        </Box>
      ))}
    </Stack>
  );
}

function App() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = () => {
    setLoading(true);
    invoke('getAnalysis').then(setData).catch(err => setData({ error: err.message })).finally(() => setLoading(false));
  };
  useEffect(load, []);

  if (loading) return <Inline space="space.100" alignBlock="center"><Spinner size="small" /><Text>Reconstructing what happened…</Text></Inline>;
  if (data?.error) return <SectionMessage appearance="warning"><Text>{data.error}</Text></SectionMessage>;

  const { metrics, events, similar, summary } = data;
  const chartData = metrics.timeInStatus.map(s => ({ status: s.status, hours: Math.round((s.millis / 3600000) * 10) / 10 }));

  return (
    <Stack space="space.200">
      <Text>{summary}.</Text>
      <Inline space="space.100" shouldWrap>
        <Stat label="First response" value={duration(metrics.timeToFirstResponse)} />
        <Stat label={metrics.timeToResolve != null ? 'Time to resolve' : 'Open for'} value={duration(metrics.timeToResolve ?? metrics.openFor)} />
        <Stat label="Handoffs" value={String(metrics.handoffs)} />
        <Stat label="Reopened" value={String(metrics.reopenCount)} />
      </Inline>
      <Tabs id="hindsight-tabs">
        <TabList>
          <Tab>Timeline ({events.length})</Tab>
          <Tab>Where time went</Tab>
          <Tab>Seen before? ({similar.length})</Tab>
        </TabList>
        <TabPanel><Box padding="space.100"><Timeline events={events} /></Box></TabPanel>
        <TabPanel>
          <Box padding="space.100">
            {chartData.length
              ? <HorizontalBarChart data={chartData} xAccessor="hours" yAccessor="status" title="Hours in each status" height={Math.max(160, chartData.length * 48)} />
              : <Text>No status changes yet.</Text>}
          </Box>
        </TabPanel>
        <TabPanel><Box padding="space.100"><Similar matches={similar} /></Box></TabPanel>
      </Tabs>
      <Inline space="space.100" alignBlock="center">
        <Button appearance="subtle" onClick={load}>Refresh</Button>
        <Text size="small" color="color.text.subtle">Ask the Hindsight agent in Rovo chat to draft a blameless postmortem from this timeline.</Text>
      </Inline>
    </Stack>
  );
}

ForgeReconciler.render(<React.StrictMode><App /></React.StrictMode>);
