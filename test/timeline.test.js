import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTimeline, describeMetrics, formatDuration, adfToText, timelineForAgent } from '../src/timeline.js';
import { buildSimilarJql, keywords, rankSimilar } from '../src/similar.js';
import { markdownToAdf } from '../src/adf.js';

const T0 = Date.parse('2026-12-01T09:00:00.000Z');
const at = minutes => new Date(T0 + minutes * 60000).toISOString();
const person = (name, id = name) => ({ displayName: name, accountId: id });
const adf = text => ({ type: 'doc', version: 1, content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] });

const issue = {
  key: 'OPS-42',
  fields: {
    summary: 'Checkout payments timing out for EU customers',
    created: at(0),
    resolutiondate: at(300),
    reporter: person('Riya'),
    status: { name: 'Done' },
    priority: { name: 'Highest' },
    issuetype: { name: 'Incident' },
    resolution: { name: 'Fixed' },
    labels: ['payments'],
    components: [{ name: 'Checkout' }],
    project: { key: 'OPS' },
  },
};

const changelog = [
  { created: at(25), author: person('Sam'), items: [{ field: 'assignee', fromString: null, toString: 'Sam' }] },
  { created: at(30), author: person('Sam'), items: [{ field: 'status', fromString: 'Open', toString: 'In Progress' }] },
  { created: at(90), author: person('Sam'), items: [{ field: 'assignee', fromString: 'Sam', toString: 'Lee' }, { field: 'priority', fromString: 'High', toString: 'Highest' }] },
  { created: at(180), author: person('Lee'), items: [{ field: 'status', fromString: 'In Progress', toString: 'Done' }, { field: 'resolution', fromString: null, toString: 'Fixed' }] },
  { created: at(200), author: person('Riya'), items: [{ field: 'status', fromString: 'Done', toString: 'In Progress' }, { field: 'resolution', fromString: 'Fixed', toString: null }] },
  { created: at(300), author: person('Lee'), items: [{ field: 'status', fromString: 'In Progress', toString: 'Done' }, { field: 'resolution', fromString: null, toString: 'Fixed' }, { field: 'description', fromString: 'a', toString: 'b' }] },
];

const comments = [
  { created: at(5), author: person('Riya'), body: adf('Still happening, about 30% of EU checkouts.') },
  { created: at(20), author: person('Sam'), body: adf('Looking now. Seeing connection pool exhaustion on payments-db.') },
];

test('builds an ordered timeline with only meaningful fields', () => {
  const { events } = buildTimeline(issue, changelog, comments, T0 + 400 * 60000);
  const times = events.map(e => Date.parse(e.at));
  assert.deepEqual(times, [...times].sort((a, b) => a - b));
  assert.equal(events[0].kind, 'created');
  assert.ok(!events.some(e => /description/.test(e.text)), 'description edits are noise');
  assert.ok(events.some(e => e.kind === 'reopened'));
  assert.match(events.find(e => e.kind === 'comment' && e.actor === 'Sam').text, /connection pool/);
});

test('computes response, resolution, handoffs, reopenings and status time', () => {
  const { metrics } = buildTimeline(issue, changelog, comments, T0 + 400 * 60000);
  assert.equal(metrics.timeToFirstResponse, 20 * 60000, 'first non-reporter comment at 20m');
  assert.equal(metrics.firstResponder, 'Sam');
  assert.equal(metrics.timeToResolve, 300 * 60000);
  assert.equal(metrics.reopenCount, 1);
  assert.equal(metrics.handoffs, 2);
  assert.equal(metrics.priorityChanges.length, 1);
  const inProgress = metrics.timeInStatus.find(s => s.status === 'In Progress');
  assert.equal(inProgress.millis, (150 + 100) * 60000);
  assert.equal(metrics.timeInStatus.find(s => s.status === 'Open').millis, 30 * 60000);
  assert.equal(metrics.bottleneck.status, 'In Progress');
  assert.deepEqual(metrics.participants.sort(), ['Lee', 'Riya', 'Sam']);
});

test('describes metrics in one plain sentence', () => {
  const { metrics } = buildTimeline(issue, changelog, comments);
  const s = describeMetrics(metrics);
  assert.match(s, /first response after 20m \(Sam\)/);
  assert.match(s, /resolved in 5h/);
  assert.match(s, /reopened 1×/);
});

test('open issues accumulate time in their current status', () => {
  const open = { ...issue, fields: { ...issue.fields, resolutiondate: null, status: { name: 'In Progress' } } };
  const { metrics } = buildTimeline(open, changelog.slice(0, 2), [], T0 + 90 * 60000);
  assert.equal(metrics.timeToResolve, null);
  assert.equal(metrics.openFor, 90 * 60000);
  assert.equal(metrics.timeInStatus.find(s => s.status === 'In Progress').millis, 60 * 60000);
});

test('agent payload is compact and carries the no-invention note', () => {
  const t = buildTimeline(issue, changelog, comments);
  const payload = timelineForAgent(issue, t);
  assert.equal(payload.issue.key, 'OPS-42');
  assert.ok(payload.timeline.every(line => typeof line === 'string'));
  assert.match(payload.note, /Do not invent/);
});

test('formats durations for people', () => {
  assert.equal(formatDuration(30 * 1000), '<1m');
  assert.equal(formatDuration(45 * 60000), '45m');
  assert.equal(formatDuration(125 * 60000), '2h 5m');
  assert.equal(formatDuration(26 * 3600000), '1d 2h');
  assert.equal(formatDuration(null), 'n/a');
});

test('reads text out of ADF, including mentions and lists', () => {
  const doc = { type: 'doc', content: [
    { type: 'paragraph', content: [{ type: 'text', text: 'Hi ' }, { type: 'mention', attrs: { text: '@Sam' } }] },
    { type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'restart pods' }] }] }] },
  ] };
  assert.match(adfToText(doc), /Hi @Sam\n[\s\S]*restart pods/);
});

test('similar-incident JQL uses keywords, labels and components, safely quoted', () => {
  const jql = buildSimilarJql({ key: 'OPS-42', fields: { ...issue.fields, summary: 'Payments "timeout" in checkout' } });
  assert.match(jql, /^project = "OPS" AND key != "OPS-42" AND statusCategory = Done/);
  assert.match(jql, /text ~ "payments timeout checkout"/);
  assert.match(jql, /labels in \("payments"\)/);
  assert.match(jql, /component in \("Checkout"\)/);
  assert.equal(buildSimilarJql({ key: 'X-1', fields: { summary: 'the a an' } }), null);
});

test('keywords skip stopwords and generic bug words', () => {
  assert.deepEqual(keywords('Error: the checkout page fails when users pay with Klarna'), ['checkout', 'page', 'pay', 'klarna']);
});

test('ranks similar incidents by shared signals and extracts how they ended', () => {
  const results = [
    { key: 'OPS-7', fields: { summary: 'Login page slow', labels: [], components: [], created: at(0), resolutiondate: at(60), resolution: { name: 'Done' } } },
    { key: 'OPS-9', fields: { summary: 'Checkout payments failing in EU', labels: ['payments'], components: [{ name: 'Checkout' }], created: at(0), resolutiondate: at(120), resolution: { name: 'Fixed' }, comment: { comments: [{ body: adf('Raised payments-db pool size from 20 to 80.') }] } } },
  ];
  const ranked = rankSimilar(issue, results);
  assert.equal(ranked.length, 1, 'unrelated issue is dropped');
  assert.equal(ranked[0].key, 'OPS-9');
  assert.equal(ranked[0].timeToResolve, '2h');
  assert.match(ranked[0].howItEnded, /pool size/);
});

test('converts agent Markdown to valid ADF', () => {
  const doc = markdownToAdf('# Summary\nPayments timed out.\n\n- First **bold** item\n- Second\n1. Do this');
  assert.equal(doc.type, 'doc');
  assert.deepEqual(doc.content.map(n => n.type), ['heading', 'paragraph', 'bulletList', 'orderedList']);
  assert.equal(doc.content[2].content[0].content[0].content[1].marks[0].type, 'strong');
});
