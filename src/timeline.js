// Pure functions that turn raw Jira REST responses into an incident timeline and metrics.
// No Forge imports here, so everything is unit-testable with plain fixtures.

const TRACKED_FIELDS = new Set(['status', 'assignee', 'priority', 'resolution', 'Link', 'labels', 'Component']);

export function adfToText(node) {
  if (!node) return '';
  if (typeof node === 'string') return node;
  if (node.type === 'text') return node.text || '';
  if (node.type === 'mention') return node.attrs?.text || '@someone';
  if (node.type === 'hardBreak') return '\n';
  const inner = (node.content || []).map(adfToText).join('');
  return ['paragraph', 'heading', 'listItem', 'codeBlock', 'blockquote'].includes(node.type) ? inner + '\n' : inner;
}

const excerpt = (text, max = 160) => {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length > max ? clean.slice(0, max - 1).trimEnd() + '…' : clean;
};

const ms = iso => new Date(iso).getTime();

export function formatDuration(millis) {
  if (millis == null || Number.isNaN(millis)) return 'n/a';
  if (millis < 60000) return '<1m';
  const minutes = Math.round(millis / 60000);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours < 24) return rest ? `${hours}h ${rest}m` : `${hours}h`;
  const days = Math.floor(hours / 24);
  const h = hours % 24;
  return h ? `${days}d ${h}h` : `${days}d`;
}

// issue: GET /rest/api/3/issue/{key}; changelog: array of histories; comments: array of comments.
export function buildTimeline(issue, changelog = [], comments = [], now = Date.now()) {
  const f = issue.fields;
  const reporterId = f.reporter?.accountId;
  const events = [{
    at: f.created,
    kind: 'created',
    actor: f.reporter?.displayName || 'Unknown',
    text: `Created as ${f.issuetype?.name || 'issue'} with ${f.priority?.name || 'no'} priority: "${f.summary}"`,
  }];

  for (const history of changelog) {
    for (const item of history.items || []) {
      if (!TRACKED_FIELDS.has(item.field)) continue;
      const actor = history.author?.displayName || 'Automation';
      const from = item.fromString || 'none';
      const to = item.toString || 'none';
      let kind = item.field.toLowerCase();
      let text;
      if (item.field === 'status') text = `Status ${from} → ${to}`;
      else if (item.field === 'assignee') text = item.toString ? `Assigned to ${to}` : `Unassigned (was ${from})`;
      else if (item.field === 'priority') text = `Priority ${from} → ${to}`;
      else if (item.field === 'resolution') {
        kind = item.toString ? 'resolved' : 'reopened';
        text = item.toString ? `Resolved as ${to}` : `Reopened (resolution ${from} cleared)`;
      } else if (item.field === 'Link') text = item.toString ? `Linked: ${to}` : `Unlinked: ${from}`;
      else text = `${item.field}: ${from} → ${to}`;
      events.push({ at: history.created, kind, actor, text, from: item.fromString, to: item.toString });
    }
  }

  for (const c of comments) {
    events.push({
      at: c.created,
      kind: 'comment',
      actor: c.author?.displayName || 'Unknown',
      byReporter: c.author?.accountId === reporterId,
      text: excerpt(adfToText(c.body)),
    });
  }

  events.sort((a, b) => ms(a.at) - ms(b.at));
  return { events, metrics: computeMetrics(issue, events, now) };
}

export function computeMetrics(issue, events, now = Date.now()) {
  const f = issue.fields;
  const created = ms(f.created);
  const resolvedAt = f.resolutiondate ? ms(f.resolutiondate) : null;

  // First response: the first thing someone other than the reporter did.
  const firstResponse = events.find(e =>
    (e.kind === 'comment' && !e.byReporter) ||
    (e.kind === 'assignee' && e.to) ||
    (e.kind === 'status' && e.actor !== f.reporter?.displayName));

  // Time spent in each status, walking the status changes in order.
  const timeInStatus = {};
  const statusChanges = events.filter(e => e.kind === 'status');
  let current = statusChanges[0]?.from || f.status?.name || 'Unknown';
  let since = created;
  for (const change of statusChanges) {
    timeInStatus[current] = (timeInStatus[current] || 0) + (ms(change.at) - since);
    current = change.to;
    since = ms(change.at);
  }
  // An open issue is still accumulating time in its current status.
  if (!resolvedAt) timeInStatus[current] = (timeInStatus[current] || 0) + (now - since);

  const statusList = Object.entries(timeInStatus).map(([status, millis]) => ({ status, millis, label: formatDuration(millis) }))
    .sort((a, b) => b.millis - a.millis);

  return {
    timeToFirstResponse: firstResponse ? ms(firstResponse.at) - created : null,
    firstResponder: firstResponse?.actor || null,
    timeToResolve: resolvedAt ? resolvedAt - created : null,
    openFor: resolvedAt ? null : now - created,
    reopenCount: events.filter(e => e.kind === 'reopened').length,
    handoffs: events.filter(e => e.kind === 'assignee' && e.to).length,
    priorityChanges: events.filter(e => e.kind === 'priority').map(e => ({ at: e.at, from: e.from, to: e.to })),
    commentCount: events.filter(e => e.kind === 'comment').length,
    participants: [...new Set(events.map(e => e.actor).filter(a => a && a !== 'Automation'))],
    timeInStatus: statusList,
    bottleneck: statusList.find(s => !/done|closed|resolved/i.test(s.status)) || null,
  };
}

// Plain-language summary the agent and the panel can both show.
export function describeMetrics(m) {
  const parts = [];
  if (m.timeToFirstResponse != null) parts.push(`first response after ${formatDuration(m.timeToFirstResponse)} (${m.firstResponder})`);
  parts.push(m.timeToResolve != null ? `resolved in ${formatDuration(m.timeToResolve)}` : `still open after ${formatDuration(m.openFor)}`);
  if (m.reopenCount) parts.push(`reopened ${m.reopenCount}×`);
  if (m.handoffs > 1) parts.push(`${m.handoffs} assignee handoffs`);
  if (m.bottleneck) parts.push(`longest wait: ${m.bottleneck.label} in "${m.bottleneck.status}"`);
  return parts.join(', ');
}

// Compact form of the timeline for an LLM: small, chronological, no ADF.
export function timelineForAgent(issue, { events, metrics }) {
  const f = issue.fields;
  return {
    issue: { key: issue.key, summary: f.summary, type: f.issuetype?.name, priority: f.priority?.name, status: f.status?.name, resolution: f.resolution?.name || null, created: f.created, resolved: f.resolutiondate || null },
    summary: describeMetrics(metrics),
    metrics: {
      timeToFirstResponse: formatDuration(metrics.timeToFirstResponse),
      timeToResolve: formatDuration(metrics.timeToResolve ?? metrics.openFor),
      reopenCount: metrics.reopenCount,
      handoffs: metrics.handoffs,
      participants: metrics.participants,
      timeInStatus: metrics.timeInStatus.map(s => `${s.status}: ${s.label}`),
    },
    timeline: events.map(e => `${e.at} | ${e.actor} | ${e.text}`),
    note: 'Timestamps are from Jira and are authoritative. Do not invent events that are not listed.',
  };
}
